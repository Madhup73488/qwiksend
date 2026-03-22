'use strict';
const path = require('path');
const fs = require('fs');

const storage = require('../../src/storage');
const deviceManager = require('../../src/deviceManager');
const { IMAGES_DIR } = require('../constants');
const { personalizeText } = require('../utils/text');
const { getTodayCount, incrementDailyCount } = require('../utils/dailyStats');

const POLL_MS = 20_000;
let sending = false;
let rrIndex = 0;

const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-01';

function sanitizePhone(value) {
    return String(value || '').replace(/[^0-9]/g, '');
}

function fmtCartItems(items) {
    if (!Array.isArray(items) || !items.length) return 'Items in cart';
    return items
        .map((item) => {
            const title = String(item.title || item.name || 'Item').trim();
            const qty = Number(item.quantity || 1) || 1;
            return `${title} x${qty}`;
        })
        .join(', ');
}

function extractCheckoutTokenFromLink(checkoutLink) {
    const raw = String(checkoutLink || '').trim();
    if (!raw) return '';
    const fromAcPath = raw.match(/\/checkouts\/ac\/([^/?#]+)/i);
    if (fromAcPath && fromAcPath[1]) return String(fromAcPath[1]).trim();
    const fromPath = raw.match(/\/checkouts\/([^/?#]+)/i);
    if (fromPath && fromPath[1]) return String(fromPath[1]).trim();
    return '';
}

function withCartVariables(template, entry) {
    const replacements = {
        '{{checkout_link}}': entry.checkoutLink || '',
        '{{cart_items}}': fmtCartItems(entry.cartItems),
        '{{name}}': entry.customerName || '',
    };

    let out = String(template || '');
    Object.entries(replacements).forEach(([token, val]) => {
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escaped, 'gi'), String(val));
    });
    return personalizeText(out, entry.customerName, entry.phone);
}

async function getReadyDevices() {
    const devices = await storage.getDevices();
    const ready = [];
    for (const d of devices) {
        const inst = deviceManager.get(d.id);
        if (inst && inst.isReady()) ready.push(inst);
    }

    if (!ready.length) {
        const fallback = deviceManager.getFirstReady();
        if (fallback) ready.push(fallback);
    }
    return ready;
}

function pickDevice(devices) {
    if (!devices.length) return null;
    const device = devices[rrIndex % devices.length];
    rrIndex += 1;
    return device;
}

async function verifyShopifyStillAbandoned(entry, integrationsCfg) {
    if (entry.source !== 'shopify') return { converted: false };

    const externalId = String(entry.externalId || '').trim();
    const checkoutToken = String(entry.checkoutToken || '').trim() || extractCheckoutTokenFromLink(entry.checkoutLink);

    const storeUrl = String(integrationsCfg.shopify?.storeUrl || '').replace(/\/$/, '');
    const accessToken = String(integrationsCfg.shopify?.accessToken || '').trim();
    if (!storeUrl || !accessToken) {
        throw new Error('Shopify credentials missing for conversion verification');
    }

    const endpoint = `${storeUrl}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;
    const queryParts = [];
    if (/^\d+$/.test(externalId)) queryParts.push(`checkout_id:${externalId}`);
    if (checkoutToken) queryParts.push(`checkout_token:${checkoutToken}`);

    if (!queryParts.length) {
        return {
            converted: false,
            reason: 'Checkout identifier missing for Shopify conversion verification',
        };
    }

    const orderQuery = queryParts.join(' OR ');

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': accessToken,
        },
        body: JSON.stringify({
            query: 'query FindConvertedOrder($query: String!) { orders(first: 1, query: $query) { edges { node { id } } } }',
            variables: { query: orderQuery },
        }),
    });

    if (!response.ok) {
        throw new Error(`Shopify verification failed (${response.status})`);
    }

    const data = await response.json().catch(() => ({}));
    if (Array.isArray(data?.errors) && data.errors.length) {
        throw new Error(`Shopify verification error: ${data.errors[0]?.message || 'Unknown GraphQL error'}`);
    }

    const convertedOrderEdges = data?.data?.orders?.edges;
    return {
        converted: Array.isArray(convertedOrderEdges) && convertedOrderEdges.length > 0,
    };
}

async function sendEntryMessage(device, entry, cfg, templates) {
    const jid = device.getRecipientNumber(entry.phone);

    if (cfg.messageMode === 'template' && cfg.templateId) {
        const template = templates.find((t) => t.id === cfg.templateId);
        if (!template) throw new Error('Selected cart recovery template not found');

        const caption = withCartVariables(template.content || '', entry);

        if (template.templateType === 'carousel' && Array.isArray(template.cards) && template.cards.length >= 2) {
            const cards = template.cards.map((card) => ({
                text: withCartVariables(card.text || '', entry),
                footer: card.footer || '',
                buttons: Array.isArray(card.buttons) ? card.buttons.filter(Boolean) : [],
                imagePath: card.imageFile
                    ? (() => {
                        const p = path.join(IMAGES_DIR, card.imageFile);
                        return fs.existsSync(p) ? p : null;
                    })()
                    : null,
            }));
            await device.sendCarousel(jid, caption, cards, {
                title: template.carouselTitle || '',
                subtitle: template.carouselSubtitle || '',
                footer: template.carouselFooter || '',
            });
            return;
        }

        if (template.templateType === 'poll' && template.pollQuestion && Array.isArray(template.pollOptions) && template.pollOptions.length >= 2) {
            const pollMediaPath = template.mediaFile
                ? (() => {
                    const p = path.join(IMAGES_DIR, template.mediaFile);
                    return fs.existsSync(p) ? p : null;
                })()
                : null;
            await device.sendPoll(
                jid,
                caption,
                withCartVariables(template.pollQuestion, entry),
                template.pollOptions,
                pollMediaPath
            );
            return;
        }

        if (template.templateType === 'contact' && template.contactName) {
            await device.sendContact(
                jid,
                withCartVariables(template.contactName, entry),
                template.contactPhone || '',
                caption
            );
            return;
        }

        if (template.templateType === 'location' && template.locationName) {
            await device.sendLocation(
                jid,
                template.locationName,
                template.locationAddress || '',
                template.locationLat || '0',
                template.locationLng || '0',
                caption
            );
            return;
        }

        const mediaPath = template.imageFile
            ? path.join(IMAGES_DIR, template.imageFile)
            : template.mediaFile
                ? (() => {
                    const p = path.join(IMAGES_DIR, template.mediaFile);
                    return fs.existsSync(p) ? p : null;
                })()
                : null;

        const mediaType = template.imageFile
            ? 'image'
            : template.mediaFile
                ? (template.mediaType || template.templateType || 'document')
                : null;

        await device.sendMessage(
            jid,
            caption,
            mediaPath,
            template.buttonType || 'none',
            Array.isArray(template.buttons) ? template.buttons.filter(Boolean) : [],
            template.listButtonText || 'View Options',
            Array.isArray(template.listSections) ? template.listSections : [],
            mediaType
        );
        return;
    }

    const plain = withCartVariables(cfg.plainMessage || '', entry);
    if (!plain.trim()) throw new Error('Cart recovery plain message is empty');
    await device.sendMessage(jid, plain, null, 'none', [], 'View Options', [], null);
}

async function processDueEntries() {
    if (sending) return;
    sending = true;

    try {
        const [entries, integrationsCfg] = await Promise.all([
            storage.getCartRecoveryEntries(),
            storage.getIntegrationsConfig(),
        ]);

        const cartCfg = integrationsCfg.cartRecovery || {};
        if (!cartCfg.enabled) return;

        const now = Date.now();
        const due = entries.filter((e) => {
            const eligibleState = e.status === 'event' || e.status === 'failed';
            if (!eligibleState) return false;
            
            // For event entries: check immediately if older than the delay period, OR if nextSendAt is due
            if (e.status === 'event') {
                const createdAt = new Date(e.createdAt || e.lastEventAt).getTime();
                const delayMs = Math.max(10, Number(cartCfg.delayMinutes || 30)) * 60 * 1000;
                const ageMs = now - createdAt;
                if (ageMs >= delayMs) return true; // Old enough to evaluate conversion
            }
            
            if (!e.nextSendAt) return false;
            return new Date(e.nextSendAt).getTime() <= now;
        });

        if (!due.length) return;

        for (const entry of due) {
            if (!entry.funnelStage) {
                entry.funnelStage = entry.status === 'event' ? 'event' : 'abandoned';
            }

            const phone = sanitizePhone(entry.phone);
            if (phone.length < 10) {
                entry.status = 'failed';
                entry.lastError = 'Invalid phone number';
                entry.retries = Number(entry.retries || 0) + 1;
                const retryDelay = Math.max(10, Number(cartCfg.retryDelayMinutes || 15));
                entry.nextSendAt = new Date(Date.now() + retryDelay * 60 * 1000).toISOString();
                continue;
            }

            if (Number(entry.retries || 0) > Number(cartCfg.maxRetries || 3)) {
                entry.status = 'failed';
                entry.nextSendAt = null;
                entry.lastError = 'Max retries reached';
                continue;
            }

            try {
                const verification = await verifyShopifyStillAbandoned(entry, integrationsCfg);

                if (verification.converted) {
                    entry.funnelStage = 'abandoned';
                    entry.status = 'recovered';
                    entry.recoveredAt = new Date().toISOString();
                    entry.nextSendAt = null;
                    entry.lastError = null;
                    continue;
                }
                // Not converted in Shopify after delay window: promote to abandoned for recovery.
                entry.funnelStage = 'abandoned';
                entry.status = 'abandoned';
                entry.lastError = verification.reason || null;
                entry.nextSendAt = null;
            } catch (err) {
                entry.status = 'failed';
                entry.retries = Number(entry.retries || 0) + 1;
                entry.lastError = err.message;

                const maxRetries = Math.max(0, Number(cartCfg.maxRetries || 3));
                if (entry.retries > maxRetries) {
                    entry.nextSendAt = null;
                } else {
                    const retryDelay = Math.max(10, Number(cartCfg.retryDelayMinutes || 15));
                    entry.nextSendAt = new Date(Date.now() + retryDelay * 60 * 1000).toISOString();
                }
                continue;
            }
        }

        await storage.saveCartRecoveryEntries(entries);
    } catch (err) {
        console.error('[CartRecoveryEngine] Processing error:', err.message);
    } finally {
        sending = false;
    }
}

setInterval(processDueEntries, POLL_MS);
processDueEntries().catch(() => {});

async function runNow() {
    await processDueEntries();
    return { ok: true, ranAt: new Date().toISOString() };
}

module.exports = {
    runNow,
};
