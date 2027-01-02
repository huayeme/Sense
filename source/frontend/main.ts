import { lock, readSession, traceStartup } from './session.ts';
import * as ui from '../interface/index.ts';
import { authenticate } from './access.ts';

let resumeApp: (() => void) | undefined, setupRequired: boolean;
type Restore = {controller: AbortController; delay: number; pending?: boolean; retry?: ReturnType<typeof setTimeout>};
async function start(state: ui.SessionState) {
  if (!state.authenticated) {
    setupRequired = state.setupRequired;
    if (location.hash === '#expired' && !setupRequired) return ui.showExpired(() => {
      history.replaceState(null, '', location.pathname);
      ui.showLogin(false, authenticate, readSession);
    });
    return ui.showLogin(setupRequired, authenticate, readSession);
  }
  if (location.pathname === '/interface/login') return ui.enterSite();
  const { loadPreferences } = await import('./preferences.ts');
  const preferences = await loadPreferences();
  const { startApp } = await import('./app.ts');
  resumeApp = await startApp(preferences, () => traceStartup());
}

ui.showStartup();
const ready = readSession().then(start).catch(() => { traceStartup(true); ui.showFailure(); });
let restoring: Restore | null;

async function verify() {
  if (!restoring || restoring.pending) return;
  const check = restoring;
  check.pending = true;
  clearTimeout(check.retry);
  await ready;
  if (check !== restoring) return;
  let state;
  try {
    const timeout = setTimeout(() => check.controller.abort(), 10000);
    try { state = await readSession(check.controller.signal); }
    finally { clearTimeout(timeout); }
  } catch {
    if (check !== restoring) return;
    check.pending = false;
    ui.showReconnect();
    check.controller = new AbortController();
    check.retry = setTimeout(verify, check.delay);
    check.delay = Math.min(10000, check.delay * 2);
    return;
  }
  if (check !== restoring) return;
  restoring = null;
  if (resumeApp && !state.authenticated) return lock();
  // The old sign-in form must never become interactive on the way to the site.
  if (!resumeApp && state.authenticated && location.pathname === '/interface/login') return ui.enterSite();
  if (!resumeApp && (state.authenticated || state.setupRequired !== setupRequired)) {
    await start(state).catch(() => ui.showFailure());
  }
  ui.hideShield();
  resumeApp?.();
}

addEventListener('pagehide', event => {
  clearTimeout(restoring?.retry);
  restoring?.controller.abort();
  restoring = null;
  if (!event.persisted) return;
  ui.showShield();
});
addEventListener('pageshow', event => {
  if (!event.persisted || restoring) return;
  restoring = { controller: new AbortController(), delay: 1500 };
  verify();
});
addEventListener('online', verify);
