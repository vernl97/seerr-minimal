export interface PublicSettingsResponse {
  initialized: boolean;
  applicationTitle: string;
  applicationUrl: string;
  localLogin: boolean;
  mediaServerLogin: boolean;
  cacheImages: boolean;
  newPlexLogin: boolean;
  plexClientIdentifier: string;
}

export interface StatusResponse {
  version: string;
  commitTag: string;
  restartRequired: boolean;
}
