'use strict';
const router = require('express').Router();
const storage = require('../../src/storage');
const cartRecoveryEngine = require('../services/cartRecoveryEngine');

router.get('/entries', async (req, res) => {
    const { status, source, limit } = req.query;
    let entries = await storage.getCartRecoveryEntries();

    if (status && status !== 'all') entries = entries.filter((e) => e.status === status);
    if (source && source !== 'all') entries = entries.filter((e) => e.source === source);

    entries.sort((a, b) => new Date(b.lastEventAt || b.createdAt || 0) - new Date(a.lastEventAt || a.createdAt || 0));

    const n = Number(limit || 0);
    if (Number.isFinite(n) && n > 0) entries = entries.slice(0, n);

    res.json(entries);
});

router.get('/stats', async (_req, res) => {
    const entries = await storage.getCartRecoveryEntries();
    const totalAbandoned = entries.filter((e) => e.status === 'abandoned' || e.status === 'failed').length;
    const messagesSent = entries.filter((e) => e.status === 'sent').length;
    const recoveredUsers = entries.filter((e) => e.status === 'recovered').length;

    res.json({
        totalAbandoned,
        messagesSent,
        recoveredUsers,
        totalEntries: entries.length,
    });
});

router.post('/:id/mark-recovered', async (req, res) => {
    const entries = await storage.getCartRecoveryEntries();
    const entry = entries.find((e) => e.id === req.params.id);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });

    entry.funnelStage = 'abandoned';
    entry.status = 'recovered';
    entry.recoveredAt = new Date().toISOString();
    entry.nextSendAt = null;
    entry.lastError = null;

    await storage.saveCartRecoveryEntries(entries);
    res.json(entry);
});

router.post('/:id/move-to-abandoned', async (req, res) => {
    const entries = await storage.getCartRecoveryEntries();
    const entry = entries.find((e) => e.id === req.params.id);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });

    entry.funnelStage = 'abandoned';
    entry.status = 'abandoned';
    entry.lastError = 'Manually moved to abandoned';

    await storage.saveCartRecoveryEntries(entries);
    res.json(entry);
});

router.post('/maintenance/reset-shopify-skipped', async (_req, res) => {
    const entries = await storage.getCartRecoveryEntries();
    const now = Date.now();
    let updated = 0;

    for (const entry of entries) {
        if (String(entry.source || '').toLowerCase() !== 'shopify') continue;
        if (entry.status !== 'skipped') continue;

        entry.funnelStage = 'event';
        entry.status = 'event';
        entry.lastError = 'Re-queued from skipped state';
        entry.nextSendAt = new Date(now + 10 * 60 * 1000).toISOString();
        updated += 1;
    }

    if (updated > 0) await storage.saveCartRecoveryEntries(entries);
    res.json({ ok: true, updated });
});

router.post('/run-now', async (_req, res) => {
    try {
        const result = await cartRecoveryEngine.runNow();
        res.json(result);
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message || 'Failed to run cart recovery worker' });
    }
});

module.exports = router;
