import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { api } from '../api.js';

function MetricCard({ title, value, sub, onClick, tone = 'neutral' }) {
    return (
        <button
            type="button"
            className={`dashpro-metric dashpro-metric-${tone}`}
            onClick={onClick}
        >
            <div className="dashpro-metric-title">{title}</div>
            <div className="dashpro-metric-value">{value}</div>
            <div className="dashpro-metric-sub">{sub}</div>
        </button>
    );
}

export default function Dashboard() {
    const navigate = useNavigate();
    const { campaignUpdates } = useApp();

    const [campaigns, setCampaigns] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [devices, setDevices] = useState([]);
    const [dailyStats, setDailyStats] = useState({ count: 0, date: '' });
    const [settings, setSettings] = useState({ dailyLimit: 50, dailyLimitEnabled: true });
    const [cartStats, setCartStats] = useState({ totalAbandoned: 0, messagesSent: 0, recoveredUsers: 0, totalEntries: 0 });

    async function load() {
        try {
            const [campaignList, tplList, deviceList, daily, sett, cart] = await Promise.all([
                api.getCampaigns(),
                api.getTemplates(),
                api.getDevices(),
                api.getDailyStats(),
                api.getSettings(),
                api.getCartRecoveryStats(),
            ]);

            setCampaigns(Array.isArray(campaignList) ? campaignList : []);
            setTemplates(Array.isArray(tplList) ? tplList : []);
            setDevices(Array.isArray(deviceList) ? deviceList : []);
            setDailyStats(daily || { count: 0, date: '' });
            setSettings(sett || { dailyLimit: 50, dailyLimitEnabled: true });
            setCartStats(cart || { totalAbandoned: 0, messagesSent: 0, recoveredUsers: 0, totalEntries: 0 });
        } catch {
            // no-op
        }
    }

    useEffect(() => { load(); }, []);

    useEffect(() => {
        if (Object.keys(campaignUpdates || {}).length === 0) return;
        load();
    }, [campaignUpdates]);

    const activeDevices = devices.filter((d) => d.status === 'connected').length;
    const sent = campaigns.reduce((acc, c) => acc + (c.messages?.filter((m) => m.status === 'sent').length || 0), 0);
    const failed = campaigns.reduce((acc, c) => acc + (c.messages?.filter((m) => m.status === 'failed').length || 0), 0);
    const total = sent + failed;
    const successRate = total > 0 ? Math.round((sent / total) * 100) : 0;
    const dailyPct = settings.dailyLimitEnabled
        ? Math.min(100, Math.round((dailyStats.count / Math.max(1, settings.dailyLimit || 50)) * 100))
        : 0;

    const recentCampaigns = [...campaigns]
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 6);

    return (
        <div className="page-content dashpro-page">
            <section className="dashpro-hero">
                <div className="dashpro-hero-glow" />
                <div className="dashpro-hero-head">
                    <p className="dashpro-kicker">Operations Overview</p>
                    <h1 className="dashpro-title">Ecommerce WhatsApp Dashboard</h1>
                    <p className="dashpro-subtitle">
                        Monitor abandoned-cart recovery, campaign delivery, and connected device capacity from a single control surface.
                    </p>
                </div>
                <div className="dashpro-actions">
                    <button className="btn btn-primary" onClick={() => navigate('/integrations/shopify')}>Configure Integrations</button>
                    <button className="btn btn-ghost" onClick={() => navigate('/campaigns')}>Open Campaigns</button>
                    <button className="btn btn-ghost" onClick={() => navigate('/devices')}>Manage Devices</button>
                </div>
            </section>

            <section className="dashpro-metrics-grid">
                <MetricCard
                    title="Connected Devices"
                    value={activeDevices}
                    sub={`${devices.length} total sessions`}
                    tone="green"
                    onClick={() => navigate('/devices')}
                />
                <MetricCard
                    title="Templates"
                    value={templates.length}
                    sub="All message types supported"
                    tone="blue"
                    onClick={() => navigate('/templates')}
                />
                <MetricCard
                    title="Campaign Success"
                    value={`${successRate}%`}
                    sub={`${sent} sent | ${failed} failed`}
                    tone="orange"
                    onClick={() => navigate('/campaigns')}
                />
                <MetricCard
                    title="Daily Usage"
                    value={`${dailyPct}%`}
                    sub={`${dailyStats.count}/${settings.dailyLimit || 50} used`}
                    tone="purple"
                    onClick={() => navigate('/settings')}
                />
            </section>

            <section className="dashpro-content-grid">
                <article className="card dashpro-panel">
                    <div className="dashpro-panel-head">
                        <h2>Cart Recovery Performance</h2>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/integrations/shopify')}>Manage</button>
                    </div>
                    <div className="dashpro-cart-grid">
                        <div className="dashpro-mini-card">
                            <p className="dashpro-mini-label">Total Abandoned Carts</p>
                            <h3>{cartStats.totalAbandoned}</h3>
                        </div>
                        <div className="dashpro-mini-card">
                            <p className="dashpro-mini-label">Recovery Messages Sent</p>
                            <h3>{cartStats.messagesSent}</h3>
                        </div>
                        <div className="dashpro-mini-card">
                            <p className="dashpro-mini-label">Recovered Users</p>
                            <h3>{cartStats.recoveredUsers}</h3>
                        </div>
                        <div className="dashpro-mini-card">
                            <p className="dashpro-mini-label">Recovery Rate</p>
                            <h3>
                                {cartStats.totalAbandoned > 0
                                    ? `${Math.round((cartStats.recoveredUsers / cartStats.totalAbandoned) * 100)}%`
                                    : '0%'}
                            </h3>
                        </div>
                    </div>
                </article>

                <article className="card dashpro-panel">
                    <div className="dashpro-panel-head">
                        <h2>Recent Campaigns</h2>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/campaigns')}>View All</button>
                    </div>

                    {recentCampaigns.length === 0 ? (
                        <p className="empty-state">No campaigns yet.</p>
                    ) : (
                        <div className="dashpro-campaign-list">
                            {recentCampaigns.map((c) => {
                                const totalMessages = c.messages?.length || 0;
                                const sentCount = c.messages?.filter((m) => m.status === 'sent').length || 0;
                                const statusColor = c.status === 'running' ? 'var(--orange)' : c.status === 'completed' ? 'var(--green)' : c.status === 'failed' ? 'var(--red)' : 'var(--txt3)';

                                return (
                                    <div key={c.id} className="dashpro-campaign-item">
                                        <div className="dashpro-campaign-main">
                                            <div className="dashpro-campaign-name" title={c.name}>{c.name}</div>
                                            <div className="dashpro-campaign-sub">{sentCount}/{totalMessages} sent</div>
                                        </div>
                                        <span className="badge" style={{ color: statusColor, borderColor: `${statusColor}44`, background: `${statusColor}1a` }}>
                                            {c.status || 'draft'}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </article>
            </section>

            <section className="card dashpro-footer-strip">
                <div className="dashpro-footer-item">
                    <span className="dashpro-footer-dot dashpro-dot-green" />
                    <p>Active devices: <strong>{activeDevices}</strong></p>
                </div>
                <div className="dashpro-footer-item">
                    <span className="dashpro-footer-dot dashpro-dot-blue" />
                    <p>Messages sent: <strong>{sent}</strong></p>
                </div>
                <div className="dashpro-footer-item">
                    <span className="dashpro-footer-dot dashpro-dot-orange" />
                    <p>Daily limit: <strong>{settings.dailyLimitEnabled ? settings.dailyLimit || 50 : 'Disabled'}</strong></p>
                </div>
            </section>
        </div>
    );
}
