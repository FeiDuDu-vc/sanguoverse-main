# 宏图远征 · ComfyUI local pixel-art integration

## Connection

- Local ComfyUI **0.49.0** is serving on `http://127.0.0.1:8188` (CPU-only, PyTorch 2.16.0+cpu).
  `/system_stats` was verified live during this pass.
- It is launched with `--listen 127.0.0.1 --port 8188 --cpu --disable-auto-launch` and with its output directory
  pointed at [`tools/comfyui-pixel-art/outputs/`](../tools/comfyui-pixel-art/outputs). Do not expose 8188 publicly.
- Integration is **offline asset generation**, not a browser call: the game loads frozen PNGs from
  `game/public/assets/hongtu/`. This keeps the runtime zero-dependency and doesn't expose a local generation
  service to visitors.

## Existing runner (reused here)

[`tools/comfyui-pixel-art/scripts/run_comfy.py`](../tools/comfyui-pixel-art/scripts/run_comfy.py) submits API prompt graphs
via `POST /prompt`, polls `/history/<prompt_id>`, downloads `/view` images and writes:
- `workflows/local/<id>.api.json` + `.ui.json` — both the API prompt and the visual ComfyUI graph
- `records/<id>.json` — prompt_id, timing, output paths, job/config provenance
- `outputs/pixel-art-tests/<id>/...-raw...png` and `...-crisp...png` (nearest-neighbour pixel pass)

The builder is [`workflow_builder.py`](../tools/comfyui-pixel-art/scripts/workflow_builder.py) (core ComfyUI nodes only:
CheckpointLoaderSimple → CLIPTextEncode → KSampler → VAEDecode → ImageScale nearest-exact pixel pass → SaveImage).
Weights and licenses already installed for the wider integration are recorded in `weights.json`:
`Public-Prompts-Pixel-Model.ckpt` (SD1.5 pixel checkpoint), DreamShaper 8, pixel LoRAs etc. The terrain jobs use the
first one, `steps=20`, `cfg=7`, `dpmpp_2m`/`karras`, 512×512, `pixel_size=128`.

## Terrain jobs added in 1.46

[`tools/comfyui-pixel-art/terrain-jobs.json`](../tools/comfyui-pixel-art/terrain-jobs.json):

| id | goal | result | used? |
| --- | --- | --- | --- |
| `terrain-meadow-comfy` | seamless top-down meadow base | 206.7s; a detailed green meadow **island** with tree/chest on a checker background, not a repeating texture | **Yes**: checker removed by border flood-fill + neutral-colour cleanup + keep largest connected body → `game/public/assets/hongtu/sites/oasis.png`; a one-visit special terrain at `(9,8)` each chapter. E.g. `.ht-ow-tile` / tile info: “时砂绿洲” / special terrain → +3 movement once per run. |
| `terrain-grass-seamless` | stricter “full-bleed wraps all edges, no island/frame” prompt | 401.8s; a cute pixel-art house/garden scene, still not a tileable meadow | **No gameplay use**; retained as a calibration sample in `outputs/.../terrain-grass-seamless/`. |

Honest quality note: the local SD1.5 pixel model did not produce a guaranteed seamless ground texture. We did not
paste a framed/checker image as the world background. The live map ground is the deterministic
[`generate_hongtu_overworld_maps.py`](../tools/hongtu-art/generate_hongtu_overworld_maps.py) composite: one 1152×768
image per chapter using user-supplied terrain pixels and the supplied mountain sheet; the ComfyUI-generated meadow
island is the live special terrain sprite. So the connection is real and used, without pretending the model's
output was tileable.

Reproduce the two terrain jobs (ComfyUI must be running):

```powershell
$env:PYTHONUTF8='1'
& 'C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' -u `
  'tools\comfyui-pixel-art\scripts\run_comfy.py' `
  --jobs 'tools\comfyui-pixel-art\terrain-jobs.json' --only terrain-meadow-comfy,terrain-grass-seamless --timeout 1500
```

The raw outputs are kept in `tools/comfyui-pixel-art/outputs/pixel-art-tests/terrain-*/`; the API and UI workflows for
both attempts are in `workflows/local/`. Previous scene/portrait jobs (01–06) were from the earlier pixel-art
experiments and were not changed by this pass.

## Relation to terrain rendering (1.46)

The final world does not use ComfyUI output as a base texture. It uses:
1. `generate_hongtu_overworld.py` tile textures as the color/pattern language (grass/sand/forest/hill/water/rock);
2. roads composed from the 16 path masks;
3. mountains cut from `复古像素风山岩地形瓦片集.png` and overlapped over H / X tiles to form connected ranges;
4. one continuous `map_<0..2>.png` per chapter, so the old per-tile dark grid seams disappear.

See [`HONGTU-OVERWORLD-1.46.md`](HONGTU-OVERWORLD-1.46.md) for that renderer and the 1.46 UX changes.
