import { useState, useMemo } from 'react';
import Modal from '../Modal.jsx';

export default function CartRecoveryCampaignModal({ entries, templates, devices, onClose, onSubmit, isLoading }) {
    const [form, setForm] = useState({
        campaignName: '',
        templateId: '',
        delayMinutes: 60,
        selectedIds: [],
    });

    const selectedEntries = useMemo(() => 
        entries.filter(e => form.selectedIds.includes(e.id)),
        [entries, form.selectedIds]
    );

    const selectedTemplate = templates.find(t => t.id === form.templateId);

    function toggleEntry(id) {
        setForm(p => ({
            ...p,
            selectedIds: p.selectedIds.includes(id)
                ? p.selectedIds.filter(x => x !== id)
                : [...p.selectedIds, id],
        }));
    }

    function toggleAll() {
        setForm(p => ({
            ...p,
            selectedIds: p.selectedIds.length === entries.length ? [] : entries.map(e => e.id),
        }));
    }

    async function handleSubmit() {
        if (!form.campaignName.trim()) return;
        if (!form.templateId) return;
        if (!form.selectedIds.length) return;
        if (!devices.length) return;

        await onSubmit({
            name: form.campaignName.trim(),
            templateId: form.templateId,
            delayMinutes: Number(form.delayMinutes),
            cartRecoveryIds: form.selectedIds,
            deviceIds: devices.map(d => d.id),
            source: 'shopify',
        });
    }

    const PRESET_DELAYS = [
        { label: '1 minute', value: 1 },
        { label: '30 minutes', value: 30 },
        { label: '1 hour', value: 60 },
        { label: '24 hours', value: 1440 },
        { label: '2 days', value: 2880 },
        { label: '3 days', value: 4320 },
    ];

    return (
        <Modal title="Create Cart Recovery Campaign" onClose={onClose} size="lg">
            {/* Campaign Details */}
            <div className="form-group">
                <label>Campaign Name</label>
                <input
                    type="text"
                    value={form.campaignName}
                    onChange={(e) => setForm(p => ({ ...p, campaignName: e.target.value }))}
                    placeholder="e.g., Cart Abandonment Follow-up"
                />
            </div>

            {/* Template Selection */}
            <div className="form-group">
                <label>Message Template</label>
                <select
                    value={form.templateId}
                    onChange={(e) => setForm(p => ({ ...p, templateId: e.target.value }))}
                >
                    <option value="">Select a template...</option>
                    {templates.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                </select>
                {selectedTemplate && (
                    <p style={{ fontSize: 12, color: 'var(--txt2)', marginTop: 6 }}>
                        Available variables: <code style={{ color: 'var(--green)' }}>{'{{name}}, {{phone}}, {{checkout_link}}, {{cart_items}}'}</code>
                    </p>
                )}
            </div>

            {/* Send Delay */}
            <div className="form-group">
                <label>Send Message After</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
                    {PRESET_DELAYS.map(preset => (
                        <button
                            key={preset.value}
                            type="button"
                            onClick={() => setForm(p => ({ ...p, delayMinutes: preset.value }))}
                            style={{
                                padding: '8px 12px',
                                borderRadius: 8,
                                border: `1.5px solid ${form.delayMinutes === preset.value ? 'var(--blue)' : 'var(--border)'}`,
                                background: form.delayMinutes === preset.value ? 'var(--blue-dim)' : 'var(--bg2)',
                                color: form.delayMinutes === preset.value ? 'var(--blue)' : 'var(--txt)',
                                fontSize: 12,
                                fontWeight: 500,
                                cursor: 'pointer',
                            }}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
                    <div>
                        <label style={{ fontSize: 11 }}>Custom delay (minutes)</label>
                        <input
                            type="number"
                            min="1"
                            value={form.delayMinutes}
                            onChange={(e) => setForm(p => ({ ...p, delayMinutes: Math.max(1, Number(e.target.value)) }))}
                        />
                    </div>
                </div>
            </div>

            {/* Entry Selection */}
            <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Select Abandoned Checkouts ({form.selectedIds.length}/{entries.length})</label>
                    <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={toggleAll}
                    >
                        {form.selectedIds.length === entries.length ? 'Deselect All' : 'Select All'}
                    </button>
                </div>

                <div style={{ 
                    maxHeight: 250, 
                    overflowY: 'auto', 
                    border: '1px solid var(--border)', 
                    borderRadius: 8, 
                    padding: 10,
                    background: 'var(--bg2)',
                }}>
                    {entries.length === 0 ? (
                        <p style={{ fontSize: 12, color: 'var(--txt3)', margin: 0 }}>No abandoned checkouts available</p>
                    ) : entries.map(entry => (
                        <label key={entry.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={form.selectedIds.includes(entry.id)}
                                onChange={() => toggleEntry(entry.id)}
                            />
                            <div style={{ fontSize: 12, flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 500, color: 'var(--txt)' }}>{entry.customerName || 'Guest'}</div>
                                <div style={{ fontSize: 11, color: 'var(--txt3)' }}>{entry.phone}</div>
                            </div>
                        </label>
                    ))}
                </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost" onClick={onClose} disabled={isLoading}>
                    Cancel
                </button>
                <button
                    className="btn btn-primary"
                    onClick={handleSubmit}
                    disabled={isLoading || !form.campaignName.trim() || !form.templateId || !form.selectedIds.length}
                >
                    {isLoading ? 'Creating...' : 'Create Campaign'}
                </button>
            </div>
        </Modal>
    );
}
