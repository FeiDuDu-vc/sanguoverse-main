# 像素角色工作台 · Pixel Atelier

v1.0 connector wraps the official DSH panel from [jinxingtaire/pixel-atelier](https://github.com/jinxingtaire/pixel-atelier)
(commit 15d199f…, MIT). Upstream source snapshot is at `tools/pixel-atelier/pixel-atelier-main`.

## Components

- Local workbench: `bridge/server.py --port 8898`, source in `tools/pixel-atelier/pixel-atelier-main`.
  It serves the native workbench HTML/JS and a JSON API under `http://127.0.0.1:8898/`.
  `/health` returns service `pixel-codex-bridge` and `ready:true`.
- DSH client plugin (upstream files unchanged): `client.js` registers slot `main` with key `pixel-atelier`
  and a `sidebar.panellist` entry labelled 像素角色工作台; the main view loads an iframe to 
  `http://<current host>:8898/`. The upstream host uses `127.0.0.1` except when the page is on `localhost`.
- Bundle metadata: `cordis.patch.yml` inserts row id `pixel-atelier` name `dsh-pixel-atelier`.

## Scope

This is the official DSH interface from the repo, not a custom reproduction. The workbench supports
eight-step pixel character animation, imported reference images/GIFs, frame editing, GIF/PNG atlas/animation JSON/ZIP export.
Generating brand-new actions uses the upstream Codex CLI generation flow and requires that CLI to be installed and logged in.
Local editing, sample project (`先拿女骑士样板试试手`), import and export do not need an API key.

## Start

From `tools/pixel-atelier/pixel-atelier-main` (bundled Python with Pillow is enough):
`python bridge/server.py --port 8898`. Health: `GET http://127.0.0.1:8898/health`.
The DSH panel appears in the sidebar after bundle install; click it to open the iframe.
Working files are under that snapshot's `work/` folder.
