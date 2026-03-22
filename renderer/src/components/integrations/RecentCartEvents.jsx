import { useState, useEffect } from 'react';

function CountdownTimer({ entry }) {
    const [remaining, setRemaining] = useState('');

    useEffect(() => {
        const updateTimer = () => {
            const lastEventTime = new Date(entry.lastEventAt || entry.createdAt).getTime();
            const tenMinutesMs = 10 * 60 * 1000;
            const elapsedMs = Date.now() - lastEventTime;
            const remainingMs = Math.max(0, tenMinutesMs - elapsedMs);

            if (remainingMs === 0) {
                setRemaining('Ready');
            } else {
                const secs = Math.ceil(remainingMs / 1000);
                const mins = Math.floor(secs / 60);
                const secsRem = secs % 60;
                setRemaining(`${mins}:${String(secsRem).padStart(2, '0')}`);
            }
        };

        updateTimer();
        const interval = setInterval(updateTimer, 1000);
        return () => clearInterval(interval);
    }, [entry]);

    return <span style={{ fontWeight: 500, color: remaining === 'Ready' ? 'var(--green)' : 'var(--txt1)' }}>{remaining}</span>;
}

export default function RecentCartEvents({ entries, onMarkRecovered, onMoveToAbandoned }) {
    const panelStyle = {
        background: 'var(--bg2)',
        border: '1.5px solid var(--border)',
        borderRadius: 14,
        padding: 16,
        overflow: 'visible',
    };

    return (
        <div style={panelStyle}>
            <h2 style={{ marginBottom: 10 }}>Checkout Events</h2>
            <p style={{ marginBottom: 16, fontSize: 12, color: 'var(--txt3)' }}>
                Entries automatically move to Abandoned Checkouts after 10 minutes with no new webhook updates.
            </p>
            <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Phone</th>
                            <th>Checkout Link</th>
                            <th>Auto-Move In</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.length === 0 ? (
                            <tr>
                                <td colSpan="5" className="empty-state">No checkout events.</td>
                            </tr>
                        ) : entries.map((entry) => (
                            <tr key={entry.id}>
                                <td>{entry.customerName || '-'}</td>
                                <td>{entry.phone || '-'}</td>
                                <td>
                                    {entry.checkoutLink ? (
                                        <a href={entry.checkoutLink} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Open</a>
                                    ) : '-'}
                                </td>
                                <td>
                                    <CountdownTimer entry={entry} />
                                </td>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                    <button className="btn btn-ghost btn-xs" onClick={() => onMoveToAbandoned(entry.id)}>
                                        Abandoned
                                    </button>
                                    <button className="btn btn-ghost btn-xs" onClick={() => onMarkRecovered(entry.id)} style={{ marginLeft: 4 }}>
                                        Recovered
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
