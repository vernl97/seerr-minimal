import type { MediaRequestStatus, MediaStatus } from '@server/constants/media';

export interface LetterboxdMovie {
  tmdbId: number;
  title: string;
  year?: number;
  posterPath?: string;
  // Only what the UI needs to tell whether the movie can still be requested
  mediaInfo?: {
    status: MediaStatus;
    requests: { status: MediaRequestStatus }[];
  };
}

export interface LetterboxdListResponse {
  title: string;
  url: string;
  // The list has more films than the import reads
  truncated: boolean;
  results: LetterboxdMovie[];
  // Films without a TMDB movie (TV, shorts, …), which can't be requested
  unmatched: { slug: string; title: string; year?: number }[];
}
