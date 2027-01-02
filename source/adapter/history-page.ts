import type { SessionEntry } from '@earendil-works/pi-coding-agent';
import type { ChatMessage, HistoryQuery, HistoryPage } from './index.ts';

// A coding turn may contain hundreds of steps. Bound the ordinary history
// window by both visible blocks and text, without splitting a turn or
// projecting any off-page messages. Explicit limits (including search) and
// contiguous catch-up requests have their own range contracts.
const blockBudget = 64, textBudget = 96 * 1024;
function fitPage(branch: SessionEntry[], starts: { index: number }[], start: number, end: number, pivot: number) {
  let blocks = 0, chars = 0;
  function fits(turn: number) {
    const stop = starts[turn + 1]?.index ?? branch.length;
    for (let i = starts[turn].index; i < stop; i++) {
      const entry = branch[i];
      if (entry.type !== 'message') continue;
      const { role } = entry.message;
      if (role !== 'user' && role !== 'assistant' && role !== 'toolResult') continue;
      const { content } = entry.message;
      if (typeof content === 'string') { blocks++; chars += content.length; }
      else if (Array.isArray(content)) {
        if (role !== 'toolResult') blocks += content.length;
        for (const part of content) {
          if (part.type === 'text') chars += part.text.length;
          if (part.type === 'thinking') chars += part.thinking.length;
        }
      }
      if (blocks > blockBudget || chars > textBudget) return false;
    }
    return true;
  }
  let left = pivot, right = pivot + 1;
  // Always serve the target itself, even if it alone exceeds the budget.
  if (!fits(pivot)) return [left, right] as const;
  while (left > start || right < end) {
    const older = right === end || (left > start && pivot - left < right - pivot);
    if (!fits(older ? left - 1 : right)) break;
    if (older) left--; else right++;
  }
  return [left, right] as const;
}

export function historyPage(branch: SessionEntry[], query: HistoryQuery,
  convert: (entries: SessionEntry[]) => ChatMessage[]): HistoryPage | null {
  const { limit = 20, before, after, around, since } = query;
  const starts: { id: string; index: number; truncated?: boolean }[] = [];
  for (let index = 0; index < branch.length; index++) {
    const entry = branch[index];
    if (entry.type !== 'message') continue;
    const { role } = entry.message;
    if (role === 'user' || (!starts.length && role === 'assistant' && entry.message.content.some(part =>
      part.type === 'toolCall' || (part.type === 'text' && part.text) ||
      (part.type === 'thinking' && !part.redacted && part.thinking)))) {
      starts.push({ id: entry.id, index });
    }
    // A turn can span multiple model calls. Only the last assistant result counts.
    const turn = starts.at(-1);
    if (turn && role === 'assistant') turn.truncated = entry.message.stopReason === 'length';
  }
  const cursor = before || after || around || since;
  const at = cursor ? starts.findIndex(turn => turn.id === cursor) : -1;
  if ((before || after) && at < 0) return null;
  let end = before ? at : starts.length;
  let start = Math.max(0, end - limit);
  if (after) start = at + 1;
  // Include the last cached turn: its tool results or reply may have changed.
  if (since && at >= 0) start = Math.max(start, at);
  if (around && at >= 0) start = Math.min(start, Math.max(0, at - Math.floor(limit / 2)));
  end = Math.min(end, start + limit);
  if (query.limit === undefined && end - start > 1 && !(since && at >= start)) {
    const pivot = after ? start : around && at >= 0 ? at : end - 1;
    [start, end] = fitPage(branch, starts, start, end, pivot);
  }
  const page = starts.slice(start, end);
  const ids = page.map(turn => turn.id);
  const truncated = page.filter(turn => turn.truncated).map(turn => turn.id);
  let first = starts[start]?.index ?? branch.length;
  if (branch[first - 1]?.type === 'custom') first--;
  let last = starts[end]?.index ?? branch.length;
  if (end < starts.length && branch[last - 1]?.type === 'custom') last--;
  return {
    messages: ids.length ? convert(branch.slice(first, last)) : [],
    ...(truncated.length && { truncated }),
    paging: {
      ids,
      before: start > 0 ? ids[0] ?? null : null,
      after: end < starts.length ? ids.at(-1) ?? null : null,
    },
  };
}
