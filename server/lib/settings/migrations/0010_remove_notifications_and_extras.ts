import type { AllSettings } from '@server/lib/settings';

const removedMainKeys = [
  'locale',
  'discoverRegion',
  'streamingRegion',
  'originalLanguage',
  'defaultQuotas',
  'versionCheck',
];

type LegacyRadarr = { is4k?: boolean; isDefault?: boolean };

const removeNotificationsAndExtras = (settings: any): AllSettings => {
  delete settings.notifications;
  delete settings.vapidPublic;
  delete settings.vapidPrivate;

  if (settings.main) {
    for (const key of removedMainKeys) {
      delete settings.main[key];
    }
  }

  // 0011 later turns the server list into a single object
  if (!Array.isArray(settings.radarr)) {
    return settings;
  }

  // Keep only the regular Radarr servers; a 4K one survives only when it is
  // the sole server, so requests still have somewhere to go
  const radarr: LegacyRadarr[] = settings.radarr ?? [];
  const regular = radarr.filter((server) => !server.is4k);
  const kept = regular.length ? regular : radarr;

  if (kept.length && !kept.some((server) => server.isDefault)) {
    kept[0].isDefault = true;
  }
  for (const server of kept) {
    delete server.is4k;
  }
  settings.radarr = kept;

  return settings;
};

export default removeNotificationsAndExtras;
