import styles from './styles/diagram.module.css';

// The isolated renderer draws on a light sheet in both themes.
export function diagramFrame() {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.className = styles.frame;
  frame.tabIndex = -1;
  return frame;
}

export function diagramTheme() {
  const style = getComputedStyle(document.body);
  const color = (name: string) => style.getPropertyValue(`--sense-palette-${name}`).trim();
  return {
    fontFamily: style.fontFamily, fontSize: style.fontSize,
    primaryColor: color('grey-96'), primaryTextColor: color('grey-16'), primaryBorderColor: color('grey-70'),
    lineColor: color('grey-38'), secondaryColor: color('grey-94'), tertiaryColor: color('white'), edgeLabelBackground: color('white'),
  };
}
