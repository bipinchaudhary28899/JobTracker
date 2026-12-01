// Allows plain-HTTP API calls (a JobTracker server on your laptop or LAN, e.g. http://192.168.1.20:3100).
// Release builds block cleartext by default, so without this the APK can't reach a local server.
// When the app is built for a deployed HTTPS server (EXPO_PUBLIC_API_URL=https://…), cleartext stays off.
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    const httpsOnly = /^https:\/\//i.test(process.env.EXPO_PUBLIC_API_URL ?? "");
    const app = cfg.modResults.manifest.application?.[0];
    if (app) app.$["android:usesCleartextTraffic"] = httpsOnly ? "false" : "true";
    return cfg;
  });
