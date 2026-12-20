import axios from 'axios';
import type { ErrorKind } from '../lib/outbox';
import type { ApiErrorPayload } from '../types';

/**
 * Only an answer in SheSafe's own format counts as final. A proxy or tunnel that is down can
 * also return 404, and treating that as final would throw away unsent locations.
 */
export function errorKind(error: unknown): ErrorKind {
  if (!axios.isAxiosError<ApiErrorPayload>(error)) return 'retry';
  const { response } = error;
  if (!response) return 'network';
  if (response.status === 401) return 'auth';
  const isOurs = typeof response.data?.error === 'string';
  return isOurs && [400, 404, 409].includes(response.status) ? 'gone' : 'retry';
}

export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorPayload>(error)) {
    const data = error.response?.data;
    if (data?.details?.length) {
      return data.details
        .map((detail) => detail.message)
        .filter(Boolean)
        .join('\n');
    }
    if (typeof data?.error === 'string' && data.error) return data.error;
    if (typeof data?.message === 'string' && data.message) return data.message;
    if (error.code === 'ECONNABORTED') {
      return 'The server took too long to respond. Please try again.';
    }
    if (!error.response) {
      return 'Cannot reach the server. Check your internet connection and API URL.';
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
