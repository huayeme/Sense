export type TextVariant = 'body' | 'label' | 'secondary' | 'caption';
export type HeadingVariant = 'body' | 'display' | 'heading' | 'title' | 'subtitle';
type TypeRole = TextVariant | HeadingVariant | 'code' | 'keyboard' | 'message' | 'badge' | 'numeric' | 'selected';

export function typeClass(role: TypeRole) {
  return `sense-type-${role}`;
}

export function typeAttributes(variant: TextVariant | HeadingVariant) {
  const heading = variant === 'display' || variant === 'heading' || variant === 'title' || variant === 'subtitle';
  const className = `${heading ? 'sense-heading' : 'sense-text'} ${typeClass(variant)}`;
  return { className, 'data-variant': variant };
}

// Native views use the same typography as JSX without mounting a React root per string.
export function typeElement<K extends keyof HTMLElementTagNameMap>(
  tag: K, variant: TextVariant | HeadingVariant, classes = '', value?: string | number,
) {
  const attributes = typeAttributes(variant);
  const node = document.createElement(tag);
  node.className = classes ? `${attributes.className} ${classes}` : attributes.className;
  node.dataset.variant = attributes['data-variant'];
  if (value != null) node.textContent = String(value);
  return node;
}
