import type { AllSettings } from '@server/lib/settings';

// New users always get the request permission, and posters load straight
// from TMDB, so these settings no longer do anything
const simpleRolesNoImageCache = (settings: any): AllSettings => {
  if (settings.main) {
    delete settings.main.cacheImages;
    delete settings.main.defaultPermissions;
  }
  if (settings.jobs) {
    delete settings.jobs['image-cache-cleanup'];
  }
  return settings;
};

export default simpleRolesNoImageCache;
