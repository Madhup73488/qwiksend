import { useNavigate } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { useIntegrationsData } from './integrations/useIntegrationsData.js';

const cardStyle = {
    background: 'var(--bg2)',
    border: '1.5px solid var(--border)',
    borderRadius: 16,
    padding: 18,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    minHeight: 220,
};

export default function Integrations() {
    const navigate = useNavigate();
    const { showToast } = useApp();
    const { integrationStatus, refreshStatus } = useIntegrationsData(showToast);

    const providers = [
        {
            key: 'shopify',
            title: 'Shopify',
            subtitle: 'Checkout webhooks, abandoned checkout verification, and WhatsApp recovery.',
            connectRoute: '/integrations/shopify',
            manageRoute: '/integrations/shopify/manage',
            status: integrationStatus.shopify,
        },
        {
            key: 'woocommerce',
            title: 'WooCommerce',
            subtitle: 'Store connection, webhook ingestion, and recovery message automation.',
            connectRoute: '/integrations/woocommerce',
            manageRoute: '/integrations/woocommerce/manage',
            status: integrationStatus.woocommerce,
        },
    ];

    function statusColor(state) {
        if (state === 'connected') return 'var(--green)';
        if (state === 'connection_failed') return 'var(--red)';
        return 'var(--orange)';
    }

    return (
        <div className="page-content">
            <div className="page-header">
                <div>
                    <h1>Integrations</h1>
                    <p className="page-sub">Choose a provider to configure and manage cart recovery operations.</p>
                </div>
                <button className="btn btn-ghost" onClick={() => refreshStatus('all')}>Refresh Status</button>
            </div>

            <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', alignItems: 'start' }}>
                {providers.map((provider) => {
                    const color = statusColor(provider.status?.state);
                    const connected = provider.status?.state === 'connected';
                    return (
                        <div key={provider.key} style={{ ...cardStyle, borderColor: `${color}66` }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                <h2>{provider.title}</h2>
                                <span className="badge" style={{ color, borderColor: `${color}66`, background: `${color}1f` }}>
                                    {provider.status?.state === 'connected' ? 'Connected' : provider.status?.state === 'connection_failed' ? 'Connection Failed' : 'Not Connected'}
                                </span>
                            </div>
                            <p style={{ margin: 0, color: 'var(--txt2)' }}>{provider.subtitle}</p>
                            <div style={{ fontSize: 12, color: 'var(--txt3)' }}>
                                {provider.status?.message || 'Status unavailable'}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 'auto' }}>
                                <button className="btn btn-ghost" onClick={() => navigate(provider.connectRoute)}>
                                    Connect
                                </button>
                                <button className="btn btn-primary" disabled={!connected} onClick={() => navigate(provider.manageRoute)}>
                                    Manage
                                </button>
                            </div>
                            {!connected && (
                                <div style={{ fontSize: 11, color: 'var(--txt3)', textAlign: 'right' }}>
                                    Connect first to enable management.
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
