import type { AllSettings } from '@server/lib/settings';

// The X-API-Key header is gone, and the Plex web app URL was never read
const noApiKey = (settings: any): AllSettings => {
  if (settings.main) {
    delete settings.main.apiKey;
  }
  if (settings.plex) {
    delete settings.plex.webAppUrl;
  }
  return settings;
};

export default noApiKey;
