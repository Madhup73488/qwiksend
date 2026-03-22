export default function AbandonedCartsList({ entries, onMarkRecovered }) {
    const panelStyle = {
        background: 'var(--bg2)',
        border: '1.5px solid var(--border)',
        borderRadius: 14,
        padding: 16,
        overflow: 'visible',
    };

    function statusBadgeClass(status) {
        if (status === 'sent') return 'badge-sent';
        if (status === 'recovered') return 'badge-done';
        if (status === 'abandoned') return 'badge-pending';
        if (status === 'failed') return 'badge-failed';
        if (status === 'skipped') return 'badge-gray';
        return 'badge-gray';
    }

    function messageSent(entry) {
        return entry.status === 'sent' || !!entry.sentAt;
    }

    return (
        <div style={panelStyle}>
            <h2 style={{ marginBottom: 10 }}>Abandoned Checkouts</h2>
            <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                    <thead>
                        <tr>
                            <th>Customer</th>
                            <th>Phone</th>
                            <th>Checkout Link</th>
                            <th>Updated</th>
                            <th>Status</th>
                            <th>Message</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.length === 0 ? (
                            <tr>
                                <td colSpan="7" className="empty-state">No abandoned checkouts.</td>
                            </tr>
                        ) : entries.map((entry) => (
                            <tr key={entry.id}>
                                <td>{entry.customerName || '-'}</td>
                                <td>{entry.phone || '-'}</td>
                                <td>
                                    {entry.checkoutLink ? (
                                        <a href={entry.checkoutLink} target="_blank" rel="noreferrer">Open</a>
                                    ) : '-'}
                                </td>
                                <td>{new Date(entry.lastEventAt || entry.createdAt || Date.now()).toLocaleString()}</td>
                                <td><span className={`badge ${statusBadgeClass(entry.status === 'recovered' ? 'recovered' : 'abandoned')}`}>{entry.status === 'recovered' ? 'recovered' : 'abandoned'}</span></td>
                                <td>
                                    <span className={`badge ${messageSent(entry) ? 'badge-sent' : 'badge-gray'}`}>
                                        {messageSent(entry) ? 'sent' : 'not sent'}
                                    </span>
                                </td>
                                <td>
                                    {entry.status !== 'recovered' ? (
                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                            <button className="btn btn-ghost btn-xs" onClick={() => onMarkRecovered(entry.id)}>Mark Recovered</button>
                                        </div>
                                    ) : '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
