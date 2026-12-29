import { i18n } from './i18n/index.ts';
import { showToast } from './components/index.ts';

export function unavailable(action: string) {
  showToast(i18n.unsupported.action(action));
}
