'use strict';
// License engine wrapper — loads bytecode in packaged Electron, JS source in dev
const { LICENSE_FILE } = require('./constants');

const _lic = process.versions.electron
    ? (require('bytenode'), require('../src/licenseEngine.jsc'))
    : require('../src/licenseEngine');

const getMachineId           = ()      => _lic.getMachineId();
const getLicenseData         = ()      => _lic.getLicenseData(LICENSE_FILE);
const saveLicenseData        = (data)  => _lic.saveLicenseData(LICENSE_FILE, data);
const validateOnline         = (k, m)  => _lic.validateOnline(k, m);
const getCachedOnlineResult  = (k, m)  => _lic.getCachedOnlineResult(k, m);
const validateLicenseKeyOnline = (k, m) => _lic.validateLicenseKeyOnline(k, m);
const isLicenseValidOnline   = ()      => _lic.isLicenseValidOnline(LICENSE_FILE);
const resetOnlineCache       = ()      => _lic.resetOnlineCache();

module.exports = {
    getMachineId,
    getLicenseData,
    saveLicenseData,
    validateOnline,
    getCachedOnlineResult,
    validateLicenseKeyOnline,
    isLicenseValidOnline,
    resetOnlineCache,
};
