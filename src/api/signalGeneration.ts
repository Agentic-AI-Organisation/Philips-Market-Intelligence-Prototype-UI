import { axiosInstance, isAPIError } from '~/utils/apiClient';

import { ApiError } from './client';
import {
  toSignalGenerationStatus,
  type SignalGenerationStatus,
} from './signalGenerationMapping';

export type { SignalGenerationStatus } from './signalGenerationMapping';

// Progress of the bulk generation research-api starts when a smart column is
// created, or its prompt changes (standard or personal). Any signed-in user.

export const signalGenerationApi = {
  // GET /signal-generation/{job_id}/status. 404 (4063) means the job matches
  // no per-account runs yet — usually just picked up a moment late.
  status: async (jobId: string): Promise<SignalGenerationStatus> => {
    try {
      const response = await axiosInstance.request<unknown>({
        method: 'get',
        url: `/signal-generation/${encodeURIComponent(jobId)}/status`,
      });
      const status = toSignalGenerationStatus(response.data);
      if (!status) throw new ApiError(0, 'Unexpected generation status');
      return status;
    } catch (error) {
      if (isAPIError(error)) {
        throw new ApiError(error.response?.status ?? 0, error.message);
      }
      throw error;
    }
  },
};
