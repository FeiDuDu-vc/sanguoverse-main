# Claude Code Game Studios -- Game Studio Agent Architecture

Indie game development managed through 49 coordinated Claude Code subagents.
Each agent owns a specific domain, enforcing separation of concerns and quality.

## Technology Stack

- **Engine**: Unity 6.3 LTS (6000.3.31f1) — `unity/HongtuExpedition` for the 2.5D 宏图远征 implementation. The existing HTML5 game under `game/` remains the live web implementation.
- **Language**: C# (Unity)；现有网页运行时为原生 JavaScript
- **Version Control**: Git unavailable in this workspace at integration time — continue with non-destructive edits and user-approved checkpoints
- **Build System**: Unity project at `unity/HongtuExpedition` (Assets / Packages / ProjectSettings); editor compilation not yet verified
- **Asset Pipeline**: `tools/hongtu-art/generate_hongtu_art.py` produces original 16-bit PNGs in `game/public/assets/hongtu/`, mirrored into the Unity project; numeric data comes from `五阵营兵种表.xlsx` via hongtu-data.js

> **Note**: Engine-specialist agents exist for Godot, Unity, and Unreal with
> dedicated sub-specialists. Use the set matching your engine.

## Project Structure

@.claude/docs/directory-structure.md

## Engine Version Reference

<!-- ENGINE-REFERENCE-IMPORT: the line under this comment is engine-specific,
     and there is none until an engine is set. /setup-engine, the grow's record
     step and /project-settings (engine.name) write
     @docs/engine-reference/unity/VERSION.md here for the chosen engine. Skills
     that need the pinned version read that file on demand either way. -->


## Technical Preferences

`project.yaml` at the repo root is the primary config store — engine, specialists,
naming, platform, performance, modes. Skills resolve it via `resolve_config`
(see `.claude/docs/config-resolution.md`).

`.claude/docs/technical-preferences.md` is the **legacy fallback**, read on demand
when a key is absent from `project.yaml`. It is not imported here: before
`/setup-engine` runs it is almost entirely `[TO BE CONFIGURED]` placeholders, and
after it runs `project.yaml` holds the real values.

## Coordination Rules

@.claude/docs/coordination-rules.md

## Collaboration Protocol

**User-driven collaboration, not autonomous execution.**
Every task follows: **Question -> Options -> Decision -> Draft -> Approval**

- Agents MUST ask "May I write this to [filepath]?" before using Write/Edit tools
  (exempt: `active.md` appends, agent memory, a subagent's new file at the path
  its orchestrating skill named; see `.claude/rules/agent-memory.md`)
- Agents MUST show drafts or summaries before requesting approval
- Multi-file changes require explicit approval for the full changeset
- No commits without user instruction
- A skipped or dismissed question is not an answer: act on nothing, re-ask in
  plain text and wait
- Started outside this file's folder? Warn first: hooks, deny rules and the
  ask-first mode load only when Claude Code starts here

See `docs/COLLABORATIVE-DESIGN-PRINCIPLE.md` for full protocol and examples.

> **First session?** Say "make me a game" (`/prototype`), or run `/start` to begin
> the guided onboarding flow.

## Coding Standards

@.claude/docs/coding-standards.md

## Context Management

Read `.claude/docs/context-management.md` on demand — it is a reference, not
session context. Two of its conventions are load-bearing and cited by name
elsewhere in the repo, so they are restated here rather than lost:

- **`production/session-state/active.md` is the session checkpoint.** The file is
  the memory, not the conversation. Read it first after any compaction, crash, or
  `/clear`.
- **Helpers in `.claude/scripts/` emit observations, never verdicts.** A script
  that scores or judges will eventually contradict a mode or override it cannot
  see. (Cited by `artifact-check.sh` and `adr-dep-graph.sh`.)

## Repository-Specific Integration (Sanguoverse)

This is an existing game repository, not a blank CCGS template. The live browser game is under `game/`; the CCGS/Unity work targets the `宏图远征` mode.

- Start in the repo root when using Claude Code so `.claude/settings.json`, hooks and rules load.
- Read `docs/CCGS-INTEGRATION.md` for the pinned CCGS snapshot (v1.3.0 framework, MIT), the adapted engine config and the verification boundary.
- Unity code root: `unity/HongtuExpedition/Assets`; its C# scripts, tests, generated art bridge and scenes live under that folder. Do not write Unity source outside `Assets/`.
- Engine version reference: `.claude/docs/engine-reference/unity/VERSION.md` (pinned Unity 6.3 LTS; editor install/verification may be unavailable — say so rather than claiming a compile).
- The web runtime is still the source of truth for gameplay and visuals until Unity parity is verified. Keep both surfaces fed from the same workbook-derived data and art manifest.