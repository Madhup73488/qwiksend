'use strict';
// Chatbot engine — matches keyword-triggered conversation flows
const path          = require('path');
const fs            = require('fs');
const storage       = require('../../src/storage');
const deviceManager = require('../../src/deviceManager');
const { IMAGES_DIR } = require('../constants');

const sessionCooldowns = new Map(); // flowId:jid -> last trigger time

function matchKeyword(body, kw, matchType, caseSensitive) {
    let text = body || '', keyword = kw || '';
    if (!caseSensitive) { text = text.toLowerCase(); keyword = keyword.toLowerCase(); }
    switch (matchType) {
        case 'exact':       return text === keyword;
        case 'starts_with': return text.startsWith(keyword);
        case 'ends_with':   return text.endsWith(keyword);
        case 'contains':
        default:            return text.includes(keyword);
    }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

deviceManager.on('incoming_message', async ({ phone, jid, body, deviceId }) => {
    try {
        const flows  = await storage.getChatbotFlows();
        // flow.sessionIds holds the device ids — match any; fall back to legacy sessionId
        const active = flows.filter(f => f.active && (Array.isArray(f.sessionIds) ? f.sessionIds.includes(deviceId) : f.sessionId === deviceId));
        if (!active.length) return;

        const isGroup = (jid || '').includes('@g.us');
        const optouts = await storage.getOptoutRecords();
        const isOptedOut = optouts.some(r => r.phone === phone && r.type === 'optout');

        // Load templates once (needed for template-type nodes)
        let templates = null;

        for (const flow of active) {
            if (isOptedOut) continue;
            if (flow.targetType === 'individual' && isGroup)  continue;
            if (flow.targetType === 'group'      && !isGroup) continue;

            // ── keyword matching — field is triggerKeywords ─────────────────
            const keywords = Array.isArray(flow.triggerKeywords) ? flow.triggerKeywords : [];
            if (keywords.length === 0) continue; // no keywords configured → skip
            const caseSensitive = !!flow.matchCase; // stored as matchCase, not caseSensitive
            if (!keywords.some(kw => matchKeyword(body, kw, flow.matchType || 'contains', caseSensitive))) continue;

            // ── per-flow cooldown ───────────────────────────────────────────
            const cooldownMs = (flow.cooldownMinutes || 0) * 60 * 1000;
            const ck   = `${flow.id}:${jid}`;
            const last = sessionCooldowns.get(ck) || 0;
            if (cooldownMs > 0 && Date.now() - last < cooldownMs) continue;

            const waInst = deviceManager.get(deviceId);
            if (!waInst || !waInst.isReady()) continue;

            const nodes = Array.isArray(flow.nodes) ? flow.nodes : [];
            sessionCooldowns.set(ck, Date.now());
            flow.totalConversations = (flow.totalConversations || 0) + 1;

            // Delay between nodes comes from the flow-level setting
            const betweenDelayMs = (flow.messageDelaySeconds || 0) * 1000;

            for (let ni = 0; ni < nodes.length; ni++) {
                const node = nodes[ni];

                // ── Resolve message text ────────────────────────────────────
                // Nodes store text in node.content (not node.text)
                let messageText = node.content || node.text || '';

                // If it's a template node, look up the template for its text
                if (node.messageType === 'template' && node.templateId) {
                    if (!templates) templates = await storage.getTemplates();
                    const tpl = templates.find(t => t.id === node.templateId);
                    if (tpl) {
                        messageText = tpl.text || tpl.body || tpl.content || '';
                    }
                }

                // ── Resolve attachment ──────────────────────────────────────
                // Nodes store attachment in node.attachmentFile (not node.imageFile)
                let imagePath = null, mediaType = null;
                const attachFile = node.attachmentFile || node.imageFile || node.mediaFile;
                if (attachFile) {
                    const ap = path.join(IMAGES_DIR, attachFile);
                    if (fs.existsSync(ap)) {
                        imagePath = ap;
                        // attachmentType stores the media kind; fall back to extension sniff
                        mediaType = node.attachmentType || node.mediaType || null;
                        if (!mediaType) {
                            const ext = path.extname(attachFile).toLowerCase();
                            if (['.mp4','.mov','.avi','.mkv'].includes(ext))      mediaType = 'video';
                            else if (['.mp3','.ogg','.m4a','.wav','.aac'].includes(ext)) mediaType = 'audio';
                            else if (['.pdf','.doc','.docx','.xls','.xlsx','.txt','.zip'].includes(ext)) mediaType = 'document';
                            else mediaType = 'image';
                        }
                    }
                }

                // Skip nodes with nothing to send
                if (!messageText && !imagePath) continue;

                // Inter-node delay (from flow setting, applied before every node except the first)
                if (ni > 0 && betweenDelayMs > 0) await sleep(betweenDelayMs);

                const btnType  = node.buttonType  || 'none';
                const buttons  = Array.isArray(node.buttons)       ? node.buttons.filter(Boolean)       : [];
                const listBtn  = node.listButtonText                || 'View Options';
                const listSect = Array.isArray(node.listSections)   ? node.listSections                 : [];

                try {
                    await waInst.sendMessage(jid, messageText, imagePath, btnType, buttons, listBtn, listSect, mediaType);
                } catch (sendErr) { console.error('[Chatbot] Send error:', sendErr.message); }
            }

            // persist updated conversation count
            await storage.saveChatbotFlows(flows);
            break; // fire only first matching flow
        }
    } catch (err) { console.error('[Chatbot] Engine error:', err.message); }
});
