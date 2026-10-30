import type { AllSettings } from '@server/lib/settings';

const removedMainKeys = [
  'hideAvailable',
  'hideRequested',
  'mediaServerType',
  'youtubeUrl',
];

const singleRadarrAndTrims = (settings: any): AllSettings => {
  if (settings.main) {
    for (const key of removedMainKeys) {
      delete settings.main[key];
    }
  }

  // Trust proxy and CSRF moved to main; proxy, DNS cache, IPv4 and the
  // request timeout are gone
  if (settings.network) {
    settings.main = {
      ...settings.main,
      trustProxy: settings.network.trustProxy ?? false,
      csrfProtection: settings.network.csrfProtection ?? false,
    };
    delete settings.network;
  }

  // Requests only ever went to the default server, so that one is kept
  if (Array.isArray(settings.radarr)) {
    const server =
      settings.radarr.find((radarr: any) => radarr.isDefault) ??
      settings.radarr[0];

    if (server) {
      delete server.id;
      delete server.name;
      delete server.isDefault;
      settings.radarr = server;
    } else {
      delete settings.radarr;
    }
  }

  return settings;
};

export default singleRadarrAndTrims;
