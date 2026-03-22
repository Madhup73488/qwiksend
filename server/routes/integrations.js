'use strict';
const router = require('express').Router();
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const storage = require('../../src/storage');
const { normalizePhone } = require('../utils/phone');

const PORT = process.env.PORT || 3000;
const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-01';

let publicTunnel = {
    status: 'stopped',
    url: null,
    method: null,
    error: null,
    stop: null,
};

const shopifyWebhookLogs = [];

function pushShopifyWebhookLog(item) {
    shopifyWebhookLogs.unshift({ at: new Date().toISOString(), ...item });
    if (shopifyWebhookLogs.length > 200) shopifyWebhookLogs.length = 200;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startCloudflareTunnel() {
    const fs = require('fs');
    const cloudflaredBin = process.env.CLOUDFLARED_BIN;
    if (cloudflaredBin && !fs.existsSync(cloudflaredBin)) {
        throw new Error(`cloudflared binary not found at: ${cloudflaredBin}`);
    }

    const { Tunnel } = require('cloudflared');

    return new Promise((resolve, reject) => {
        const t = Tunnel.quick(`http://localhost:${PORT}`);
        let settled = false;

        const resolveOnce = (value) => {
            if (settled) return;
            settled = true;
            resolve(value);
        };

        const rejectOnce = (err) => {
            if (settled) return;
            settled = true;
            reject(err instanceof Error ? err : new Error(String(err || 'Cloudflare tunnel failed')));
        };

        const timeout = setTimeout(() => {
            rejectOnce(new Error('Timed out while starting Cloudflare tunnel'));
        }, 15000);

        t.on('url', (url) => {
            clearTimeout(timeout);
            resolveOnce({
                url,
                method: 'cloudflare',
                stop: () => {
                    try { t.stop(); } catch (_) {}
                },
            });
        });

        t.on('error', (err) => {
            clearTimeout(timeout);
            rejectOnce(new Error(err?.message || 'Cloudflare tunnel error'));
        });

        t.on('exit', (code) => {
            clearTimeout(timeout);
            rejectOnce(new Error(`Cloudflare tunnel exited (code ${code})`));
        });
    });
}

async function startNgrokTunnel() {
    const ngrok = await import('@ngrok/ngrok');
    const listener = await ngrok.default.connect({ addr: PORT });
    return {
        url: listener.url(),
        method: 'ngrok',
        stop: async () => {
            try { await listener.close(); } catch (_) {}
        },
    };
}

async function startPublicTunnel() {
    publicTunnel.status = 'starting';
    publicTunnel.error = null;

    try {
        const cf = await startCloudflareTunnel();
        publicTunnel = {
            status: 'running',
            url: cf.url,
            method: cf.method,
            error: null,
            stop: cf.stop,
        };
        return;
    } catch (cfErr) {
        try {
            const ng = await startNgrokTunnel();
            publicTunnel = {
                status: 'running',
                url: ng.url,
                method: ng.method,
                error: null,
                stop: ng.stop,
            };
            return;
        } catch (ngErr) {
            publicTunnel.status = 'error';
            publicTunnel.url = null;
            publicTunnel.method = null;
            publicTunnel.stop = null;
            publicTunnel.error = `${cfErr?.message || 'Cloudflare failed'} | ${ngErr?.message || 'ngrok failed'}`;
        }
    }
}

async function waitForTunnel(maxWaitMs = 20000) {
    const started = Date.now();
    while (Date.now() - started < maxWaitMs) {
        if (publicTunnel.status === 'running' && publicTunnel.url) return true;
        if (publicTunnel.status === 'error') return false;
        await sleep(300);
    }
    return publicTunnel.status === 'running' && !!publicTunnel.url;
}

function sanitizeUrl(v) {
    return String(v || '').trim().replace(/\/$/, '');
}

async function resolveEffectivePublicAppUrl(cfgInput = null) {
    const cfg = cfgInput || await storage.getIntegrationsConfig();
    const activeTunnelUrl = (publicTunnel.status === 'running' && publicTunnel.url)
        ? sanitizeUrl(publicTunnel.url)
        : '';

    if (activeTunnelUrl) {
        if (sanitizeUrl(cfg.publicAppUrl) !== activeTunnelUrl) {
            await storage.saveIntegrationsConfig({ ...cfg, publicAppUrl: activeTunnelUrl });
        }
        return activeTunnelUrl;
    }

    return sanitizeUrl(cfg.publicAppUrl);
}

function isEphemeralPublicUrl(url) {
    const u = String(url || '').toLowerCase();
    return u.includes('trycloudflare.com') || u.includes('ngrok-free.app') || u.includes('ngrok.app');
}

async function shopifyAdminRequest(cfg, method, path, body = null) {
    const storeUrl = sanitizeUrl(cfg?.shopify?.storeUrl);
    const accessToken = String(cfg?.shopify?.accessToken || '').trim();
    if (!storeUrl || !accessToken) {
        throw new Error('Shopify credentials missing for webhook sync');
    }

    const response = await fetch(`${storeUrl}/admin/api/${SHOPIFY_API_VERSION}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': accessToken,
        },
        body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
        const txt = await response.text().catch(() => '');
        throw new Error(`Shopify webhook sync failed (${response.status}) ${txt}`.trim());
    }

    return response.json().catch(() => ({}));
}

async function syncShopifyWebhooks(cfg, publicAppUrlInput) {
    const publicAppUrl = sanitizeUrl(publicAppUrlInput || cfg?.publicAppUrl);
    if (!publicAppUrl) {
        throw new Error('Public app URL is missing for Shopify webhook sync');
    }

    const webhookAddress = `${publicAppUrl}/api/integrations/shopify/webhook`;
    const desiredTopics = ['checkouts/create', 'checkouts/update'];

    const listWebhooks = async () => {
        const listed = await shopifyAdminRequest(cfg, 'GET', '/webhooks.json');
        return Array.isArray(listed?.webhooks) ? listed.webhooks : [];
    };

    const findExact = (webhooks, topic, address) => webhooks.find(
        (w) => String(w.topic || '').toLowerCase() === topic && sanitizeUrl(w.address) === address
    );

    const existing = await listWebhooks();
    const actions = [];

    for (const topic of desiredTopics) {
        const topicHooks = existing.filter((w) => String(w.topic || '').toLowerCase() === topic);
        const exact = topicHooks.find((w) => sanitizeUrl(w.address) === webhookAddress);
        if (exact) {
            const version = String(exact.api_version || '').trim();
            actions.push({
                topic,
                action: 'kept',
                id: exact.id,
                apiVersion: version || 'unknown',
                versionWarning: (version && version !== SHOPIFY_API_VERSION)
                    ? `Webhook api_version is ${version}; update app webhook API version in Shopify settings if needed`
                    : undefined,
            });
            continue;
        }

        if (topicHooks.length > 0) {
            const target = topicHooks[0];
            try {
                await shopifyAdminRequest(cfg, 'PUT', `/webhooks/${target.id}.json`, {
                    webhook: {
                        id: target.id,
                        topic,
                        address: webhookAddress,
                        format: 'json',
                    },
                });
                actions.push({ topic, action: 'updated', id: target.id });
                continue;
            } catch (err) {
                if (!String(err.message || '').includes('(422)')) throw err;
                const refreshed = await listWebhooks();
                const exactAfter422 = findExact(refreshed, topic, webhookAddress);
                if (exactAfter422) {
                    actions.push({ topic, action: 'kept_existing', id: exactAfter422.id });
                    continue;
                }
                throw err;
            }
        }

        try {
            const created = await shopifyAdminRequest(cfg, 'POST', '/webhooks.json', {
                webhook: {
                    topic,
                    address: webhookAddress,
                    format: 'json',
                },
            });
            actions.push({ topic, action: 'created', id: created?.webhook?.id || null });
        } catch (err) {
            if (!String(err.message || '').includes('(422)')) throw err;
            const refreshed = await listWebhooks();
            const exactAfter422 = findExact(refreshed, topic, webhookAddress);
            if (exactAfter422) {
                actions.push({ topic, action: 'kept_existing', id: exactAfter422.id });
                continue;
            }
            throw err;
        }
    }

    return { ok: true, webhookAddress, actions };
}

function getShopifyWebhookSecret() {
    return String(
        process.env.SHOPIFY_WEBHOOK_SECRET
        || process.env.SHOPIFY_API_SECRET
        || process.env.SHOPIFY_APP_SECRET
        || ''
    ).trim();
}

async function verifyShopifyWebhookSignature(req) {
    const cfg = await storage.getIntegrationsConfig();
    const configuredSecret = String(cfg?.shopify?.webhookSecret || '').trim();
    const secret = getShopifyWebhookSecret() || configuredSecret;
    if (!secret) {
        // Allow ingestion when secret is not configured (local/dev convenience).
        // In production, set SHOPIFY_WEBHOOK_SECRET to enforce strict verification.
        return { ok: true, warning: 'SHOPIFY_WEBHOOK_SECRET is not configured; signature verification skipped' };
    }

    const incoming = String(req.headers['x-shopify-hmac-sha256'] || '').trim();
    if (!incoming) {
        return { ok: false, status: 401, error: 'Missing Shopify HMAC header' };
    }

    const rawBody = Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

    const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');

    try {
        const a = Buffer.from(digest);
        const b = Buffer.from(incoming);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return { ok: false, status: 401, error: 'Invalid Shopify webhook signature' };
        }
    } catch (_) {
        return { ok: false, status: 401, error: 'Invalid Shopify webhook signature' };
    }

    return { ok: true };
}

function sanitizePhone(value) {
    return String(value || '').replace(/[^0-9]/g, '');
}

function normalizeCartItems(lineItems) {
    if (!Array.isArray(lineItems)) return [];
    return lineItems
        .map((item) => ({
            title: String(item.title || item.name || '').trim(),
            quantity: Number(item.quantity || 1) || 1,
            price: Number(item.price || item.line_total || 0) || 0,
        }))
        .filter((item) => item.title);
}

function toCartEntry({ source, externalId, checkoutToken, customerName, phone, checkoutLink, cartItems, eventAt, topic }) {
    return {
        id: uuidv4(),
        funnelStage: 'event',
        source,
        externalId,
        checkoutToken: String(checkoutToken || '').trim() || null,
        customerName: String(customerName || '').trim(),
        phone: sanitizePhone(phone),
        checkoutLink: String(checkoutLink || '').trim(),
        cartItems: normalizeCartItems(cartItems),
        status: 'event',
        retries: 0,
        createdAt: new Date(eventAt || Date.now()).toISOString(),
        lastEventAt: new Date().toISOString(),
        lastWebhookTopic: String(topic || '').trim() || null,
        nextSendAt: null,
        lastError: null,
        sentAt: null,
        recoveredAt: null,
        deviceId: null,
    };
}

async function upsertAbandonedCart(entryInput) {
    const [entries, cfg] = await Promise.all([
        storage.getCartRecoveryEntries(),
        storage.getIntegrationsConfig(),
    ]);

    const existing = entries.find((e) => e.externalId === entryInput.externalId && e.source === entryInput.source);
    const delayMinutes = Math.max(10, Number(cfg.cartRecovery?.delayMinutes || 30));
    const nextSendAt = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();

    if (existing) {
        if (!existing.funnelStage) {
            existing.funnelStage = (existing.status === 'event') ? 'event' : 'abandoned';
        }
        existing.customerName = entryInput.customerName || existing.customerName;
        existing.phone = entryInput.phone || existing.phone;
        existing.checkoutLink = entryInput.checkoutLink || existing.checkoutLink;
        existing.cartItems = entryInput.cartItems.length ? entryInput.cartItems : existing.cartItems;
        existing.lastEventAt = new Date().toISOString();
        existing.lastWebhookTopic = String(entryInput.topic || existing.lastWebhookTopic || '').trim() || null;
        existing.checkoutToken = String(entryInput.checkoutToken || existing.checkoutToken || '').trim() || null;
        if (existing.status !== 'recovered') {
            if (existing.funnelStage !== 'abandoned') {
                existing.funnelStage = 'event';
                existing.status = 'event';

                // Do not keep postponing processing when repeated checkout/update
                // events arrive. Preserve the earliest scheduled run.
                const currentTs = new Date(existing.nextSendAt || 0).getTime();
                const nextTs = new Date(nextSendAt).getTime();
                if (!Number.isFinite(currentTs) || currentTs > nextTs) {
                    existing.nextSendAt = nextSendAt;
                }
            }
            existing.retries = 0;
            existing.lastError = null;

            if (!existing.nextSendAt) {
                existing.nextSendAt = nextSendAt;
            }
        }
        await storage.saveCartRecoveryEntries(entries);
        return existing;
    }

    const entry = toCartEntry(entryInput);
    entry.nextSendAt = nextSendAt;
    entries.push(entry);
    await storage.saveCartRecoveryEntries(entries);
    return entry;
}

async function upsertSkippedCart(entryInput, reason) {
    const entries = await storage.getCartRecoveryEntries();
    const existing = entries.find((e) => e.externalId === entryInput.externalId && e.source === entryInput.source);

    if (existing) {
        existing.customerName = entryInput.customerName || existing.customerName;
        existing.phone = entryInput.phone || existing.phone;
        existing.checkoutLink = entryInput.checkoutLink || existing.checkoutLink;
        existing.cartItems = Array.isArray(entryInput.cartItems) && entryInput.cartItems.length ? entryInput.cartItems : existing.cartItems;
        existing.lastEventAt = new Date().toISOString();
        existing.lastWebhookTopic = String(entryInput.topic || existing.lastWebhookTopic || '').trim() || null;
        existing.status = 'skipped';
        existing.nextSendAt = null;
        existing.lastError = String(reason || 'Skipped by rules');
        await storage.saveCartRecoveryEntries(entries);
        return existing;
    }

    const entry = toCartEntry(entryInput);
    entry.status = 'skipped';
    entry.nextSendAt = null;
    entry.lastError = String(reason || 'Skipped by rules');
    entries.push(entry);
    await storage.saveCartRecoveryEntries(entries);
    return entry;
}

async function markRecoveredByExternalId(source, externalId, topic = null) {
    const entries = await storage.getCartRecoveryEntries();
    const existing = entries.find((e) => e.source === source && e.externalId === externalId);
    if (!existing) return null;
    existing.funnelStage = 'abandoned';
    existing.status = 'recovered';
    existing.recoveredAt = new Date().toISOString();
    existing.lastWebhookTopic = String(topic || existing.lastWebhookTopic || '').trim() || null;
    existing.nextSendAt = null;
    existing.lastError = null;
    await storage.saveCartRecoveryEntries(entries);
    return existing;
}

router.get('/config', async (_req, res) => {
    res.json(await storage.getIntegrationsConfig());
});

router.post('/public-url/generate', async (_req, res) => {
    try {
        if (publicTunnel.status === 'running' && publicTunnel.url) {
            const cfg = await storage.getIntegrationsConfig();
            const persistedUrl = sanitizeUrl(publicTunnel.url);
            if (cfg.publicAppUrl !== persistedUrl) {
                await storage.saveIntegrationsConfig({ ...cfg, publicAppUrl: persistedUrl });
            }

            if (cfg.shopify?.enabled && cfg.shopify?.storeUrl && cfg.shopify?.accessToken) {
                try {
                    await syncShopifyWebhooks({ ...cfg, publicAppUrl: persistedUrl }, persistedUrl);
                } catch (err) {
                    console.warn('[Integrations] Shopify webhook auto-sync after URL generate failed:', err.message);
                }
            }

            return res.json({
                ok: true,
                status: publicTunnel.status,
                url: persistedUrl,
                method: publicTunnel.method,
            });
        }

        if (publicTunnel.status !== 'starting') {
            startPublicTunnel().catch(() => {});
        }

        const ready = await waitForTunnel(22000);
        if (!ready || !publicTunnel.url) {
            return res.status(500).json({
                error: publicTunnel.error || 'Failed to generate public app URL',
                status: publicTunnel.status,
            });
        }

        const cfg = await storage.getIntegrationsConfig();
        const persistedUrl = sanitizeUrl(publicTunnel.url);
        if (cfg.publicAppUrl !== persistedUrl) {
            await storage.saveIntegrationsConfig({ ...cfg, publicAppUrl: persistedUrl });
        }

        if (cfg.shopify?.enabled && cfg.shopify?.storeUrl && cfg.shopify?.accessToken) {
            try {
                await syncShopifyWebhooks({ ...cfg, publicAppUrl: persistedUrl }, persistedUrl);
            } catch (err) {
                console.warn('[Integrations] Shopify webhook auto-sync after URL generate failed:', err.message);
            }
        }

        return res.json({
            ok: true,
            status: publicTunnel.status,
            url: persistedUrl,
            method: publicTunnel.method,
        });
    } catch (err) {
        return res.status(500).json({ error: err.message || 'Failed to generate public URL' });
    }
});

router.put('/config', async (req, res) => {
    const incoming = req.body || {};
    const current = await storage.getIntegrationsConfig();
    const merged = {
        ...current,
        ...incoming,
        publicAppUrl: sanitizeUrl(incoming.publicAppUrl ?? current.publicAppUrl ?? ''),
        shopify: {
            ...current.shopify,
            ...(incoming.shopify || {}),
            storeUrl: sanitizeUrl(incoming.shopify?.storeUrl ?? current.shopify?.storeUrl),
            accessToken: String(incoming.shopify?.accessToken ?? current.shopify?.accessToken ?? '').trim(),
            webhookSecret: String(incoming.shopify?.webhookSecret ?? current.shopify?.webhookSecret ?? '').trim(),
            enabled: incoming.shopify?.enabled ?? current.shopify?.enabled,
        },
        woocommerce: {
            ...current.woocommerce,
            ...(incoming.woocommerce || {}),
            siteUrl: sanitizeUrl(incoming.woocommerce?.siteUrl ?? current.woocommerce?.siteUrl),
            consumerKey: String(incoming.woocommerce?.consumerKey ?? current.woocommerce?.consumerKey ?? '').trim(),
            consumerSecret: String(incoming.woocommerce?.consumerSecret ?? current.woocommerce?.consumerSecret ?? '').trim(),
            enabled: incoming.woocommerce?.enabled ?? current.woocommerce?.enabled,
        },
        cartRecovery: {
            ...current.cartRecovery,
            ...(incoming.cartRecovery || {}),
            enabled: incoming.cartRecovery?.enabled ?? current.cartRecovery?.enabled,
            delayMinutes: Math.max(10, Number(incoming.cartRecovery?.delayMinutes ?? current.cartRecovery?.delayMinutes ?? 30)),
            retryDelayMinutes: Math.max(10, Number(incoming.cartRecovery?.retryDelayMinutes ?? current.cartRecovery?.retryDelayMinutes ?? 15)),
            maxRetries: Math.max(0, Number(incoming.cartRecovery?.maxRetries ?? current.cartRecovery?.maxRetries ?? 3)),
            messageMode: incoming.cartRecovery?.messageMode === 'template' ? 'template' : 'text',
            templateId: String(incoming.cartRecovery?.templateId ?? current.cartRecovery?.templateId ?? '').trim(),
            plainMessage: String(incoming.cartRecovery?.plainMessage ?? current.cartRecovery?.plainMessage ?? '').trim(),
        },
    };

    await storage.saveIntegrationsConfig(merged);

    if (merged.shopify?.enabled && merged.shopify?.storeUrl && merged.shopify?.accessToken && merged.publicAppUrl) {
        try {
            await syncShopifyWebhooks(merged, merged.publicAppUrl);
        } catch (err) {
            console.warn('[Integrations] Shopify webhook auto-sync after config save failed:', err.message);
        }
    }

    res.json(merged);
});

router.post('/shopify/webhooks/sync', async (_req, res) => {
    try {
        const cfg = await storage.getIntegrationsConfig();
        const effectivePublicUrl = await resolveEffectivePublicAppUrl(cfg);
        const result = await syncShopifyWebhooks(cfg, effectivePublicUrl);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message || 'Failed to sync Shopify webhooks' });
    }
});

router.get('/shopify/status', async (_req, res) => {
    try {
        const cfg = await storage.getIntegrationsConfig();
        const storeUrl = sanitizeUrl(cfg.shopify?.storeUrl);
        const accessToken = String(cfg.shopify?.accessToken || '').trim();

        if (!storeUrl || !accessToken) {
            return res.json({
                connected: false,
                status: 'not_configured',
                message: 'Store URL or access token is missing',
            });
        }

        const url = `${storeUrl}/admin/api/${SHOPIFY_API_VERSION}/shop.json`;
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'X-Shopify-Access-Token': accessToken,
                'Content-Type': 'application/json',
            },
        });

        if (!response.ok) {
            return res.json({
                connected: false,
                status: 'connection_failed',
                message: `Shopify API responded with ${response.status}`,
            });
        }

        const data = await response.json().catch(() => ({}));
        return res.json({
            connected: true,
            status: 'connected',
            message: 'Store connected successfully',
            storeName: data?.shop?.name || '',
            storeDomain: data?.shop?.domain || '',
        });
    } catch (err) {
        return res.json({
            connected: false,
            status: 'connection_failed',
            message: err.message,
        });
    }
});

router.get('/shopify/webhook/logs', async (_req, res) => {
    res.json({
        count: shopifyWebhookLogs.length,
        items: shopifyWebhookLogs.slice(0, 50),
    });
});

router.get('/woocommerce/status', async (_req, res) => {
    try {
        const cfg = await storage.getIntegrationsConfig();
        const siteUrl = sanitizeUrl(cfg.woocommerce?.siteUrl);
        const consumerKey = String(cfg.woocommerce?.consumerKey || '').trim();
        const consumerSecret = String(cfg.woocommerce?.consumerSecret || '').trim();

        if (!siteUrl || !consumerKey || !consumerSecret) {
            return res.json({
                connected: false,
                status: 'not_configured',
                message: 'Site URL or WooCommerce keys are missing',
            });
        }

        const statusUrl = `${siteUrl}/wp-json/wc/v3/system_status?consumer_key=${encodeURIComponent(consumerKey)}&consumer_secret=${encodeURIComponent(consumerSecret)}`;
        const response = await fetch(statusUrl, { method: 'GET' });

        if (!response.ok) {
            return res.json({
                connected: false,
                status: 'connection_failed',
                message: `WooCommerce API responded with ${response.status}`,
            });
        }

        const data = await response.json().catch(() => ({}));
        return res.json({
            connected: true,
            status: 'connected',
            message: 'Store connected successfully',
            environment: data?.environment?.wp_version ? `WP ${data.environment.wp_version}` : '',
        });
    } catch (err) {
        return res.json({
            connected: false,
            status: 'connection_failed',
            message: err.message,
        });
    }
});

router.post('/shopify/webhook', async (req, res) => {
    try {
        const topic = String(req.headers['x-shopify-topic'] || '').toLowerCase();
        const payload = req.body || {};
        const externalId = String(payload.id || payload.token || payload.checkout_id || '').trim();
        const checkoutToken = String(payload.token || '').trim();

        const signature = await verifyShopifyWebhookSignature(req);
        if (!signature.ok) {
            pushShopifyWebhookLog({ ok: false, topic, externalId, reason: signature.error });
            return res.status(signature.status).json({ error: signature.error });
        }
        if (signature.warning) {
            console.warn('[Integrations] Shopify webhook verification warning:', signature.warning);
            pushShopifyWebhookLog({ ok: true, topic, externalId, warning: signature.warning });
        }

        // Extract full name: first_name + last_name from customer or billing_address
        const customerFirstName = payload.customer?.first_name || payload.billing_address?.first_name || '';
        const customerLastName = payload.customer?.last_name || payload.billing_address?.last_name || '';
        const name = [customerFirstName, customerLastName].filter(Boolean).join(' ') || payload.billing_address?.name || '';
        const checkoutLink = payload.abandoned_checkout_url || payload.web_url || payload.checkout_url || '';
        const cartItems = payload.line_items || [];

        if (!externalId) {
            pushShopifyWebhookLog({ ok: false, topic, reason: 'Missing checkout identifier' });
            return res.status(400).json({ error: 'Missing checkout identifier' });
        }

        if ((topic === 'checkout/update' || topic === 'checkouts/update') && payload.completed_at) {
            await markRecoveredByExternalId('shopify', externalId, topic);
            pushShopifyWebhookLog({ ok: true, topic, externalId, action: 'marked_recovered' });
            return res.json({ ok: true, action: 'marked_recovered' });
        }

        const phoneRaw = payload.phone || payload.customer?.phone || payload.billing_address?.phone;
        const phone = normalizePhone(phoneRaw);

        const entry = await upsertAbandonedCart({
            source: 'shopify',
            externalId,
            checkoutToken,
            customerName: name,
            phone: phone || phoneRaw || '',
            checkoutLink,
            cartItems,
            topic,
            eventAt: payload.updated_at || payload.created_at || Date.now(),
        });

        pushShopifyWebhookLog({ ok: true, topic, externalId, action: 'upserted', id: entry.id });
        res.json({ ok: true, action: 'upserted', id: entry.id });
    } catch (err) {
        pushShopifyWebhookLog({ ok: false, topic: String(req.headers['x-shopify-topic'] || '').toLowerCase(), reason: err.message || 'Webhook handler error' });
        res.status(500).json({ error: err.message });
    }
});

router.post('/woocommerce/webhook', async (req, res) => {
    try {
        const payload = req.body || {};
        const externalId = String(payload.id || payload.cart_hash || payload.checkout_id || '').trim();
        if (!externalId) return res.status(400).json({ error: 'Missing cart identifier' });

        if (payload.recovered === true || payload.order_created === true || payload.status === 'recovered') {
            await markRecoveredByExternalId('woocommerce', externalId);
            return res.json({ ok: true, action: 'marked_recovered' });
        }

        const billing = payload.billing || payload.customer || {};
        const phone = billing.phone || payload.phone;
        const name = [billing.first_name, billing.last_name].filter(Boolean).join(' ') || billing.name || '';
        const checkoutLink = payload.checkout_url || payload.checkout_link || payload.cart_url || '';

        const entry = await upsertAbandonedCart({
            source: 'woocommerce',
            externalId,
            customerName: name,
            phone,
            checkoutLink,
            cartItems: payload.items || payload.line_items || [],
            eventAt: payload.updated_at || payload.created_at || Date.now(),
        });

        res.json({ ok: true, action: 'upserted', id: entry.id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.bootstrapAutoIntegrations = async function bootstrapAutoIntegrations() {
    try {
        const cfg = await storage.getIntegrationsConfig();
        if (!cfg.shopify?.enabled) return;

        let publicAppUrl = await resolveEffectivePublicAppUrl(cfg);
        if (!publicAppUrl || isEphemeralPublicUrl(publicAppUrl)) {
            if (publicTunnel.status !== 'starting' && !(publicTunnel.status === 'running' && publicTunnel.url)) {
                startPublicTunnel().catch(() => {});
            }

            const ready = await waitForTunnel(22000);
            if (ready && publicTunnel.url) {
                publicAppUrl = sanitizeUrl(publicTunnel.url);
                await storage.saveIntegrationsConfig({ ...cfg, publicAppUrl });
            }
        }

        if (publicAppUrl && cfg.shopify?.storeUrl && cfg.shopify?.accessToken) {
            await syncShopifyWebhooks({ ...cfg, publicAppUrl }, publicAppUrl);
            console.log('[Integrations] Shopify webhooks auto-synced on startup');
        }
    } catch (err) {
        console.warn('[Integrations] Startup auto-bootstrap failed:', err.message);
    }
};

module.exports = router;
