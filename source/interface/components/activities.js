import { icon, esc } from './common.js';
const states = { running: '执行中', done: '已完成', failed: '失败', stopped: '已中断' };
const modeOf = (part, prefs) => (part.type === 'thinking' ? prefs.thinking : prefs.tools);
const builtinTitles = {
  read: '读取文件',
  write: '写入文件',
  edit: '编辑文件',
  bash: '执行命令',
  powershell: '执行 PowerShell 命令',
  grep: '搜索内容',
  find: '查找文件',
  ls: '列出目录',
};
function toolTitle({ source, name, label }) {
  const id = name?.trim();
  if (id === 'browser' || id === 'schedule') return label?.trim() || (id === 'browser' ? '浏览器' : '定时任务');
  if ((!source || source === 'builtin') && Object.hasOwn(builtinTitles, id)) return builtinTitles[id];
  return label?.trim() || id || '工具调用';
}
function codeBlock(text) {
  return `<pre class="block">${esc(text)}</pre>`;
}
function fileList(lines) {
  return `<ul class="files">${lines.map((item) => `<li>${icon(item.endsWith('/') ? 'folder' : 'file')}<span>${esc(item)}</span></li>`).join('')}</ul>`;
}
function editDiff(edits = []) {
  return edits
    .map(
      ({ oldText, newText }) => `<div class="diff">
    <div class="change before" aria-label="修改前"><span>${esc(oldText)}</span></div>
    <div class="change after" aria-label="修改后"><span>${esc(newText)}</span></div>
  </div>`
    )
    .join('');
}
const grepHit = /^(.+?):(\d+):\s?(.*)$/;
function matchedSnippet(line) {
  const match = line.match(grepHit);
  if (!match) return codeBlock(line);
  const [, file, number, text] = match;
  return `<div class="snippet"><div class="location">${esc(file)} · 第 ${number} 行</div>${codeBlock(text)}</div>`;
}
const emptyListings = {
  ls: ['(empty directory)', '目录为空'],
  find: ['No files found matching pattern', '未找到匹配文件'],
  grep: ['No matches found', '未找到匹配内容'],
};
function listingView(name, args, path, output, details, status) {
  const brief = name === 'ls' ? path : args.pattern;
  const [marker, empty] = emptyListings[name];
  const text = output.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  // Pi returns a standalone message for an empty result, and appends limit notices after a blank line.
  const notice = text.match(/(?:^|\n\n)(\[[^\n]*(?:limit reached|Some lines truncated)[^\n]*\])$/);
  const partial = notice || details?.truncation?.truncated || details?.linesTruncated ||
    details?.matchLimitReached || details?.resultLimitReached || details?.entryLimitReached;
  const complete = status === 'done' && !partial;
  if (complete && (!text || text === marker)) return { brief, body: empty };
  const lines = (notice ? text.slice(0, notice.index) : text).split('\n').filter(Boolean);
  const note = notice ? codeBlock(notice[1]) : '';
  if (!lines.length) return { brief, body: note };
  if (name === 'ls') return { brief, body: fileList(lines) + note };
  // grep context rows and unrecognized output are useful to read, but aren't reliable match counts.
  const count = complete && (name === 'find' || lines.every((line) => grepHit.test(line)));
  const scope = [path, args.glob, count && `${lines.length} 处匹配`].filter(Boolean).map(esc).join(' · ');
  const matches = name === 'find' ? fileList(lines) : lines.map(matchedSnippet).join('');
  return { brief, body: (scope ? `<div class="scope">${scope}</div>` : '') + matches + note };
}
function toolView({ source, name, args, result, status }) {
  args ??= {};
  // Show only the human-readable tool content, not the transport envelope or metadata.
  const content = result?.content ?? result;
  const output = Array.isArray(content)
    ? content
        .map((item) => (typeof item === 'string' ? item : item?.text))
        .filter(Boolean)
        .join('\n')
    : typeof content === 'string'
      ? content
      : (content?.text ?? content?.message ?? '');
  const path = args.path === '.' ? '项目根目录' : (args.path ?? '');
  if (name === 'browser' || name === 'schedule') {
    const brief = args.target || args.url || args.name;
    if (status === 'failed') return { brief, body: codeBlock(output) };
    if (Array.isArray(result) && result.every((item) => typeof item?.text === 'string'))
      return {
        brief,
        body: result
          .map(
            (item) =>
              `<div class="detail">${esc(item.text)}${item.note ? `<small>${esc(item.note)}</small>` : ''}</div>`
          )
          .join(''),
      };
    if (name === 'browser' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(output))
      return { brief, body: `<img class="web-shot" alt="网页截图" src="${esc(output)}">` };
    if (name === 'schedule' && args.edits?.length) return { brief, body: editDiff(args.edits) };
    return { brief, body: codeBlock(output) };
  }
  if (source && source !== 'builtin') {
    const route = [args.from, args.to].filter(Boolean).join(' → ');
    return { brief: route, body: esc(output) };
  }
  if (name === 'bash' || name === 'powershell') {
    return { brief: args.command, body: output ? codeBlock(output) : '' };
  }
  if (status === 'failed') return { brief: path, body: codeBlock(output) };
  switch (name) {
    case 'read': {
      const range = args.offset && args.limit ? ` · 第 ${args.offset}–${args.offset + args.limit - 1} 行` : '';
      return { brief: path + range, body: output ? codeBlock(output) : '' };
    }
    case 'write':
      return { brief: path, body: codeBlock(args.content ?? '') };
    case 'edit':
      return { brief: path, body: editDiff(args.edits) };
    case 'ls':
    case 'find':
    case 'grep':
      return listingView(name, args, path, output, result?.details, status);
    default:
      return { brief: path, body: esc(output) };
  }
}
const stepIcons = {
  thinking: 'light',
  read: 'file',
  write: 'edit',
  edit: 'edit',
  bash: 'terminal',
  powershell: 'terminal',
  grep: 'search',
  find: 'search',
  ls: 'folder',
  browser: 'globe',
  schedule: 'clock',
};

