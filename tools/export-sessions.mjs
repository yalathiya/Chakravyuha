/**
 * Export this project's Claude Code sessions into claude-sessions/ for the (public) repo:
 *  - copies every session transcript (.jsonl, including subagents), redacting e-mail addresses
 *    (any form, except noreply@anthropic.com), account/organization IDs, and any extra terms you list;
 *  - writes a readable Markdown transcript next to each one (prompts, Claude's replies, tools used).
 *
 * Usage: node tools/export-sessions.mjs [sourceDir] [outDir]
 *   sourceDir defaults to ~/.claude/projects/<this project's folder name>
 *   Extra private words to redact (never commit them): REDACT_TERMS="word1,word2" node tools/export-sessions.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const projectKey = process.cwd().replace(/[:\\/]/g, '-');
const sourceDir = process.argv[2] ?? path.join(os.homedir(), '.claude', 'projects', projectKey);
const outDir = process.argv[3] ?? 'claude-sessions';
const extraTerms = (process.env.REDACT_TERMS ?? '').split(',').map((t) => t.trim()).filter(Boolean);

const EMAIL = /[A-Za-z0-9._%+\\-]+@[A-Za-z0-9\\-]+(?:\\*\.[A-Za-z0-9\\-]+)*\\*\.[A-Za-z]{2,}/g;
function redact(text) {
  let s = text.replace(EMAIL, (m) => (m === 'noreply@anthropic.com' ? m : '[email redacted]'));
  for (const t of extraTerms) s = s.split(t).join('[redacted]');
  return s;
}

function stripReminders(text) {
  return text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
}

function toMarkdown(entries, title) {
  const out = [`# ${title}`, '', '_Readable transcript exported from a Claude Code session (prompts, replies, tools used)._', ''];
  for (const e of entries) {
    const time = e.timestamp ? e.timestamp.replace('T', ' ').slice(0, 19) : '';
    if (e.type === 'user' && e.message) {
      const c = e.message.content;
      const texts = typeof c === 'string' ? [c] : (c ?? []).filter((p) => p.type === 'text').map((p) => p.text);
      const text = stripReminders(texts.join('\n'));
      if (text) out.push(`## 🧑 User · ${time}`, '', text, '');
    } else if (e.type === 'assistant' && e.message) {
      for (const p of e.message.content ?? []) {
        if (p.type === 'text' && p.text.trim()) out.push(`**🤖 Claude:**`, '', p.text.trim(), '');
        if (p.type === 'tool_use') {
          const desc = p.input?.description ?? p.input?.file_path ?? p.input?.pattern ?? p.input?.title ?? '';
          out.push(`> 🔧 \`${p.name}\`${desc ? ` · ${String(desc).replace(/\n/g, ' ')}` : ''}`, '');
        }
      }
    }
  }
  return out.join('\n');
}

function findJsonl(dir) {
  const found = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === 'memory') continue;
    if (fs.statSync(full).isDirectory()) found.push(...findJsonl(full));
    else if (name.endsWith('.jsonl')) found.push(full);
  }
  return found;
}

/** Any account/org/user identifier, wherever it is nested, is collected and blanked everywhere. */
const ID_KEY = /^(accountUuid|organizationUuid|userID|userId|emailAddress|email)$/;
function collectIds(o, out) {
  if (Array.isArray(o)) o.forEach((x) => collectIds(x, out));
  else if (o && typeof o === 'object')
    for (const [k, v] of Object.entries(o)) {
      if (ID_KEY.test(k) && typeof v === 'string' && v.length >= 6) out.add(v);
      else collectIds(v, out);
    }
}

fs.mkdirSync(outDir, { recursive: true });
const files = findJsonl(sourceDir);
const ids = new Set();
for (const file of files)
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) if (line.trim()) collectIds(JSON.parse(line), ids);
for (const id of ids) {
  extraTerms.push(id);
  const prefix = id.split('-')[0];
  if (prefix.length >= 8 && prefix !== id) extraTerms.push(prefix);
}
for (const file of files) {
  const rel = path.relative(sourceDir, file).replace(/[\\/]/g, '__').replace(/\.jsonl$/, '');
  const entries = [];
  const lines = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const o = JSON.parse(redact(line));
    entries.push(o);
    lines.push(JSON.stringify(o));
  }
  fs.writeFileSync(path.join(outDir, `${rel}.jsonl`), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(outDir, `${rel}.md`), toMarkdown(entries, `Claude Code session ${rel}`));
  console.log(`exported ${rel}: ${lines.length} entries`);
}
