import type { Authenticate } from '../interface/index.ts';
import { readSession, request } from './session.ts';

export const authenticate: Authenticate = async (setup, data, reset) => {
  try {
    await request(setup ? 'setup' : 'login', data, AbortSignal.timeout(30000));
    reset();
    return await readSession();
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'FORBIDDEN') throw error;
    const state = await readSession();
    if (!state.authenticated && state.setupRequired !== setup) throw new Error('STATE_CHANGED');
    return state;
  }
};
