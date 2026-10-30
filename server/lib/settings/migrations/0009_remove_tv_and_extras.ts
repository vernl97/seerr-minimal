import type { AllSettings } from '@server/lib/settings';

const removedMainKeys = [
  'hideBlocklisted',
  'blocklistRegion',
  'blocklistLanguage',
  'blocklistedTags',
  'blocklistedTagsLimit',
  'partialRequestsEnabled',
  'enableSpecialEpisodes',
];

const removedJobs = [
  'plex-recently-added-scan',
  'plex-full-scan',
  'plex-watchlist-sync',
  'jellyfin-recently-added-scan',
  'jellyfin-full-scan',
  'sonarr-scan',
  'process-blocklisted-tags',
];

const removeTvAndExtras = (settings: any): AllSettings => {
  delete settings.sonarr;
  delete settings.tautulli;
  delete settings.metadataSettings;
  delete settings.jellyfin;

  if (settings.plex) {
    delete settings.plex.libraries;
  }

  if (settings.main) {
    for (const key of removedMainKeys) {
      delete settings.main[key];
    }
    if (settings.main.defaultQuotas) {
      delete settings.main.defaultQuotas.tv;
    }
  }

  if (settings.jobs) {
    for (const job of removedJobs) {
      delete settings.jobs[job];
    }
  }

  // 0011 later turns the server list into a single object
  if (Array.isArray(settings.radarr)) {
    for (const radarr of settings.radarr) {
      delete radarr.overrideRule;
    }
  }

  return settings;
};

export default removeTvAndExtras;
