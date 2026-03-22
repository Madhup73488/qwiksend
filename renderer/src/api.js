// ── Generic request helper ────────────────────────────────────────────────────
async function req(method, url, body) {
    const opts = { method, headers: body ? { 'Content-Type': 'application/json' } : {} };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.error || 'Request failed');
        err.status = res.status;
        throw err;
    }
    return res.json().catch(() => ({}));
}

export const api = {
    // ── WhatsApp ──────────────────────────────────────────────────────────────
    getStatus:    ()       => req('GET',  '/api/status'),

    // ── License ───────────────────────────────────────────────────────────────
    getLicenseStatus:  ()    => req('GET',  '/api/license/status'),
    activateLicense:   (key) => req('POST', '/api/license/activate', { key }),

    // ── Settings ──────────────────────────────────────────────────────────────
    getSettings:  ()       => req('GET',  '/api/settings'),
    updateSettings: (d)    => req('PUT',  '/api/settings', d),
    getDailyStats:  ()     => req('GET',  '/api/daily-stats'),
    getHookNumbers: ()     => req('GET',  '/api/hook-numbers'),
    saveHookNumbers: (d)   => req('PUT',  '/api/hook-numbers', d),
    resetAllData: ()       => req('POST', '/api/data-management/reset'),

    // ── Templates ────────────────────────────────────────────────────────────
    getTemplates:   ()     => req('GET',  '/api/templates'),
    createTemplate: (d)    => req('POST', '/api/templates', d),
    updateTemplate: (id,d) => req('PUT',  `/api/templates/${id}`, d),
    deleteTemplate: (id)   => req('DELETE', `/api/templates/${id}`),
    uploadTemplateImage(id, file) {
        const fd = new FormData(); fd.append('image', file);
        return fetch(`/api/templates/${id}/image`, { method: 'POST', body: fd }).then(r => r.json());
    },
    deleteTemplateImage: (id) => req('DELETE', `/api/templates/${id}/image`),
    uploadTemplateMedia(id, file) {
        const fd = new FormData(); fd.append('media', file);
        return fetch(`/api/templates/${id}/media`, { method: 'POST', body: fd }).then(r => r.json());
    },
    deleteTemplateMedia: (id) => req('DELETE', `/api/templates/${id}/media`),
    uploadCardImage(id, cardIndex, file) {
        const fd = new FormData(); fd.append('image', file);
        return fetch(`/api/templates/${id}/cards/${cardIndex}/image`, { method: 'POST', body: fd }).then(r => r.json());
    },
    deleteCardImage: (id, cardIndex) => req('DELETE', `/api/templates/${id}/cards/${cardIndex}/image`),

    // ── Campaigns ────────────────────────────────────────────────────────────
    getCampaigns:   ()     => req('GET',  '/api/campaigns'),
    createCampaign: (d)    => req('POST', '/api/campaigns', d),
    deleteCampaign: (id)   => req('DELETE', `/api/campaigns/${id}`),
    sendCampaign:   (id)   => req('POST', `/api/campaigns/${id}/send`),
    pauseCampaign:  (id)   => req('POST', `/api/campaigns/${id}/pause`),
    resendCampaign:     (id) => req('POST', `/api/campaigns/${id}/resend`),
    retryFailedCampaign: (id) => req('POST', `/api/campaigns/${id}/retry-failed`),
    createCartRecoveryCampaign: (d) => req('POST', '/api/campaigns/cart-recovery', d),

    // ── Devices ──────────────────────────────────────────────────────────────
    getDevices:    ()      => req('GET',  '/api/devices'),
    createDevice:  (name)  => req('POST', '/api/devices', { name }),
    deleteDevice:  (id)    => req('DELETE', `/api/devices/${id}`),
    getDeviceQR:   (id)    => req('GET',  `/api/devices/${id}/qr`),
    // ── Live Chat ─────────────────────────────────────────────────────────────
    getLiveChats:          (params) => req('GET',    `/api/live-chat${params ? '?' + new URLSearchParams(params) : ''}`),
    getLiveChatMessages:   (id)     => req('GET',    `/api/live-chat/${id}/messages`),
    setLiveChatStatus:     (id, s)  => req('PATCH',  `/api/live-chat/${id}/status`, { status: s }),
    markLiveChatRead:      (id)     => req('PATCH',  `/api/live-chat/${id}/read`),
    sendLiveChatMessage:   (id, m)  => req('POST',   `/api/live-chat/${id}/send`, { message: m }),
    addLiveChatNote:       (id, n)  => req('POST',   `/api/live-chat/${id}/notes`, { note: n }),
    deleteLiveChatNote:    (id, nid)=> req('DELETE', `/api/live-chat/${id}/notes/${nid}`),
    deleteLiveChat:        (id)     => req('DELETE', `/api/live-chat/${id}`),

    // ── Integrations / Cart Recovery ─────────────────────────────────────────
    getIntegrationsConfig: ()       => req('GET',  '/api/integrations/config'),
    saveIntegrationsConfig: (d)     => req('PUT',  '/api/integrations/config', d),
    generateIntegrationPublicUrl: () => req('POST', '/api/integrations/public-url/generate'),
    getShopifyIntegrationStatus: () => req('GET',  '/api/integrations/shopify/status'),
    getWooIntegrationStatus:     () => req('GET',  '/api/integrations/woocommerce/status'),
    getCartRecoveryEntries: (params)=> req('GET', '/api/cart-recovery/entries' + (params ? '?' + new URLSearchParams(params) : '')),
    getCartRecoveryStats:    ()      => req('GET',  '/api/cart-recovery/stats'),
    markCartRecovered:       (id)    => req('POST', '/api/cart-recovery/' + id + '/mark-recovered'),
    moveCartToAbandoned:     (id)    => req('POST', '/api/cart-recovery/' + id + '/move-to-abandoned'),

    // ── Support Fix ───────────────────────────────────────────────────────────
    openAppData:              () => req('POST', '/api/open-app-data'),
    deleteWhatsAppSessions:   () => req('POST', '/api/data-management/delete/whatsapp-sessions'),
    deleteSupportTemplates:   () => req('POST', '/api/data-management/delete/templates'),
    deleteSupportCampaigns:   () => req('POST', '/api/data-management/delete/campaigns'),
    deleteSupportLiveChat:    () => req('POST', '/api/data-management/delete/live-chat'),
    deleteLicense:            () => req('POST', '/api/data-management/delete/license'),
};
