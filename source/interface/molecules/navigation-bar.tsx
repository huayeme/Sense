import { Button } from '../atoms/button.tsx';
import { Heading } from '../atoms/heading.tsx';
import { Grid, Stack } from '../atoms/layout.tsx';

type NavigationAction = {
  label: string;
  onClick: () => void;
};

export interface NavigationBarProps {
  title: string;
  back?: NavigationAction;
  close?: NavigationAction;
}

export function NavigationBar({ title, back, close }: NavigationBarProps) {
  return (
    <Grid columns="balanced" align="center" role="navigation" aria-label={title}>
      <Stack align="start">
        {back && <Button variant="ghost" icon="arrowLeft" aria-label={back.label} onClick={back.onClick} />}
      </Stack>
      <Heading level={2} variant="subtitle">{title}</Heading>
      <Stack align="end">
        {close && <Button variant="ghost" icon="close" aria-label={close.label} onClick={close.onClick} />}
      </Stack>
    </Grid>
  );
}
