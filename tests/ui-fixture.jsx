import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useState } from 'react';
import {
  Button, CopyButton, FormActions, Grid, InlineEditor, ModelDetail, ModelEditForm, ModelList,
  NavigationBar, Panel, Row, Stack, ThemeProvider,
} from '../source/interface/ui.ts';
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

function Models({ models }) {
  const [selection, select] = useState(null);
  const [draft, edit] = useState(null);
  const model = selection?.model;
  return <>
    <ModelList models={models} onEnabledChange={id => { window.toggled = id; }}
      onOpen={(model, returnFocus) => select({ model, returnFocus })} />
    <Panel open={!!model} title={draft ? 'Edit' : 'Details'} returnFocus={selection?.returnFocus}
      onClose={() => draft ? edit(null) : select(null)} closeLabel="Close"
      footer={draft ? <FormActions submit={{ form: 'model', label: 'Save' }} cancel={{ label: 'Cancel', onClick: () => edit(null) }} />
        : <Button onClick={() => edit({ ...model, contextWindow: String(model.contextWindow), maxTokens: String(model.maxTokens) })}>Edit</Button>}>
      {draft ? <ModelEditForm id="model" value={draft} onValueChange={edit} onSave={value => { window.saved = value; edit(null); }} />
        : model && <ModelDetail model={model} />}
    </Panel>
  </>;
}

export function render(view, { text, back, enabled = ['A', 'B', 'C'] } = {}) {
  const models = ['A', 'B', 'C'].map(id => ({ id, name: id, enabled: enabled.includes(id),
    contextWindow: 8192, maxTokens: 1024, image: false, thinking: false }));
  flushSync(() => root.render(<ThemeProvider platform="mobile" theme="light">
    {view === 'editor' && <Editor />}
    {view === 'copy' && <CopyButton text={text} copyLabel="Copy" copiedLabel="Copied" failedLabel="Failed"
      onError={() => { window.errors++; }} />}
    {view === 'layout' && <Layout back={back} />}
    {view === 'models' && <Models models={models} />}
  </ThemeProvider>));
}
