import { useApp } from '../contexts/AppContext.jsx';
import CartRecoveryPanel from '../components/integrations/CartRecoveryPanel.jsx';
import { useIntegrationsData } from './integrations/useIntegrationsData.js';

const panelStyle = {
    background: 'var(--bg2)',
    border: '1.5px solid var(--border)',
    borderRadius: 14,
    padding: 16,
    overflow: 'visible',
};

const fieldStyle = {
    width: '100%',
    background: 'var(--bg)',
    border: '1.5px solid var(--border2)',
    borderRadius: 10,
    padding: '10px 12px',
    color: 'var(--txt)',
    fontSize: 13,
};

export default function ShopifyIntegration() {
    const { showToast } = useApp();
    const {
        config,
        stats,
        integrationStatus,
        saving,
        generatingPublicUrl,
        webhookBase,
        patchSection,
        saveAll,
        generatePublicAppUrl,
        markRecovered,
        refreshStatus,
    } = useIntegrationsData(showToast);

    const status = integrationStatus.shopify;
    const statusColor = status.state === 'connected' ? 'var(--green)' : status.state === 'connection_failed' ? 'var(--red)' : 'var(--orange)';
    const checkoutCreateWebhook = `${webhookBase}/shopify/webhook`;
    const checkoutUpdateWebhook = `${webhookBase}/shopify/webhook`;

    async function copyToClipboard(value, label) {
        try {
            await navigator.clipboard.writeText(value);
            showToast(`${label} copied`, 'success');
        } catch {
            showToast('Failed to copy URL', 'error');
        }
    }

    return (
        <div className="page-content" style={{ display: 'grid', gap: 16 }}>
            <div className="page-header">
                <div>
                    <h1>Shopify Integration</h1>
                    <p className="page-sub">Simple setup: save store credentials, test connection, then add webhooks.</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-ghost" onClick={() => refreshStatus('shopify')}>Test Connection</button>
                    <button className="btn btn-primary" onClick={saveAll} disabled={saving}>{saving ? 'Saving...' : 'Save Shopify Settings'}</button>
                </div>
            </div>

            <div style={{ ...panelStyle, borderColor: `${statusColor}66` }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                        <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Integration Status</div>
                        <div style={{ fontWeight: 700, color: statusColor, marginTop: 4 }}>{status.state === 'connected' ? 'Connected' : status.state === 'connection_failed' ? 'Connection Failed' : 'Not Configured'}</div>
                        <div style={{ fontSize: 12, color: 'var(--txt2)', marginTop: 2 }}>{status.message}{status.detail ? ` - ${status.detail}` : ''}</div>
                    </div>
                    <span className="badge" style={{ color: statusColor, borderColor: `${statusColor}66`, background: `${statusColor}1f` }}>
                        {status.state === 'connected' ? 'Store Connected' : 'Store Not Connected'}
                    </span>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div style={panelStyle}>
                    <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Abandoned Carts</div>
                    <div style={{ fontSize: 24, fontWeight: 800 }}>{stats.totalAbandoned}</div>
                </div>
                <div style={panelStyle}>
                    <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Messages Sent</div>
                    <div style={{ fontSize: 24, fontWeight: 800 }}>{stats.messagesSent}</div>
                </div>
                <div style={panelStyle}>
                    <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Recovered Users</div>
                    <div style={{ fontSize: 24, fontWeight: 800 }}>{stats.recoveredUsers}</div>
                </div>
            </div>

            <div style={panelStyle}>
                <h2 style={{ marginBottom: 10 }}>Step 1: Store Credentials</h2>
                <div className="form-group">
                    <label>Public App URL (for webhook generation)</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'center' }}>
                        <input
                            value={config.publicAppUrl || ''}
                            onChange={(e) => patchSection('publicAppUrl', e.target.value)}
                            placeholder="https://your-public-domain.com or https://xxxxx.ngrok-free.app"
                            style={fieldStyle}
                        />
                        <button
                            className="btn btn-ghost"
                            type="button"
                            onClick={generatePublicAppUrl}
                            disabled={generatingPublicUrl}
                        >
                            {generatingPublicUrl ? 'Generating...' : 'Generate URL'}
                        </button>
                    </div>
                    <p style={{ marginTop: 6, fontSize: 12, color: 'var(--txt3)' }}>
                        Use tunnel URL for local Shopify testing. Use your real domain in production.
                    </p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                    <div className="form-group">
                        <label>Store URL</label>
                        <input
                            value={config.shopify.storeUrl}
                            onChange={(e) => patchSection('shopify', { storeUrl: e.target.value })}
                            placeholder="https://your-store.myshopify.com"
                            style={fieldStyle}
                        />
                    </div>
                    <div className="form-group">
                        <label>API Access Token</label>
                        <input
                            value={config.shopify.accessToken}
                            onChange={(e) => patchSection('shopify', { accessToken: e.target.value })}
                            placeholder="shpat_..."
                            style={fieldStyle}
                        />
                    </div>
                    <div className="form-group" style={{ gridColumn: '1 / span 2' }}>
                        <label>Webhook Secret (HMAC)</label>
                        <input
                            type="password"
                            value={config.shopify.webhookSecret || ''}
                            onChange={(e) => patchSection('shopify', { webhookSecret: e.target.value })}
                            placeholder="Enter Shopify webhook secret"
                            style={fieldStyle}
                        />
                        <p style={{ marginTop: 6, fontSize: 12, color: 'var(--txt3)' }}>
                            Used to verify Shopify webhook signatures. This value is used when environment variable is not set.
                        </p>
                    </div>
                </div>

                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                        type="checkbox"
                        checked={!!config.shopify.enabled}
                        onChange={(e) => patchSection('shopify', { enabled: e.target.checked })}
                    />
                    Enable Shopify integration
                </label>
            </div>

            <div style={panelStyle}>
                <h2 style={{ marginBottom: 10 }}>Step 2: Webhook Setup</h2>
                <p style={{ marginBottom: 8 }}>Create these webhooks in Shopify admin:</p>
                <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span>checkout/create to {checkoutCreateWebhook}</span>
                        <button className="btn btn-ghost btn-xs" onClick={() => copyToClipboard(checkoutCreateWebhook, 'checkout/create webhook URL')}>Copy</button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span>checkout/update to {checkoutUpdateWebhook}</span>
                        <button className="btn btn-ghost btn-xs" onClick={() => copyToClipboard(checkoutUpdateWebhook, 'checkout/update webhook URL')}>Copy</button>
                    </div>
                </div>
            </div>

            <div style={panelStyle}>
                <h2 style={{ marginBottom: 10 }}>Step 3: Tracking Rules</h2>
                <p style={{ marginBottom: 10 }}>Configure abandoned-checkout tracking. Message sending is managed from Campaigns.</p>
            </div>

            <CartRecoveryPanel
                cartRecovery={config.cartRecovery}
                onChange={(patch) => patchSection('cartRecovery', patch)}
            />

            <div style={panelStyle}>
                <h2 style={{ marginBottom: 10 }}>Management</h2>
                <p style={{ marginBottom: 0 }}>
                    Use Manage on the Integrations page to view Checkout Events and Abandoned Checkouts tables.
                </p>
            </div>
        </div>
    );
}
