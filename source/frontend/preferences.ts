import type { Preferences } from '../interface/index.ts';
import { titles, watchTheme, preloadAvatar } from '../interface/index.ts';
import { request, requestJson } from './session.ts';

export async function loadPreferences(): Promise<Preferences> {
  const { profile, appearance, avatar, enter, defaultThinking = 'auto' } = await requestJson('settings', undefined, AbortSignal.timeout(15000));
  // Localize the original default for every view without rewriting persisted names on startup.
  if (profile.displayName === 'User') profile.displayName = titles.user;
  const saved = structuredClone({ profile, appearance });
  const writes = new Map<string, Promise<boolean>>();
  watchTheme(appearance);

  function update(...[section, key, value]: Parameters<Preferences['update']>) {
    const target = section === 'profile' ? profile : appearance;
    const patch = { [key]: value };
    Object.assign(target, patch);
    const previous = writes.get(key) ?? Promise.resolve();
    const task: Promise<boolean> = previous.then(async () => {
      try {
        await request('settings', { [section]: patch }, AbortSignal.timeout(15000));
        Object.assign(saved[section], patch);
        return true;
      } catch {
        if (writes.get(key) !== task) return false;
        Object.assign(target, { [key]: section === 'profile' ? saved.profile[key] : saved.appearance[key] });
        return false;
      } finally {
        if (writes.get(key) === task) writes.delete(key);
      }
    });
    writes.set(key, task);
    return task;
  }

  function applyAvatar(version?: string | null) {
    profile.avatar = version && `../api/avatar?v=${version}`;
    if (profile.avatar) preloadAvatar(profile.avatar);
  }

  async function setAvatar(value: string | null) {
    const result = await requestJson('avatar', { avatar: value }, AbortSignal.timeout(30000));
    applyAvatar(result.avatar);
  }
  applyAvatar(avatar);
  return {
    profile, appearance, update, setAvatar, defaultThinking,
    enter: { computer: 'send', handheld: 'newline', ...enter },
    async saveEnter(this: Preferences, device, behavior) {
      const saved = await requestJson('settings', { enter: { [device]: behavior } }, AbortSignal.timeout(15000));
      if (saved.enter?.[device] !== behavior) throw new Error('INVALID_SETTINGS');
      Object.assign(this.enter, saved.enter);
    },
    async saveThinking(this: Preferences, level) {
      const saved = await requestJson('default-thinking', { level }, AbortSignal.timeout(15000));
      this.defaultThinking = saved.level;
    },
  };
}
