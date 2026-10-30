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
  // Value 2 is retired.
  PROCESSING = 3,
  PARTIALLY_AVAILABLE,
  AVAILABLE,
  BLOCKLISTED,
  DELETED,
}
