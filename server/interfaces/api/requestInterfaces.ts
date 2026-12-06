import type { MediaType } from '@server/constants/media';
import type { MediaRequest } from '@server/entity/MediaRequest';
import type { NonFunctionProperties, PaginatedResponse } from './common';

export interface RequestStateCounts {
  available: number;
  onTheWay: number;
  problem: number;
}

export interface RequestResultsResponse extends PaginatedResponse {
  results: (NonFunctionProperties<MediaRequest> & {
    canRemove?: boolean;
  })[];
  counts: RequestStateCounts;
  radarrUnreachable: boolean;
}

export type MediaRequestBody = {
  mediaType: MediaType;
  mediaId: number;
};
