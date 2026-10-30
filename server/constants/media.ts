export enum MediaRequestStatus {
  // Values 1 and 3 are retired; keep the numbers stable for stored data.
  PROCESSING = 2,
  FAILED = 4,
  COMPLETED = 5,
}

export enum MediaType {
  MOVIE = 'movie',
  TV = 'tv',
}

export enum MediaStatus {
  UNKNOWN = 1,
  // Values 2, 4 (partially available) and 6 (blocklisted) are retired; keep
  // the numbers stable for stored data.
  PROCESSING = 3,
  AVAILABLE = 5,
  DELETED = 7,
}
