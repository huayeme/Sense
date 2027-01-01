import type { Actions, PromptScope } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { beginEntry } from '../components/index.ts';

const text = i18n.prompts;

export async function loadPrompt(button: HTMLButtonElement, actions: Actions, scope: PromptScope, id?: string) {
  const controller = new AbortController();
  const finish = beginEntry(button, controller);
  if (!finish) return;
  try {
    const prompt = await actions.readPrompt(scope, id, controller.signal);
    finish();
    if (!controller.signal.aborted && button.isConnected && !button.closest('[hidden]')) return prompt;
  } catch {
    finish(controller.signal.aborted ? undefined : text.loadFailed);
  }
}
