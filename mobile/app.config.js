const fs = require('node:fs');
const path = require('node:path');

// Adds the Firebase file that Android notifications need to the settings in app.json. It comes from
// an EAS file variable or from mobile/google-services.json. Without it the app builds without alerts.
module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const file =
    process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : null);
  return file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
};
