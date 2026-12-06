# Claude Code sessions

The full Claude Code sessions used to build Chakravyuha. They include every prompt, decision, tool call and reply.

- `*.md`: a readable transcript (prompts, Claude's replies, tools used).
- `*.jsonl`: the raw session log, including subagent sessions (`__subagents__`).

E-mail addresses and account/organization IDs are redacted.

Re-export (from the project folder): `REDACT_TERMS="extra,private,words" node tools/export-sessions.mjs`
