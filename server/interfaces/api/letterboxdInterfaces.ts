import type { LetterboxdProgress } from '@server/api/letterboxd';
import type { MediaRequestStatus, MediaStatus } from '@server/constants/media';

export type { LetterboxdProgress };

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
  results: LetterboxdMovie[];
  // Films without a TMDB movie (TV, shorts, …), which can't be requested
  unmatched: { slug: string; title: string; year?: number }[];
}

// POST /letterboxd/list starts reading a list in the background; the client
// polls GET /letterboxd/list/:id until it is done or failed
export interface LetterboxdImportStarted {
  id: string;
}

export type LetterboxdImportStatus =
  | { state: 'running'; progress: LetterboxdProgress }
  | { state: 'done'; result: LetterboxdListResponse }
  | { state: 'failed'; message: string };
