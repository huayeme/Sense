import type { SessionUsage } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { createButton, el } from './index.ts';

const number = new Intl.NumberFormat(i18n.app.locale);
const dollars = new Intl.NumberFormat(i18n.app.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
const percent = new Intl.NumberFormat(i18n.app.locale, { maximumFractionDigits: 2 });

export function createUsage() {
  const labels = i18n.usage;
  const root = el('div');
  const button = createButton(labels.title, { variant: 'ghost', icon: 'cpu' });
  const panel = el('div', 'sense-usage');
  panel.popover = 'auto';
  button.popoverTargetElement = panel;
  button.title = labels.title;
  const facts = el('dl');
  panel.append(el('h3', 't-heading', labels.title), facts, el('p', 't-caption', labels.note));

  function update(usage?: SessionUsage) {
    root.hidden = !usage;
    if (!usage) {
      if (panel.matches(':popover-open')) panel.hidePopover();
      root.replaceChildren();
      return;
    }
    if (!root.firstChild) root.append(button, panel);
    const { contextUsage: context, tokens, cost } = usage;
    const ratio = context?.percent == null ? '' : `${percent.format(context.percent)}%`;
    button.setLabel(ratio || labels.title);
    button.ariaLabel = `${labels.title} ${ratio}`.trim();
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
    facts.replaceChildren(...rows.flatMap(([label, value]) => [el('dt', 't-caption', label), el('dd', '', value)]));
  }
  return { root, update };
}
