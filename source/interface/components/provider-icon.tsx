import { providerLogo } from '../icons/providers.ts';
import { providerIconAttributes } from '../styles/icon.ts';
import { Icon, type IconSize } from './icon.tsx';

export interface ProviderIconProps {
  provider: string;
  size?: IconSize;
  label?: string;
}

export function ProviderIcon({ provider, size = 'md', label }: ProviderIconProps) {
  const { name, src } = providerLogo(provider);
  const title = label?.trim();
  if (src) return <img {...providerIconAttributes(size, name)} src={src} alt={title ?? ''} />;
  const fallback = <Icon name="server" size={size} />;
  return title ? <span role="img" aria-label={title}>{fallback}</span> : fallback;
}
