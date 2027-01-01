export type TextVariant = 'body' | 'reading' | 'label' | 'secondary' | 'caption';
export type HeadingVariant = 'body' | 'label' | 'display' | 'heading' | 'title' | 'subtitle';
type TypeRole = TextVariant | HeadingVariant | 'code' | 'keyboard' | 'message' | 'badge' | 'numeric' | 'selected';

export function typeClass(role: TypeRole) {
  return `sense-type-${role}`;
}

export function typeAttributes(variant: TextVariant | HeadingVariant) {
  const heading = variant === 'display' || variant === 'heading' || variant === 'title' || variant === 'subtitle';
  const className = `${heading ? 'sense-heading' : 'sense-text'} ${typeClass(variant)}`;
  return { className, 'data-variant': variant };
}
