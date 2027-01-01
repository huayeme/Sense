import { providerName } from './index.ts';

const logos = import.meta.glob<string>('./providers/*.svg', { eager: true, query: '?url', import: 'default' });

export function providerLogo(provider: string) {
  const name = providerName(provider);
  return { name, src: logos[`./providers/${name}.svg`] };
}
