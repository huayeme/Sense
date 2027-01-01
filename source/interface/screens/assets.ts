let pending: Promise<typeof import('../mobile/settings.js')> | undefined;

export function loadUI() {
  if (pending) return pending;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../mobile/settings.css', import.meta.url).href;
  const styles = new Promise<void>((resolve, reject) => {
    link.onload = () => resolve();
    link.onerror = reject;
    document.head.append(link);
  });
  pending = Promise.all([import('../mobile/settings.js'), styles]).then(([ui]) => ui).catch(error => {
    link.remove();
    pending = undefined;
    throw error;
  });
  return pending;
}
