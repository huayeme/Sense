import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useState } from 'react';
import {
  Button, ChatComposer, Combobox, CopyButton, CopyInput, Grid, InlineEditor, Input, ModelList, NavigationBar, ProviderDirectory,
  Row, SegmentedControl, Select, SettingRow, SettingsPanel, Stack, ThemeProvider,
} from '../source/interface/ui.ts';
import { Markdown } from '../source/interface/screens/markdown.tsx';
import { i18n } from '../source/interface/i18n/index.ts';

const root = createRoot(document.body.appendChild(document.createElement('main')));

function Editor() {
  const [value, setValue] = useState('code');
  return <InlineEditor label="Edit" originalValue="code" value={value} onValueChange={setValue}
    saveLabel="Save" cancelLabel="Cancel" onSave={text => { window.saved = text; }} onCancel={() => {}} />;
}

function Layout({ back }) {
  return <Stack>
    <div style={{ width: 325 }}>
      <NavigationBar title={i18n.chat.systemSettings} back={back && { label: 'Back' }} close={{ label: 'Close' }} />
    </div>
    {['split', 4, 'cards'].map(columns => (
      <Row key={columns} role="group">
        <Grid columns={columns}><span>Content</span></Grid>
        <Button>Action</Button>
      </Row>
    ))}
    <Stack align="start" role="group"><Grid columns="split"><span>Stack</span></Grid></Stack>
  </Stack>;
}

export function render(view, { text, back, platform = 'mobile', theme = 'light', current, child, enabled = ['A', 'B', 'C'] } = {}) {
  const models = ['A', 'B', 'C'].map(id => ({ id, name: id, enabled: enabled.includes(id),
    contextWindow: 8192, maxTokens: 1024, image: false, thinking: false }));
  const options = [{ value: 'a', label: 'Short' }, { value: 'b', label: text }];
  flushSync(() => root.render(<ThemeProvider platform={platform} theme={theme}>
    {view === 'typography' && <Stack>
      <SettingRow label="Setting" description="Hint" field="text"><Input aria-label="Value" /></SettingRow>
      <SettingRow compact label="Password" description="This hint should wrap before the action does.">
        <Button>Change</Button>
      </SettingRow>
      <Input label="Field" />
      <SegmentedControl label="Mode" options={options} defaultValue="a" />
      <ProviderDirectory providers={[{ id: 'sample', name: 'Sample', detail: 'API', connected: true }]} onSelect={() => {}} />
      <ChatComposer value="" onValueChange={() => {}} onSend={() => {}}
        model={{ groups: [{ label: 'Group', items: options }], value: 'a', onSelect() {}, onConfigure() {} }}
        thinking={{ options, value: 'b', onSelect() {} }} />
    </Stack>}
    {view === 'markdown' && <Markdown text={text} partial={false} />}
    {view === 'editor' && <Editor />}
    {view === 'copy' && <CopyButton text={text} copyLabel="Copy" copiedLabel="Copied" failedLabel="Failed"
      onError={() => { window.errors++; }} />}
    {view === 'copy-input' && <CopyInput aria-label="Path" value={text} copyLabel="Copy" copiedLabel="Copied" failedLabel="Failed" />}
    {view === 'fields' && <Stack>
      <Input aria-label="Price" suffix="USD" />
      <Input aria-label="Fixed" suffix="USD" readOnly />
      <Select label="Select" options={options} />
      <Combobox label="Search" options={options} emptyText="None" />
    </Stack>}
    {view === 'cards' && <ModelList models={models.map(model => ({ ...model, name: text, editable: true }))}
      onEdit={() => {}} onDelete={() => {}} onEnabledChange={() => {}} />}
    {view === 'layout' && <Layout back={back} />}
    {view === 'settings' && <SettingsPanel title="Settings" back={{ label: 'Back' }} close={{ label: 'Close' }}
      navigation={{ groups: [[{ id: 'user', label: 'User', icon: 'user' }]], current, onSelect() {} }}
      pages={child ? [{ key: 'child', children: 'Child page' }] : []}>
      <Input aria-label="Draft" />
    </SettingsPanel>}
    {view === 'models' && <ModelList models={models} onEnabledChange={id => { window.toggled = id; }} />}
  </ThemeProvider>));
}
