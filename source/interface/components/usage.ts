import { typeClass, typeElement } from '../atoms/typography.ts';
import type { SessionUsage } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { createButton, el } from './index.ts';

const number = new Intl.NumberFormat(i18n.app.locale);
const dollars = new Intl.NumberFormat(i18n.app.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
const percent = new Intl.NumberFormat(i18n.app.locale, { maximumFractionDigits: 2 });

function usageTrigger(mount?: typeof import('../mobile/settings.js').mountTopbarButton) {
  const { title } = i18n.usage;
  if (mount) {
    const host = el('div', 'ui-topbar-trigger');
    const { button, render } = mount(host, { icon: 'cpu', title, children: title });
    return { host, button, update(label: string, name: string) {
      render({ icon: 'cpu', title, children: label, 'aria-label': name });
    } };
  }
  const button = createButton(title, { variant: 'ghost', icon: 'cpu' });
  button.title = title;
  return { host: button, button, update(label: string, name: string) {
    button.setLabel(label);
    button.ariaLabel = name;
  } };
}

export function createUsage(mount?: typeof import('../mobile/settings.js').mountTopbarButton) {
  const labels = i18n.usage;
  const root = el('div');
  const trigger = usageTrigger(mount);
  const panel = el('div', 'sense-usage');
  panel.popover = 'auto';
  trigger.button.popoverTargetElement = panel;
  const facts = el('dl');
  panel.append(typeElement('h3', 'subtitle', '', labels.title), facts, typeElement('p', 'caption', '', labels.note));

  function update(usage?: SessionUsage) {
    root.hidden = !usage;
    if (!usage) {
      if (panel.matches(':popover-open')) panel.hidePopover();
      root.replaceChildren();
      return;
    }
    if (!root.firstChild) root.append(trigger.host, panel);
    const { contextUsage: context, tokens, cost } = usage;
    const ratio = context?.percent == null ? '' : `${percent.format(context.percent)}%`;
    trigger.update(ratio || labels.title, `${labels.title} ${ratio}`.trim());
    const used = context?.tokens == null ? labels.unknown : number.format(context.tokens);
    const rows = [
      [labels.context, context ? `${used} / ${number.format(context.contextWindow)}` : used],
      [labels.input, number.format(tokens.input)],
      [i18n.models.cacheRead, number.format(tokens.cacheRead)],
      [i18n.models.cacheWrite, number.format(tokens.cacheWrite)],
      [i18n.models.outputPrice, number.format(tokens.output)],
      [labels.total, number.format(tokens.total)],
      [labels.cost, dollars.format(cost)],
    ];
    facts.replaceChildren(...rows.flatMap(([label, value]) => [typeElement('dt', 'secondary', '', label), el('dd', typeClass('numeric'), value)]));
  }
  return { root, update };
}
