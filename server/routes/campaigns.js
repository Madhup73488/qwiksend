'use strict';
const router  = require('express').Router();
const storage = require('../../src/storage');
const { v4: uuidv4 }    = require('uuid');
const { normalizePhone } = require('../utils/phone');

function toCartItemsText(items) {
    if (!items) return '';
    if (typeof items === 'string') return items;
    if (!Array.isArray(items)) return '';
    return items
        .map((item) => {
            const title = String(item?.title || item?.name || item?.product_title || 'Item').trim();
            const qty = Number(item?.quantity || 1);
            return `${title} x${Number.isFinite(qty) ? qty : 1}`;
        })
        .join(', ');
}

router.get('/', async (_req, res) => {
    res.json(await storage.getCampaigns());
});

router.post('/', async (req, res) => {
    const { name, templateId, templateIds, contactIds, numbers, deviceIds, msgType, textMessage, variables } = req.body;
    const tplPool   = Array.isArray(templateIds) && templateIds.length ? templateIds : (templateId ? [templateId] : []);
    const isText    = msgType === 'text';
    if (!name) return res.status(400).json({ error: 'name required' });
    if (!isText && !tplPool.length) return res.status(400).json({ error: 'template(s) required' });
    if (isText && !textMessage)     return res.status(400).json({ error: 'textMessage required' });

    let messages = [];
    if (Array.isArray(numbers) && numbers.length) {
        messages = numbers.filter(Boolean).map(n => {
            const num = normalizePhone(n);
            return { contactId: null, contactName: num, number: num, status: 'pending', sentAt: null, error: null };
        });
    } else if (Array.isArray(contactIds) && contactIds.length) {
        const allContacts = await storage.getContacts();
        messages = allContacts.filter(c => contactIds.includes(c.id)).map(c => ({
            contactId: c.id, contactName: c.name, number: c.number, status: 'pending', sentAt: null, error: null,
        }));
    }
    if (!messages.length) return res.status(400).json({ error: 'No recipients resolved' });

    // Resolve sendMode — support legacy instantSend boolean
    let sendMode = req.body.sendMode || 'safe';
    if (!['safe','instant','safest'].includes(sendMode)) sendMode = 'safe';
    // back-compat: if caller only sent instantSend:true, treat as instant
    if (sendMode === 'safe' && req.body.instantSend === true) sendMode = 'instant';

    const campaigns = await storage.getCampaigns();
    const campaign  = {
        id: uuidv4(),
        name: name.trim(),
        msgType: isText ? 'text' : 'template',
        templateId:  tplPool[0] || null,
        templateIds: tplPool,
        textMessage: isText ? textMessage : '',
        deviceIds:   Array.isArray(deviceIds) ? deviceIds : [],
        sendMode,
        instantSend: sendMode === 'instant', // back-compat flag
        variables:   Array.isArray(variables)  ? variables : [],
        status: 'draft',
        createdAt:   new Date().toISOString(),
        startedAt:   null,
        completedAt: null,
        safetyNote:  null,
        messages,
    };
    campaigns.push(campaign);
    await storage.saveCampaigns(campaigns);
    res.json(campaign);
});

router.delete('/:id', async (req, res) => {
    let campaigns = await storage.getCampaigns();
    campaigns = campaigns.filter(c => c.id !== req.params.id);
    await storage.saveCampaigns(campaigns);
    res.json({ success: true });
});

// Clone a campaign and reset all messages to pending
router.post('/:id/resend', async (req, res) => {
    const campaigns = await storage.getCampaigns();
    const original  = campaigns.find(c => c.id === req.params.id);
    if (!original) return res.status(404).json({ error: 'Campaign not found' });
    const clone = {
        ...original,
        id: uuidv4(),
        name: original.name.replace(/^(\(Resend\) )+/, '') + ' (Resend)',
        status: 'draft',
        createdAt:   new Date().toISOString(),
        startedAt:   null,
        completedAt: null,
        safetyNote:  null,
        messages: original.messages.map(m => ({ ...m, status: 'pending', sentAt: null, error: null })),
    };
    campaigns.push(clone);
    await storage.saveCampaigns(campaigns);
    res.json(clone);
});

// Clone a campaign with ONLY the failed messages reset to pending
router.post('/:id/retry-failed', async (req, res) => {
    const campaigns = await storage.getCampaigns();
    const original  = campaigns.find(c => c.id === req.params.id);
    if (!original) return res.status(404).json({ error: 'Campaign not found' });
    const failedMessages = (original.messages || []).filter(m => m.status === 'failed');
    if (!failedMessages.length) return res.status(400).json({ error: 'No failed messages found' });
    const clone = {
        ...original,
        id: uuidv4(),
        name: original.name.replace(/^(\(Retry Failed\) )+/, '') + ' (Retry Failed)',
        status: 'draft',
        createdAt:   new Date().toISOString(),
        startedAt:   null,
        completedAt: null,
        safetyNote:  null,
        messages: failedMessages.map(m => ({ ...m, status: 'pending', sentAt: null, error: null })),
    };
    campaigns.push(clone);
    await storage.saveCampaigns(campaigns);
    res.json(clone);
});


// Create campaign from abandoned Shopify checkouts with delay scheduling
router.post('/cart-recovery', async (req, res) => {
    const { name, templateId, deviceIds, cartRecoveryIds, delayMinutes, source } = req.body;
    
    if (!name?.trim()) return res.status(400).json({ error:'Campaign name required' });
    if (!templateId) return res.status(400).json({ error: 'Template required' });
    if (!Array.isArray(deviceIds) || !deviceIds.length) return res.status(400).json({ error: 'Select WhatsApp sessions' });
    if (!Array.isArray(cartRecoveryIds) || !cartRecoveryIds.length) return res.status(400).json({ error: 'Select abandoned checkouts' });
    if (!delayMinutes || delayMinutes < 1) return res.status(400).json({ error: 'Valid delay required' });

    try {
        const cartRecoveryEntries = await storage.getCartRecoveryEntries();
        const selectedEntries = cartRecoveryEntries.filter(e => cartRecoveryIds.includes(e.id));
        
        if (!selectedEntries.length) return res.status(400).json({ error: 'No valid entries found' });

        const delay = Math.max(1, Number(delayMinutes || 1));
        const sendAtIso = new Date(Date.now() + delay * 60 * 1000).toISOString();

        // Create messages from abandoned checkouts
        const messages = selectedEntries.map(entry => ({
            contactId: null,
            contactName: entry.customerName || 'Guest',
            number: normalizePhone(entry.phone || ''),
            status: 'pending',
            sentAt: null,
            error: null,
            cartRecoveryId: entry.id,
            checkoutLink: entry.checkoutLink || '',
            cartDetails: toCartItemsText(entry.cartItems),
            sendAt: sendAtIso,
        })).filter(m => m.number);

        if (!messages.length) return res.status(400).json({ error: 'No valid phone numbers in selected entries' });

        const campaigns = await storage.getCampaigns();
        const campaign = {
            id: uuidv4(),
            name: name.trim(),
            msgType: 'template',
            templateId,
            templateIds: [templateId],
            textMessage: '',
            deviceIds,
            sendMode: 'safe',
            variables: [],
            status: 'draft',
            createdAt: new Date().toISOString(),
            startedAt: null,
            completedAt: null,
            safetyNote: null,
            isCartRecovery: true,
            delayMinutes: delay,
            cartRecoverySource: source || 'shopify',
            messages,
        };
        
        campaigns.push(campaign);
        await storage.saveCampaigns(campaigns);
        res.json(campaign);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
