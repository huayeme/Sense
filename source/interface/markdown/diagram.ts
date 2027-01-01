import { diagramFrame, diagramTheme } from '../atoms/diagram.ts';

let diagramReady: Promise<Window> | undefined;
function diagramSource(text: string) {
  diagramReady ??= new Promise((resolve) => {
    const frame = diagramFrame();
    frame.onload = () => resolve(frame.contentWindow!);
    frame.src = '/interface/markdown/diagram.html';
    document.body.append(frame);
  });
  return diagramReady.then(
    (target) =>
      new Promise<string | null>((resolve) => {
        const { port1, port2 } = new MessageChannel();
        const end = (svg: string | null) => {
          clearTimeout(timeout);
          port1.close();
          resolve(svg);
        };
        const timeout = setTimeout(() => end(null), 10000);
        port1.onmessage = (e: MessageEvent<unknown>) => end(typeof e.data === 'string' ? e.data : null);
        target.postMessage({ text, theme: diagramTheme() }, '*', [port2]);
      })
  );
}
export async function diagramImage(text: string) {
  const svg = await diagramSource(text);
  if (!svg) return null;
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  try { await image.decode(); return { src: image.src, width: image.naturalWidth }; }
  catch { return null; }
}
