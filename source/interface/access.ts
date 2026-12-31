import { createException } from './components/index.ts';
export { showAccess } from './components/index.ts';

export function showRetry(app: HTMLElement) {
  app.replaceChildren(createException('home', () => location.reload()));
}
