import { useState } from 'react';
import { Button, Form, Input } from 'antd';
import type { Authenticate } from '../index.ts';
import { i18n } from '../i18n/index.ts';
import { mount } from './mount.tsx';

const text = i18n.access;
type Credentials = { password: string; code?: string; confirm?: string };

function Access({ setup, authenticate }: { setup: boolean; authenticate: Authenticate }) {
  const [form] = Form.useForm<Credentials>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit({ password, code }: Credentials) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const state = await authenticate(setup, { password, code: code?.trim() }, () => form.resetFields());
      if (state.authenticated) return location.replace('./');
      setError(text.cookies);
    } catch (cause) {
      const fail = (name: keyof Credentials, message: string) => {
        form.setFields([{ name, errors: [message] }]);
        form.getFieldInstance(name)?.focus();
      };
      switch (cause instanceof Error ? cause.message : '') {
        case 'INVALID_CODE': return fail('code', text.invalidCode);
        case 'WEAK_PASSWORD': return fail('password', text.weakPassword);
        case 'INVALID_PASSWORD': return fail('password', text.invalidPassword);
        case 'STATE_CHANGED': return location.reload();
        case 'RATE_LIMIT': return setError(text.limited);
        default: setError(text.failed);
      }
    } finally { setPending(false); }
  }
  return <section className="sense-access"><div className="sense-access-panel">
    <h1 className="t-title">{i18n.app.name}</h1>
    <Form form={form} name="access" className="sense-access-form" layout="vertical" size="large"
      requiredMark={false} onFinish={submit} onValuesChange={() => setError('')} method="post">
      {setup && <Form.Item name="code" label={text.code} rules={[{ required: true, whitespace: true, message: text.missingCode }]}>
        <Input.Password name="code" readOnly={pending} autoComplete="one-time-code" />
      </Form.Item>}
      <Form.Item name="password" label={setup && text.setPassword} rules={[{ required: true, message: text.missingPassword }]}>
        <Input.Password name="password" aria-label={text.password} readOnly={pending} autoComplete={setup ? 'new-password' : 'current-password'}
          placeholder={setup ? text.requirements : text.password} />
      </Form.Item>
      {setup && <Form.Item name="confirm" label={text.confirm} dependencies={['password']} rules={[
        { required: true, message: text.missingConfirm },
        { validator: (_, value) => !value || value === form.getFieldValue('password') ? Promise.resolve() : Promise.reject(text.mismatch) },
      ]}><Input.Password name="confirm" readOnly={pending} autoComplete="new-password" /></Form.Item>}
      {error && <div role="alert" className="ui-field-error">{error}</div>}
      <Button htmlType="submit" type="primary" block loading={pending}>{setup ? text.initialize : text.login}</Button>
    </Form>
  </div></section>;
}

export function showAccess(app: HTMLElement, setup: boolean, authenticate: Authenticate) {
  const host = document.createElement('div');
  app.replaceChildren(host);
  mount(host).render(<Access setup={setup} authenticate={authenticate} />);
}
