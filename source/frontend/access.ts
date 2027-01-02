import type { Authenticate } from '../interface/index.ts';
import { request, RequestRejected } from './session.ts';

// The POST can establish acceptance, not whether the browser has a usable
// session. A lost response or stale CSRF token calls for a read, not a replay.
export const authenticate: Authenticate = async (setup, data) => {
  try {
    await request(setup ? 'setup' : 'login', data, AbortSignal.timeout(30000));
    return 'accepted';
  } catch (error) {
    if (error instanceof RequestRejected) {
      if (error.message === 'STATE_CHANGED') return 'changed';
      if (error.message !== 'FORBIDDEN') throw error;
    }
    return 'uncertain';
  }
};
