export interface PublicSettingsResponse {
  initialized: boolean;
  applicationTitle: string;
  applicationUrl: string;
  hideAvailable: boolean;
  hideRequested: boolean;
  localLogin: boolean;
  mediaServerLogin: boolean;
  mediaServerType: number;
  cacheImages: boolean;
  newPlexLogin: boolean;
  youtubeUrl: string;
  plexClientIdentifier: string;
}

export interface StatusResponse {
  version: string;
  commitTag: string;
  restartRequired: boolean;
}
