import type { Appearance } from './index.ts';

const systemDark = matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(theme: Appearance['theme']) {
  const { dataset } = document.documentElement;
  dataset.senseTheme = theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme;
}

export function watchTheme(appearance: Appearance) {
  applyTheme(appearance.theme);
  systemDark.addEventListener('change', () => applyTheme(appearance.theme));
}

export async function encodeAvatar(file: File) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    if (!size) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(size, 512);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2,
      size, size, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/webp', 0.9);
    const prefix = 'data:image/webp;base64,';
    return url.startsWith(prefix) ? url.slice(prefix.length) : null;
  } finally { URL.revokeObjectURL(image.src); }
}
