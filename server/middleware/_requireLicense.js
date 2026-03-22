'use strict';
const { isLicenseValidOnline } = require('../license');

async function requireLicense(req, res, next) {
    const p = String(req.path || '');
    if (p === '/integrations/shopify/webhook' || p === '/integrations/woocommerce/webhook') {
        return next();
    }

    const valid = await isLicenseValidOnline();
    if (valid) return next();
    return res.status(403).json({ error: 'LicenseRequired' });
}

module.exports = requireLicense;
