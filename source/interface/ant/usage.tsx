import { Button, Flex, Popover, Typography } from 'antd';
import { PieChartOutlined } from '@ant-design/icons';
import { i18n } from '../i18n/index.ts';
import type { SessionUsage } from '../index.ts';

const number = new Intl.NumberFormat(i18n.app.locale);
const dollars = new Intl.NumberFormat(i18n.app.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
const percent = new Intl.NumberFormat(i18n.app.locale, { maximumFractionDigits: 2 });

export function Usage({ usage }: { usage: SessionUsage }) {
  const { contextUsage: context, tokens, cost } = usage;
  const labels = i18n.usage;
  const ratio = context?.percent == null ? '' : `${percent.format(context.percent)}%`;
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
  const details = <Flex vertical gap={6} style={{ width: 'min(264px, 76vw)', fontVariantNumeric: 'tabular-nums' }}>
    {rows.map(([label, value]) => <Flex key={label} justify="space-between" gap={12}>
      <Typography.Text type="secondary">{label}</Typography.Text><span>{value}</span>
    </Flex>)}
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{labels.note}</Typography.Text>
  </Flex>;
  return <Popover trigger="click" placement="bottomRight" title={labels.title} content={details}>
    <Button type="text" aria-label={`${labels.title} ${ratio}`.trim()} icon={<PieChartOutlined />}>{ratio}</Button>
  </Popover>;
}
