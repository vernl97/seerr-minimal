import type { AllSettings } from '@server/lib/settings';

// The Plex server is picked from plex.tv; only its machine ID is needed
const plexMachineIdOnly = (settings: any): AllSettings => {
  if (settings.plex) {
    delete settings.plex.ip;
    delete settings.plex.port;
    delete settings.plex.useSsl;
  }
  return settings;
};

export default plexMachineIdOnly;
