// app.json, plus what must not be written there. google-services.json
// (Firebase, for push on Android) isn't in the repo: EAS gives its path in
// GOOGLE_SERVICES_JSON (a file variable, docs/play-store-guide.md). Without
// it the app builds and runs, with notifications unavailable.
module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  return googleServicesFile ? { ...config, android: { ...config.android, googleServicesFile } } : config;
};
