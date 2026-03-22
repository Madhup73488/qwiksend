import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import RecentCartEvents from '../components/integrations/RecentCartEvents.jsx';
import AbandonedCartsList from '../components/integrations/AbandonedCartsList.jsx';
import { useIntegrationsData } from './integrations/useIntegrationsData.js';

const panelStyle = {
    background: 'var(--bg2)',
    border: '1.5px solid var(--border)',
    borderRadius: 14,
    padding: 16,
    overflow: 'visible',
};

export default function IntegrationManagement({ source = 'shopify', title = 'Integration' }) {
    const navigate = useNavigate();
    const { showToast } = useApp();
    const [activeListTab, setActiveListTab] = useState('events');
    const { checkoutEvents, abandonedEntries, markRecovered, moveToAbandoned } = useIntegrationsData(showToast);

    const sourceKey = String(source || '').toLowerCase();

    const sourceEvents = useMemo(
        () => checkoutEvents.filter((entry) => String(entry.source || '').toLowerCase() === sourceKey),
        [checkoutEvents, sourceKey]
    );

    const sourceAbandoned = useMemo(
        () => abandonedEntries.filter((entry) => String(entry.source || '').toLowerCase() === sourceKey),
        [abandonedEntries, sourceKey]
    );

    const sourceRecovered = useMemo(
        () => abandonedEntries.filter((entry) => 
            String(entry.source || '').toLowerCase() === sourceKey && entry.status === 'recovered'
        ),
        [abandonedEntries, sourceKey]
    );

    return (
        <div className="page-content" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="page-header">
                <div>
                    <h1>{title} Management</h1>
                    <p className="page-sub">Track checkout events and abandoned checkouts separately.</p>
                </div>
                <button className="btn btn-ghost" type="button" onClick={() => navigate(`/integrations/${sourceKey}`)}>
                    Back To Setup
                </button>
            </div>

            <div style={panelStyle}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                        className={`btn ${activeListTab === 'events' ? 'btn-primary' : 'btn-ghost'}`}
                        type="button"
                        onClick={() => setActiveListTab('events')}
                    >
                        Checkout Events ({sourceEvents.length})
                    </button>
                    <button
                        className={`btn ${activeListTab === 'abandoned' ? 'btn-primary' : 'btn-ghost'}`}
                        type="button"
                        onClick={() => setActiveListTab('abandoned')}
                    >
                        Abandoned Checkouts ({sourceAbandoned.length - sourceRecovered.length})
                    </button>
                    <button
                        className={`btn ${activeListTab === 'recovered' ? 'btn-primary' : 'btn-ghost'}`}
                        type="button"
                        onClick={() => setActiveListTab('recovered')}
                    >
                        Recovered ({sourceRecovered.length})
                    </button>
                </div>
                <p style={{ marginTop: 10, marginBottom: 0, fontSize: 12, color: 'var(--txt3)' }}>
                    Entries move from Checkout Events to Abandoned Checkouts after worker validation. Converted orders appear in Recovered.
                </p>
            </div>

            {activeListTab === 'events'
                ? <RecentCartEvents entries={sourceEvents} onMarkRecovered={markRecovered} onMoveToAbandoned={moveToAbandoned} />
                : activeListTab === 'recovered'
                ? <AbandonedCartsList entries={sourceRecovered} onMarkRecovered={markRecovered} />
                : <AbandonedCartsList entries={sourceAbandoned.filter(e => e.status !== 'recovered')} onMarkRecovered={markRecovered} />}
        </div>
    );
}
