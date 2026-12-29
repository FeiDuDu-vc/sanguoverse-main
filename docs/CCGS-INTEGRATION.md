# Claude Code Game Studios · integration notes

This repository now vendors the **Donchitos/Claude-Code-Game-Studios** studio kit and is configured for the Unity route.

## Upstream snapshot

- Repository: [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios)
- Fetched: 2026-12-22 from `main` (archive of the repository root)
- Framework version in its `project.yaml`: **1.3.0**
- License: MIT — the original is kept at [`Claude-Code-Game-Studios.LICENSE`](Claude-Code-Game-Studios.LICENSE)
- Archive SHA-256: `FA808B8ECFBF19F256E49A93222F4A37024A35D33670E2CD0DCFA00C77D4D20F`
- Original README / CHANGELOG copies: [`Claude-Code-Game-Studios.README.md`](Claude-Code-Game-Studios.README.md), [`Claude-Code-Game-Studios.CHANGELOG.md`](Claude-Code-Game-Studios.CHANGELOG.md)

## What was installed

- `.claude/agents/` — all **49** agents, including the five Unity specialists:
  - `unity-specialist.md`
  - `unity-shader-specialist.md`
  - `unity-ui-specialist.md`
  - `unity-dots-specialist.md`
  - `unity-addressables-specialist.md`
- `.claude/skills/` — the full CCGS workflow skill set (78 directories in this snapshot).
- `.claude/hooks/`, `.claude/scripts/`, `.claude/rules/`, `.claude/docs/`, `.claude/engines/`, `.claude/genres/` and `.claude/settings.json` — the framework's hooks, standards, workflow catalogs and engine table.
- `docs/engine-reference/unity/` — CCGS's Unity reference documents (version pin, current best practices, deprecated APIs, breaking changes, module notes/plugins).
- [`CLAUDE.md`](../CLAUDE.md) — the upstream top-level instructions, adapted to this existing repository rather than left as a blank template.
- [`project.yaml`](../project.yaml) — CCGS primary config, set to Unity:
  - `engine.name: Unity`
  - `engine.version: 6000.3.31f1` (Unity 6.3 LTS; the upstream reference line named 6000.3.26f1, the Unity CLI's current 6.3 LTS build was 6000.3.31f1)
  - `engine.language: C#`
  - `engine.rendering: URP`, `engine.physics: PhysX`
  - `engine.code_root: unity/HongtuExpedition/Assets`
  - `engine.test_root: unity/HongtuExpedition/Assets/Tests`
  - Unity specialists: code `unity-specialist`, shader `unity-shader-specialist`, ui `unity-ui-specialist`, additional `unity-dots-specialist` and `unity-addressables-specialist`

The template's own `src/`/prototype examples were **not** copied over this existing game. The existing browser game remains authoritative at `game/`. The CCGS framework is loaded when Claude Code is started at this repository root.

## Using it

Open Claude Code at the repository root (the folder containing `CLAUDE.md` and `project.yaml`), then for example:

- `/project-stage-detect` — analyze this existing hybrid repository
- `/next-step` — ask for the next action
- `/code-review`, `/architecture-review`, `/asset-audit`, `/playtest`, ... — the normal CCGS workflows

No Claude Code binary was present in this environment; the plugin/framework files and configuration are integrated, but a Claude Code session itself was not executed.

## Engine setup and verification boundary

- **Unity Hub 4.0.4** and **Unity CLI 1.4.0** were installed via winget during this integration.
- The Unity CLI exposes `install`, `projects create`, `test`, `run` and Editor automation commands.
- `unity install 6000.3.31f1 --yes --accept-eula --no-child-modules --no-wait` was started to fetch Unity 6.3 LTS. The network download was slow; after extended time it reached **32%** and was stopped cleanly (no Unity installer processes left). Unity Hub + Unity CLI remain installed; `unity install 6000.3.31f1 --yes --accept-eula --no-child-modules --resume` can continue later. **No Unity Editor compile / Play-mode run happened.**
- The Unity project scaffold is at [`unity/HongtuExpedition`](../unity/HongtuExpedition/README.md). It contains:
  - `Assets/Scripts/Hongtu/HongtuDataModels.cs` — serializable dataset model
  - `Assets/Scripts/Hongtu/HongtuDataStore.cs` — Resources JSON loader + parity validator
  - `Assets/Scripts/Hongtu/HongtuArt.cs` — generated sprite resolver
  - `Assets/Scripts/Hongtu/HongtuExpeditionView.cs` — runtime bootstraps the 1.44 **18×12 square-tile, hero-centred overworld** (road masks + initial 4.7-tile fog preview) from the JSON; keys 1–3 switch chapters
  - `Assets/Editor/HongtuArtPostprocessor.cs` — automatic Point-filter, uncompressed Sprite import at 64 PPU + reimport menu
  - `Assets/Editor/HongtuSceneTools.cs` — `Hongtu > Create 2.5D Showcase Scene` and data-validation menu
  - `Assets/Resources/Hongtu/` — exact copy of the generated art + workbook JSON
  - `Assets/StreamingAssets/Hongtu/` — non-sprite data copies for outside readers
- **Not yet verified in Unity**: the Editor download reached 32% and was stopped, so Unity compile/Play-mode UI has not been smoke-tested. The 1.44 C# bridge files passed a second Roslyn compile against minimal UnityEngine API stubs (0 errors) — that is a syntax/type sanity check, not an Editor build. The bridge uses standard UnityEngine APIs and can be imported when an Editor is available. The live web mode (`game/`) remains the fully interactive rule engine.

## Runtime split

| Surface | Status |
| --- | --- |
| `game/public/js/hongtu.js` + `hongtu.css` + `assets/hongtu/` | Live, fully playable, validated in browser |
| `unity/HongtuExpedition` | Unity 6.3 LTS project bridge: feeds the same workbook data and generated sprites into a hero-centred rectangular overworld board (hex is battle-only in web); compile/Play check still requires the Editor |

This is deliberate: the integration adds a real Unity-facing project and specialist workflow without pretending the engine compile has been run.
