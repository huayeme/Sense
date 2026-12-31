import { useEffect, useState } from 'react';
import { Button, Flex, Form, Input, Modal, Spin, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type { Actions, PromptTemplate } from '../index.ts';
import { i18n } from '../i18n/index.ts';

const text = i18n.templates;
export interface TemplateActions {
  templates(reload?: boolean): Promise<PromptTemplate[]>;
  createTemplate: Actions['createTemplate'];
}

type Props = TemplateActions & {
  query: string; existing: boolean; running: boolean; select(command: string): void;
};

// This menu only completes command names. Pi receives the original command and arguments.
export function Templates({ query, existing, running, select, templates, createTemplate }: Props) {
  const [commands, setCommands] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<{ name: string; markdown: string }>();

  async function load(reload: boolean) {
    setLoading(true);
    setError('');
    try { setCommands(await templates(reload)); }
    catch { setError(reload ? text.reloadFailed : text.loadFailed); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(false); }, [templates]);

  async function save({ name, markdown }: { name: string; markdown: string }) {
    if (saving) return;
    setSaving(true);
    try {
      await createTemplate(name, markdown);
      form.resetFields();
      setOpen(false);
      await load(existing);
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : '';
      const message = code === 'TEMPLATE_EXISTS' ? text.exists : code === 'INVALID_INPUT' ? text.invalid : text.failed;
      form.setFields([{ name: 'name', errors: [message] }]);
    } finally { setSaving(false); }
  }

  const matches = commands.filter(item => item.name.startsWith(query));
  if (query && !matches.length && !error && !open) return null;
  return <Flex vertical gap={4} className="sense-templates">
    <Flex justify="space-between" align="center">
      <Button type="text" icon={<PlusOutlined />} disabled={loading || running} onClick={() => setOpen(true)}>{text.create}</Button>
      {loading ? <Spin size="small" /> : existing && <Button type="text" icon={<ReloadOutlined />} disabled={running}
        title={text.reload} aria-label={text.reload} onClick={() => load(true)} />}
    </Flex>
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
    {matches.map(({ name, description, argumentHint }) =>
      <Button type="text" key={name} title={description} onMouseDown={event => event.preventDefault()}
        onClick={() => select(`/${name} `)}>
        <strong>/{name}</strong>
        <Typography.Text ellipsis type="secondary">{[argumentHint, description].filter(Boolean).join(' · ')}</Typography.Text>
      </Button>)}
    <Modal title={text.create} open={open} confirmLoading={saving} closable={!saving} keyboard={!saving}
      okText={existing ? text.saveReload : i18n.prompts.save} cancelText={i18n.chat.cancel}
      onOk={() => form.submit()} onCancel={() => { if (!saving) setOpen(false); }}>
      <Form form={form} layout="vertical" onFinish={save} disabled={saving} requiredMark={false}>
        <Form.Item name="name" label={text.name} rules={[{ required: true, pattern: /^[^\s/\\]+$/, message: text.invalid }]}>
          <Input prefix="/" placeholder="review" autoComplete="off" autoCapitalize="off" />
        </Form.Item>
        <Form.Item name="markdown" label={text.body} extra={text.hint} rules={[{ required: true, whitespace: true, message: text.invalid }]}>
          <Input.TextArea rows={6} placeholder={text.example} />
        </Form.Item>
      </Form>
    </Modal>
  </Flex>;
}
