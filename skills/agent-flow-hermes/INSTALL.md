# Installing agent-flow-hermes

## Prerequisites

- Hermes Agent installed and configured
- This repository cloned to your local machine

## Installation

All commands run from the repo root.

```bash
if test -d ~/.hermes/skills/agent-flow-hermes; then echo "WARNING: ~/.hermes/skills/agent-flow-hermes already exists — remove with: rm -rf ~/.hermes/skills/agent-flow-hermes"; fi
mkdir -p ~/.hermes/skills/agent-flow-hermes
for dir in references scripts registries docs; do cp -r ./$dir ~/.hermes/skills/agent-flow-hermes/$dir; done
cp -r ./skills/agent-flow-hermes/* ~/.hermes/skills/agent-flow-hermes/
```

## Post-install: Enable kanban toolset

The `kanban_create`, `kanban_show`, `kanban_complete`, and other kanban tools
are gated behind the `kanban` toolset. Without it, the orchestrator cannot call
them as tool functions and must fall back to the CLI (`hermes kanban create`)
or `delegate_task`.

Enable the toolset in your Hermes config:

**⚠ ONLY for a fresh config with exactly these two tools. If other toolsets are already present, manually edit `~/.hermes/config.yaml` and append `kanban` to the existing `toolsets` list — do NOT replace it.**

Example (two-tools-only config):
```bash
hermes config set toolsets '["hermes-cli", "kanban"]'
```

Then restart the gateway for the change to take effect:

```bash
hermes gateway restart
```

Verify kanban tools appear in your session:

```bash
hermes chat -q "list your available tools" --quiet
```

## CLI fallback

If the `kanban` toolset cannot be enabled, the orchestrator can still use
`hermes kanban create` / `hermes kanban show` / `hermes kanban complete`
directly from the terminal — these CLI commands connect to the same SQLite
database and do not require any special toolset.

## Verification

```bash
hermes skills list | grep agent-flow
hermes skill view agent-flow-hermes
```

If the skill doesn't appear, restart your Hermes session or run `hermes skills reload`.

## Resulting structure

```
~/.hermes/skills/agent-flow-hermes/
├── SKILL.md              ← Hermes-adapted orchestrator skill
├── INSTALL.md            ← This file
├── agents/               ← Hermes-adapted agent profiles (33 files, incl. lane templates)
│   ├── orchestrator.md
│   ├── architect.md
│   ├── green.md
│   ├── reviewer.md
│   ├── spec.md
│   └── ...
├── docs/                 ← Original docs (from repo root)
│   ├── adr/
│   ├── assets/
│   ├── en/
│   ├── implementation/
│   └── ru/
├── references/           ← Original reference files
├── scripts/              ← Original scripts
└── registries/           ← Original registries
```

## Originals

Original Codex Agent Flow files live at the repo root:
- `agents/` — overwritten by our Hermes-adapted versions
- `docs/` — kept as-is from original
- `references/` — kept as-is from original
- `scripts/` — kept as-is from original
- `registries/` — kept as-is from original

## Uninstall

```bash
rm -rf ~/.hermes/skills/agent-flow-hermes
```
