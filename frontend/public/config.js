// The app's settings, read before it starts. Empty here: development and tests use
// VITE_API_URL and AuthCore's name and logo. The Docker image answers /config.js itself,
// from the container's API_URL, APP_NAME and LOGO_URL, so the same image works for anyone.
// To preview a brand locally: window.AUTHCORE_CONFIG = { appName: 'Acme', logoUrl: '/acme.png' }
window.AUTHCORE_CONFIG = {}
