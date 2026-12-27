import { i18n } from './i18n/index.ts';
import { showToast } from './components/index.ts';

export function unavailable() {
  showToast(i18n.custom.unavailable);
}
