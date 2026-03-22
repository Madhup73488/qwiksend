'use strict';
const router        = require('express').Router();
const { v4: uuidv4 } = require('uuid');
const QRCode        = require('qrcode');
const storage       = require('../../src/storage');
const deviceManager = require('../../src/deviceManager');
const { getLicenseData, validateLicenseKeyOnline, getMachineId } = require('../license');

router.get('/', async (_req, res) => {
    res.json(await storage.getDevices());
});

router.post('/', async (req, res) => {
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Device name is required' });

    const devices   = await storage.getDevices();
    const licData   = getLicenseData();
    const licResult = licData?.key ? await validateLicenseKeyOnline(licData.key, getMachineId()) : null;
    const deviceLimit = licResult?.deviceLimit ?? 3;
    if (devices.length >= deviceLimit)
        return res.status(400).json({ error: `Device limit reached (${deviceLimit} devices on your plan)` });

    const device = {
        id:        uuidv4(),
        name:      name.trim(),
        sessionId: `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
        status:    'qr_pending',
        createdAt: new Date().toISOString(),
    };
    devices.push(device);
    await storage.saveDevices(devices);
    deviceManager.init(device.id);
    res.status(201).json(device);
});

router.get('/:id/qr', async (req, res) => {
    const devices = await storage.getDevices();
    const device  = devices.find(d => d.id === req.params.id);
    if (!device) return res.status(404).json({ error: 'Device not found' });

    if (!deviceManager.get(device.id)) deviceManager.init(device.id);

    const inst = deviceManager.get(device.id);
    const qr   = inst?.getQR() || null;
    if (!qr) {
        const instStatus = inst?.getStatus().status || device.status;
        if (instStatus === 'ready') {
            device.status = 'connected';
            await storage.saveDevices(devices);
            return res.json({ status: 'connected', qrDataUrl: null });
        }
        return res.json({ status: device.status, qrDataUrl: null });
    }

    try {
        const dataUrl = await QRCode.toDataURL(qr, { width: 300, margin: 2 });
        res.json({ status: device.status, qrDataUrl: dataUrl });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:id', async (req, res) => {
    let devices = await storage.getDevices();
    const idx   = devices.findIndex(d => d.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Device not found' });
    await deviceManager.remove(req.params.id);
    devices.splice(idx, 1);
    await storage.saveDevices(devices);
    res.json({ success: true });
});

module.exports = router;
