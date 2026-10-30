import type { AllSettings } from '@server/lib/settings';

// Job intervals now live in code, Radarr tags are gone, and the list of
// applied migrations was never read
const fixedJobsNoTags = (settings: any): AllSettings => {
  delete settings.jobs;
  delete settings.migrations;
  if (settings.radarr) {
    delete settings.radarr.tags;
    delete settings.radarr.tagRequests;
  }
  return settings;
};

export default fixedJobsNoTags;
