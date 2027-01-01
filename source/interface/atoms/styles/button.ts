import styles from './button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'surface' | 'ghost' | 'plain' | 'ghostDanger' | 'dangerGhost' | 'destructive' | 'danger';

export function buttonAttributes(variant: ButtonVariant, iconOnly: boolean, loading: boolean) {
  return {
    className: styles.button,
    'data-variant': variant,
    'data-icon-only': iconOnly || undefined,
    'data-loading': loading || undefined,
  };
}

export const buttonContent = { className: styles.content };
export const buttonSpinner = { className: styles.spinner };
