import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.js';

const EMPTY_CONFIG = {
    publicAppUrl: '',
    shopify: { enabled: false, storeUrl: '', accessToken: '', webhookSecret: '' },
    woocommerce: { enabled: false, siteUrl: '', consumerKey: '', consumerSecret: '' },
    cartRecovery: {
        enabled: true,
        delayMinutes: 30,
        retryDelayMinutes: 15,
        maxRetries: 3,
        messageMode: 'text',
        templateId: '',
        plainMessage: 'Hi {{name}}, you left items in your cart. Complete your order here: {{checkout_link}}\n\nItems: {{cart_items}}',
    },
};

export function useIntegrationsData(showToast) {
    const [config, setConfig] = useState(EMPTY_CONFIG);
    const dirtyRef = useRef(false);
    const [templates, setTemplates] = useState([]);
    const [entries, setEntries] = useState([]);
    const [checkoutEvents, setCheckoutEvents] = useState([]);
    const [abandonedEntries, setAbandonedEntries] = useState([]);
    const [stats, setStats] = useState({ totalAbandoned: 0, messagesSent: 0, recoveredUsers: 0 });
    const [saving, setSaving] = useState(false);
    const [generatingPublicUrl, setGeneratingPublicUrl] = useState(false);
    const [integrationStatus, setIntegrationStatus] = useState({
        shopify: { state: 'checking', message: 'Checking connection...' },
        woocommerce: { state: 'checking', message: 'Checking connection...' },
    });

    const webhookBase = useMemo(() => {
        const raw = String(config.publicAppUrl || '').trim().replace(/\/$/, '');
        const base = raw || window.location.origin;
        return `${base}/api/integrations`;
    }, [config.publicAppUrl]);

    const load = useCallback(async ({ preserveConfig = false } = {}) => {
        try {
            const [cfg, tpl, recStats, recEntries] = await Promise.all([
                api.getIntegrationsConfig(),
                api.getTemplates(),
                api.getCartRecoveryStats(),
                api.getCartRecoveryEntries({ limit: 300 }),
            ]);

            if (!(preserveConfig && dirtyRef.current)) {
                setConfig({
                    ...EMPTY_CONFIG,
                    ...cfg,
                    publicAppUrl: typeof cfg?.publicAppUrl === 'string' ? cfg.publicAppUrl : '',
                    shopify: { ...EMPTY_CONFIG.shopify, ...(cfg.shopify || {}) },
                    woocommerce: { ...EMPTY_CONFIG.woocommerce, ...(cfg.woocommerce || {}) },
                    cartRecovery: { ...EMPTY_CONFIG.cartRecovery, ...(cfg.cartRecovery || {}) },
                });
                dirtyRef.current = false;
            }
            setTemplates(Array.isArray(tpl) ? tpl : []);
            setStats(recStats || { totalAbandoned: 0, messagesSent: 0, recoveredUsers: 0 });
            const all = Array.isArray(recEntries) ? recEntries : [];
            setEntries(all);

            const eventRows = all.filter((entry) => {
                const stage = String(entry.funnelStage || '').trim().toLowerCase();
                if (stage === 'event') return true;
                if (!stage) {
                    if (entry.status === 'event') return true;

                    if (String(entry.source || '').toLowerCase() === 'shopify' && entry.status === 'skipped') {
                        const reason = String(entry.lastError || '').toLowerCase();
                        if (reason.includes('checkout not found in shopify abandoned checkouts') || reason.includes('re-queued from skipped state')) {
                            return true;
                        }
                    }

                    // Legacy records (before funnelStage) may be stored as "abandoned"
                    // while still waiting for first worker evaluation.
                    if (entry.status === 'abandoned' && entry.nextSendAt) {
                        const nextTs = new Date(entry.nextSendAt).getTime();
                        if (Number.isFinite(nextTs) && nextTs > Date.now()) return true;
                    }
                }
                return false;
            });

            const abandonedRows = all.filter((entry) => {
                const stage = String(entry.funnelStage || '').trim().toLowerCase();
                if (stage === 'abandoned') return true;
                if (!stage) {
                    if (String(entry.source || '').toLowerCase() === 'shopify' && entry.status === 'skipped') {
                        const reason = String(entry.lastError || '').toLowerCase();
                        if (reason.includes('checkout not found in shopify abandoned checkouts') || reason.includes('re-queued from skipped state')) {
                            return false;
                        }
                    }

                    if (entry.status === 'abandoned' && entry.nextSendAt) {
                        const nextTs = new Date(entry.nextSendAt).getTime();
                        if (Number.isFinite(nextTs) && nextTs > Date.now()) return false;
                    }

                    return entry.status === 'abandoned'
                        || entry.status === 'failed'
                        || entry.status === 'sent'
                        || entry.status === 'recovered'
                        || entry.status === 'skipped';
                }
                return false;
            });

            setCheckoutEvents(eventRows);
            setAbandonedEntries(abandonedRows);
        } catch {
            showToast('Failed to load integration settings', 'error');
        }
    }, [showToast]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        const t = setInterval(() => {
            load({ preserveConfig: true }).catch(() => {});
        }, 15000);
        return () => clearInterval(t);
    }, [load]);

    function patchSection(section, patch) {
        dirtyRef.current = true;
        setConfig((prev) => {
            const isObjectPatch = patch && typeof patch === 'object' && !Array.isArray(patch);
            if (!isObjectPatch) {
                return { ...prev, [section]: patch };
            }

            const current = prev[section];
            const base = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
            return { ...prev, [section]: { ...base, ...patch } };
        });
    }

    async function saveAll() {
        setSaving(true);
        try {
            const payload = {
                ...config,
                publicAppUrl: String(config.publicAppUrl || '').trim(),
                cartRecovery: {
                    ...config.cartRecovery,
                    delayMinutes: Math.max(10, Number(config.cartRecovery.delayMinutes || 30)),
                    retryDelayMinutes: Math.max(10, Number(config.cartRecovery.retryDelayMinutes || 15)),
                    maxRetries: Math.max(0, Number(config.cartRecovery.maxRetries || 3)),
                },
            };

            const saved = await api.saveIntegrationsConfig(payload);
            setConfig({
                ...EMPTY_CONFIG,
                ...saved,
                publicAppUrl: typeof saved?.publicAppUrl === 'string' ? saved.publicAppUrl : '',
                shopify: { ...EMPTY_CONFIG.shopify, ...(saved.shopify || {}) },
                woocommerce: { ...EMPTY_CONFIG.woocommerce, ...(saved.woocommerce || {}) },
                cartRecovery: { ...EMPTY_CONFIG.cartRecovery, ...(saved.cartRecovery || {}) },
            });
            dirtyRef.current = false;
            showToast('Integration settings saved', 'success');
            await refreshStatus('all');
            return true;
        } catch (e) {
            showToast(e.message || 'Failed to save settings', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }

    async function markRecovered(id) {
        try {
            await api.markCartRecovered(id);
            await load({ preserveConfig: true });
            showToast('Marked as recovered', 'success');
        } catch (e) {
            showToast(e.message || 'Failed to update', 'error');
        }
    }

    async function moveToAbandoned(id) {
        try {
            await api.moveCartToAbandoned(id);
            await load({ preserveConfig: true });
            showToast('Moved to abandoned checkouts', 'success');
        } catch (e) {
            showToast(e.message || 'Failed to move', 'error');
        }
    }

    async function generatePublicAppUrl() {
        setGeneratingPublicUrl(true);
        try {
            const result = await api.generateIntegrationPublicUrl();
            const generatedUrl = String(result?.url || '').trim();
            if (!generatedUrl) throw new Error('Generated URL is empty');

            setConfig((prev) => ({ ...prev, publicAppUrl: generatedUrl }));
            dirtyRef.current = true;
            showToast(`Public URL generated via ${result?.method || 'tunnel'}`, 'success');
            return generatedUrl;
        } catch (e) {
            showToast(e.message || 'Failed to generate public URL', 'error');
            return null;
        } finally {
            setGeneratingPublicUrl(false);
        }
    }

    async function refreshStatus(provider = 'all') {
        const tasks = [];

        if (provider === 'all' || provider === 'shopify') {
            tasks.push(
                api.getShopifyIntegrationStatus()
                    .then((status) => {
                        setIntegrationStatus((prev) => ({
                            ...prev,
                            shopify: {
                                state: status.connected ? 'connected' : status.status || 'not_configured',
                                message: status.message || (status.connected ? 'Connected' : 'Not connected'),
                                detail: status.storeName || status.storeDomain || '',
                            },
                        }));
                    })
                    .catch((err) => {
                        setIntegrationStatus((prev) => ({
                            ...prev,
                            shopify: { state: 'connection_failed', message: err.message || 'Connection check failed' },
                        }));
                    })
            );
        }

        if (provider === 'all' || provider === 'woocommerce') {
            tasks.push(
                api.getWooIntegrationStatus()
                    .then((status) => {
                        setIntegrationStatus((prev) => ({
                            ...prev,
                            woocommerce: {
                                state: status.connected ? 'connected' : status.status || 'not_configured',
                                message: status.message || (status.connected ? 'Connected' : 'Not connected'),
                                detail: status.environment || '',
                            },
                        }));
                    })
                    .catch((err) => {
                        setIntegrationStatus((prev) => ({
                            ...prev,
                            woocommerce: { state: 'connection_failed', message: err.message || 'Connection check failed' },
                        }));
                    })
            );
        }

        await Promise.all(tasks);
    }

    useEffect(() => {
        refreshStatus('all').catch(() => {});
    }, []);

    return {
        config,
        templates,
        entries,
        checkoutEvents,
        abandonedEntries,
        stats,
        integrationStatus,
        saving,
        generatingPublicUrl,
        webhookBase,
        patchSection,
        saveAll,
        generatePublicAppUrl,
        markRecovered,
        moveToAbandoned,
        refreshStatus,
        reload: load,
    };
}
