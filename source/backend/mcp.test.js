import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { signedIn } from '../../tests/access.js';
import { setupModel } from '../../tests/model.js';
import { trackServer } from '../../tests/project.js';

function respond({ id, method }) {
  const result = method === 'initialize' ? {
    protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'sample', version: '1' },
  } : { tools: [{ name: 'echo', description: 'Echo', inputSchema: { type: 'object', properties: {} } }] };
  return { jsonrpc: '2.0', id, result };
}

test('MCP: Pi stdio, HTTP OAuth, tool exposure and live session management', { timeout: 90000 }, async t => {
  const { root, cwd, requests } = await setupModel(t);
  const script = join(root, 'stdio.mjs');
  await writeFile(script, `import { createInterface } from 'node:readline';
    ${respond.toString()}
    for await (const line of createInterface({input:process.stdin})) {
      const msg=JSON.parse(line); if (msg.id != null) console.log(JSON.stringify(respond(msg)));
    }`);
  const http = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const json = data => { res.writeHead(200, {'Content-Type':'application/json'}); res.end(JSON.stringify(data)); };
    if (req.url.startsWith('/.well-known/oauth-protected-resource')) return json({ resource: `${base}/mcp`, authorization_servers: [base] });
    if (req.url.startsWith('/.well-known/oauth-authorization-server')) return json({issuer: base, authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`, response_types_supported:['code'], code_challenge_methods_supported:['S256']});
    if (req.url === '/token') return json({access_token:'local-test-only', token_type:'Bearer', expires_in:3600});
    if (req.headers.authorization !== 'Bearer local-test-only') {
      res.writeHead(401, {'WWW-Authenticate':`Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`});
      return res.end();
    }
    if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
    const msg = JSON.parse(raw);
    if (msg.id == null) { res.writeHead(202); return res.end(); }
    json(respond(msg));
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${http.address().port}`;
  trackServer(t, http);
  const request = await signedIn(t, {dataDir: root, defaultWorkspace: cwd});
  const change = (action, name, value) => request('/api/mcp', {action, name, value});
  const local = { command: process.execPath, args: [script], env: {TEST: 'private-stdio'}, exposure: 'direct' };
  assert.equal((await change('add', 'bad', {type:'sse', url:base})).status, 400);
  assert.equal((await change('add', 'sample', local)).status, 200);
  assert.equal((await change('add', 'web', {url:`${base}/mcp`, oauth:{clientId:'test'}})).status, 200);
  assert.equal((await change('add', 'sample', local)).status, 400);
  assert.doesNotMatch(await (await request('/api/mcp')).text(), /private-stdio/);
  const send = await request('/api/send', {id:null, text:'start', model:{provider:'fixture', id:'local'}});
  const events = (await send.text()).trim().split('\n').map(JSON.parse);
  assert.equal(events.at(-1).status, 'done');
  const id = events[0].id;
  assert.ok(requests.at(-1).tools.some(tool => tool.function.name === 'mcp__sample__echo'));
  const list = async () => (await request(`/api/mcp?id=${id}`)).json();
  const reload = async () => (await request(`/api/mcp/reload?id=${id}`, {})).json();
  const command = (action, name) => request('/api/mcp/command', {id, action, name});
  const status = await list();
  assert.equal(status.connections.find(s => s.name === 'sample').tools[0].name, 'mcp__sample__echo');
  assert.equal(status.connections.find(s => s.name === 'web').oauth, true);
  assert.match(await (await command('reconnect', 'sample')).text(), /"end"/);
  const auth = await command('login', 'web');
  let url, buffer = '', done = false;
  for await (const chunk of auth.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.url) url = new URL(event.url);
      if (event.type === 'prompt') {
        assert.equal(url.origin, base);
        const redirect = new URL(url.searchParams.get('redirect_uri'));
        redirect.searchParams.set('code', 'fixture');
        redirect.searchParams.set('state', url.searchParams.get('state'));
        assert.equal((await request('/api/provider-answer', {id:event.id, value:redirect.href})).status, 200);
      }
      if (event.type === 'end') done = true;
      if (event.type === 'error') assert.fail(event.code);
    }
  }
  assert.ok(done && url);
  assert.match((await list()).connections.find(s => s.name === 'web').state, /connected/);
  assert.match(await (await command('logout', 'web')).text(), /"end"/);
  assert.equal((await change('enabled', 'sample', false)).status, 200);
  assert.equal((await change('remove', 'web')).status, 200);
  assert.deepEqual((await reload()).connections, []);
  assert.equal((await change('exposure', 'sample', 'deferred')).status, 200);
  assert.equal((await change('enabled', 'sample', true)).status, 200);
  assert.equal((await reload()).connections[0].tools[0].exposure, 'deferred');
  assert.equal((await change('exposure', 'sample', 'hidden')).status, 200);
  assert.equal((await reload()).connections[0].tools[0].exposure, 'hidden');
  assert.equal((await change('exposure', 'sample', 'codemode')).status, 200);
  assert.equal((await reload()).servers[0].exposure, 'codemode');
  const saved = JSON.parse(await readFile(join(root, 'agent', 'mcp.json'), 'utf8'));
  assert.deepEqual(saved.mcpServers.sample.env, local.env);
  assert.equal((await change('remove', 'sample')).status, 200);
  assert.deepEqual((await reload()).servers, []);
});
