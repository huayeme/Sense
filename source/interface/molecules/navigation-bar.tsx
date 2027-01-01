import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Grid, Row, Stack } from '../atoms/layout.tsx';

type NavigationAction = {
  label: string;
  onClick: () => void;
};

export interface NavigationBarProps {
  title: string;
  align?: 'center' | 'start';
  back?: NavigationAction;
  close?: NavigationAction;
}

export function NavigationBar({ title, align = 'center', back, close }: NavigationBarProps) {
  if (align === 'start') {
    return (
      <Row justify="between" align="center" gap="md" role="navigation" aria-label={title || close?.label || ''}>
        <Row align="center" gap="xs">
          {back && <Button variant="ghost" size="sm" icon="chevronLeft" aria-label={back.label} onClick={back.onClick} />}
          {title && <Heading level={2} variant="subtitle" truncate>{title}</Heading>}
        </Row>
        {close && <Button variant="ghost" size="sm" icon="close" aria-label={close.label} onClick={close.onClick} />}
      </Row>
    );
  }
  return (
    <Grid columns="balanced" align="center" role="navigation" aria-label={title}>
      <Stack align="start">
        {back && <Button variant="ghost" icon="arrowLeft" aria-label={back.label} onClick={back.onClick} />}
      </Stack>
      <Heading level={2} variant="subtitle" truncate>{title}</Heading>
      <Stack align="end">
        {close && <Button variant="ghost" icon="close" aria-label={close.label} onClick={close.onClick} />}
      </Stack>
    </Grid>
  );
}
