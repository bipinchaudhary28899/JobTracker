// Signs release builds with your own upload key and turns on R8 shrinking.
//
// The keystore and its passwords never live in this repo. Gradle reads them from
// ~/.gradle/gradle.properties (or -P flags / ORG_GRADLE_PROJECT_* env vars):
//
//   JOBTRACKER_UPLOAD_STORE_FILE=/absolute/path/to/upload-keystore.jks
//   JOBTRACKER_UPLOAD_STORE_PASSWORD=...
//   JOBTRACKER_UPLOAD_KEY_ALIAS=jobtracker-upload
//   JOBTRACKER_UPLOAD_KEY_PASSWORD=...
//
// Without those properties, release builds fall back to the debug key (fine for local
// testing, not for the Play Store). `android/` is generated, so this runs on every prebuild.
const { withAppBuildGradle, withGradleProperties } = require("expo/config-plugins");

const SIGNING = `
        release {
            if (project.hasProperty('JOBTRACKER_UPLOAD_STORE_FILE')) {
                storeFile file(JOBTRACKER_UPLOAD_STORE_FILE)
                storePassword JOBTRACKER_UPLOAD_STORE_PASSWORD
                keyAlias JOBTRACKER_UPLOAD_KEY_ALIAS
                keyPassword JOBTRACKER_UPLOAD_KEY_PASSWORD
            }
        }`;

function withSigningConfig(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes("JOBTRACKER_UPLOAD_STORE_FILE")) {
      // Add a release signingConfig next to the debug one.
      src = src.replace(/signingConfigs\s*\{\s*\n(\s*)debug\s*\{/, (m) => m.replace(/debug\s*\{/, `${SIGNING.trim()}\n        debug {`));
      // Use it for release builds when the upload key is configured.
      src = src.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig project.hasProperty('JOBTRACKER_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });
}

function withShrinking(config) {
  return withGradleProperties(config, (cfg) => {
    const set = (key, value) => {
      const item = cfg.modResults.find((p) => p.type === "property" && p.key === key);
      if (item) item.value = value;
      else cfg.modResults.push({ type: "property", key, value });
    };
    set("android.enableMinifyInReleaseBuilds", "true");
    set("android.enableShrinkResourcesInReleaseBuilds", "true");
    // Phones only need ARM; x86_64 keeps the emulator working. Drops 32-bit x86.
    set("reactNativeArchitectures", "armeabi-v7a,arm64-v8a,x86_64");
    return cfg;
  });
}

module.exports = (config) => withShrinking(withSigningConfig(config));
