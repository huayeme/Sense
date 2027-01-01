import { i18n } from './i18n/index.ts';
import { showToast } from './screens/feedback.tsx';

export function unavailable(action: string) {
  showToast(i18n.unsupported.action(action));
}