const statusRing = '<circle cx="12" cy="12" r="9.5"/>';
const statusMarks = {
  done: statusRing + '<path d="m7.5 12 3 3 6-6"/>',
  failed: statusRing + '<path d="m8.5 8.5 7 7m0-7-7 7"/>',
  running: '<circle cx="12" cy="12" r="9.5" opacity=".2"/><path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5"/>',
  stopped: statusRing + '<rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="currentColor" stroke="none"/>',
};
function activityRow(part, prefs) {
  const thinking = part.type === 'thinking';
  const symbol = thinking ? 'light' : Object.hasOwn(stepIcons, part.name) ? stepIcons[part.name] : 'tool';
  const hasStatus = !thinking && Object.hasOwn(statusMarks, part.status);
  const state = thinking
    ? part.seconds == null
      ? ''
      : `${part.seconds} 秒`
    : hasStatus
      ? states[part.status]
      : '';
  const meta = hasStatus
    ? `<span class="status-mark" aria-hidden="true" title="${esc(state)}"><svg viewBox="0 0 24 24">${statusMarks[part.status]}</svg></span>`
    : esc(state);
  const view = thinking ? { body: `<p class="thought">${esc(part.text)}</p>` } : toolView(part);
  const title = thinking ? '思考过程' : toolTitle(part);
  const brief = view.brief;
  const open = modeOf(part, prefs) === 'expanded' && !part.collapsed;
  return `<div class="activity-row ${hasStatus ? part.status : ''}">
    <button class="activity-head" data-tool="${esc(part.name ?? part.type)}" aria-expanded="${open}" aria-label="${esc([title, brief, state].filter(Boolean).join('，'))}">
      <span class="symbol">${icon(symbol)}</span><span class="name">${esc(title)}</span>
      ${brief ? `<span class="hint clip">${esc(brief)}</span>` : ''}
      <span class="meta">${meta}</span><span class="disclosure">${icon('right')}</span>
    </button>
    <div class="step"${open ? '' : ' hidden'}>${view.body}</div>
  </div>`;
}
export function activityPanel(parts, prefs) {
  const panels = parts.filter((part) => modeOf(part, prefs) !== 'hidden').map((part) => activityRow(part, prefs));
  return panels.length ? `<div class="activity">${panels.join('')}</div>` : '';
}
export function toggleActivity(e) {
  const head = e.target.closest('.activity-head');
  if (!head) return;
  const content = head.nextElementSibling;
  content.hidden = !content.hidden;
  head.setAttribute('aria-expanded', String(!content.hidden));
}
