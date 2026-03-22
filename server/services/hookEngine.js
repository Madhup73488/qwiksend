'use strict';
// Hook engine — forwards incoming messages to configured hook numbers
const storage       = require('../../src/storage');
const deviceManager = require('../../src/deviceManager');

deviceManager.on('incoming_message', async ({ phone, jid, body, deviceId }) => {
    try {
        const settings = await storage.getSettings();
        if (!settings.hookEnabled) return;

        const hookNumbers = await storage.getHookNumbers();
        const enabled     = hookNumbers.filter(h => h.enabled !== false);
        if (!enabled.length || !body) return;

        const inst = deviceManager.get(deviceId);
        if (!inst || !inst.isReady()) return;

        const forwardText = `[Hook] From ${phone}:\n${body}`;
        for (const h of enabled) {
            const hookJid = `${h.phone.replace(/\D/g, '')}@s.whatsapp.net`;
            try {
                await inst.sock.sendMessage(hookJid, { text: forwardText });
            } catch (e) { console.error('[Hook] Forward error to', h.phone, e.message); }
        }
    } catch (err) { console.error('[Hook] Engine error:', err.message); }
});
