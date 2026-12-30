const logos = import.meta.glob<string>('./providers/*.svg', { eager: true, query: '?url', import: 'default' });

const aliases = new Map([
  ['cloudflare-ai-gateway', 'cloudflare-workers-ai'],
  ['opencode-go', 'opencode'],
  ['zai-coding', 'zai'],
]);

export function providerLogo(provider: string) {
  const id = provider.trim().toLowerCase().replace(/-cn$/, '');
  const name = id.startsWith('qwen-') ? 'qwen-token-plan'
    : id.startsWith('xiaomi-') ? 'xiaomi' : aliases.get(id) ?? id;
  return { name, src: logos[`./providers/${name}.svg`] };
}
