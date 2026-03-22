export default function CartRecoveryPanel({ cartRecovery, onChange }) {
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

    return (
        <div style={panelStyle}>
            <h2 style={{ marginBottom: 10 }}>Abandoned Checkout Tracking</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div className="form-group">
                    <label>Move To Abandoned After (minutes)</label>
                    <input
                        type="number"
                        min="10"
                        value={cartRecovery.delayMinutes}
                        onChange={(e) => onChange({ delayMinutes: e.target.value })}
                        style={fieldStyle}
                    />
                </div>
                <div className="form-group">
                    <label>Retry Delay (minutes)</label>
                    <input
                        type="number"
                        min="10"
                        value={cartRecovery.retryDelayMinutes}
                        onChange={(e) => onChange({ retryDelayMinutes: e.target.value })}
                        style={fieldStyle}
                    />
                </div>
                <div className="form-group">
                    <label>Max Retries</label>
                    <input
                        type="number"
                        min="0"
                        value={cartRecovery.maxRetries}
                        onChange={(e) => onChange({ maxRetries: e.target.value })}
                        style={fieldStyle}
                    />
                </div>
            </div>

            <p style={{ marginTop: 8, fontSize: 12, color: 'var(--txt3)' }}>
                Message sending is handled from <strong>Campaigns</strong>. Create campaigns with template + audience (manual or abandoned checkouts).
            </p>

            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                    type="checkbox"
                    checked={!!cartRecovery.enabled}
                    onChange={(e) => onChange({ enabled: e.target.checked })}
                />
                Enable abandoned checkout tracking
            </label>
        </div>
    );
}
