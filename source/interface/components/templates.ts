import { typeElement } from '../atoms/typography.ts';
import type { Actions, PromptTemplate } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import {
  createActionBar, createButton, createField, createIconButton, createInput, createSpinner,
  createStatus, createTextarea, el, openModal,
} from './index.ts';

const text = i18n.templates;
export interface TemplateActions {
  templates(reload?: boolean): Promise<PromptTemplate[]>;
  createTemplate: Actions['createTemplate'];
}

export function createTemplates({ templates, createTemplate }: TemplateActions, existing: boolean, select: (value: string) => void) {
  const root = el('div', 'sense-templates sense-col');
  root.hidden = true;
  let commands: PromptTemplate[] = [];
  let query: string | undefined, error = '';
  let loading = false, running = false;

  async function load(reload: boolean) {
    if (loading) return;
    loading = true;
    error = '';
    render();
    try { commands = await templates(reload); }
    catch { error = reload ? text.reloadFailed : text.loadFailed; }
    finally { loading = false; render(); }
  }

  function create() {
    let saving = false;
    openModal({ title: text.create, background: document.getElementById('app')!, canClose: async () => !saving,
      render(body, close, cancel) {
        const name = createInput();
        name.autocomplete = 'off';
        name.autocapitalize = 'off';
        name.placeholder = 'review';
        const markdown = createTextarea();
        markdown.rows = 6;
        markdown.placeholder = text.example;
        const nameField = createField(name, { label: text.name, showLabel: true });
        const content = createField(markdown, { label: text.body, showLabel: true });
        const form = el('form', 'sense-col');
        const save = createButton(existing ? text.saveReload : i18n.prompts.save, { variant: 'primary', type: 'submit' });
        form.append(nameField.root, content.root, typeElement('p', 'secondary', '', text.hint), createActionBar({ right: [cancel, save], wrap: true }));
        body.append(form);
        name.focus();
        form.onsubmit = async event => {
          event.preventDefault();
          if (saving) return;
          if (!/^[^\s/\\]+$/.test(name.value)) return nameField.fail(text.invalid);
          if (!markdown.value.trim()) return content.fail(text.invalid);
          saving = cancel.disabled = name.readOnly = markdown.readOnly = true;
          save.setLoading(true);
          try {
            await createTemplate(name.value, markdown.value);
            close();
            void load(existing);
          } catch (cause) {
            const code = cause instanceof Error ? cause.message : '';
            nameField.fail(code === 'TEMPLATE_EXISTS' ? text.exists : code === 'INVALID_INPUT' ? text.invalid : text.failed);
          } finally {
            saving = cancel.disabled = name.readOnly = markdown.readOnly = false;
            save.setLoading(false);
          }
        };
      },
    });
  }

  function render() {
    const matches = commands.filter(item => item.name.startsWith(query ?? ''));
    root.hidden = query === undefined || (!!query && !matches.length && !error && !loading);
    root.replaceChildren();
    if (root.hidden) return;
    const add = createButton(text.create, { variant: 'ghost', icon: 'plus', disabled: loading || running, onClick: create });
    const reload = createIconButton('refresh', { label: text.reload, disabled: running, onClick: () => void load(true) });
    root.append(createActionBar({ flush: true, left: add, right: loading ? createSpinner() : existing ? reload : [] }));
    if (error) root.append(createStatus(error, true));
    for (const {name, description, argumentHint} of matches) {
      const choice = createButton(`/${name}`, { variant: 'ghost', onClick: () => select(`/${name} `) });
      choice.title = description;
      choice.onmousedown = event => event.preventDefault();
      choice.append(typeElement('span', 'secondary', 'ui-template-detail', [argumentHint, description].filter(Boolean).join(' · ')));
      root.append(choice);
    }
  }

  function update(draft: string, busy: boolean, compacting: boolean) {
    const next = !compacting && /^\/\S*$/.test(draft) ? draft.slice(1) : undefined;
    if (query === next && running === busy) return;
    const opening = query === undefined && next !== undefined;
    query = next;
    running = busy;
    if (opening && !loading) void load(false);
    else render();
  }
  return { root, update };
}
