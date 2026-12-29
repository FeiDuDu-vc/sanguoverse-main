"""Submit the pixel-art jobs to a local ComfyUI server and archive the results."""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

from workflow_builder import build


ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / "workflows" / "local"
RECORDS = ROOT / "records"
OUTPUTS = ROOT / "outputs"
sys.stdout.reconfigure(encoding="utf-8")


def request_json(url: str, payload: dict[str, Any] | None = None, timeout: int = 60) -> Any:
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.load(response)


def submit(server: str, job: dict[str, Any], api: dict[str, Any], ui: dict[str, Any]) -> str:
    payload = {
        "prompt": api,
        "client_id": str(uuid.uuid4()),
        "extra_data": {"extra_pnginfo": {"workflow": ui}},
    }
    result = request_json(server + "/prompt", payload)
    if result.get("node_errors"):
        raise RuntimeError("ComfyUI rejected nodes: " + json.dumps(result["node_errors"], ensure_ascii=False))
    if not result.get("prompt_id"):
        raise RuntimeError("ComfyUI did not return a prompt_id: " + json.dumps(result))
    return str(result["prompt_id"])


def wait(server: str, prompt_id: str, timeout_s: int) -> dict[str, Any]:
    started = time.monotonic()
    last_note = -1
    while time.monotonic() - started < timeout_s:
        history = request_json(f"{server}/history/{prompt_id}", timeout=30)
        entry = history.get(prompt_id)
        if entry:
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError("ComfyUI execution failed: " + json.dumps(status, ensure_ascii=False))
            if entry.get("outputs") and status.get("completed", True):
                return entry
        elapsed = int(time.monotonic() - started)
        if elapsed // 15 != last_note:
            last_note = elapsed // 15
            print(f"  ... {elapsed}s elapsed", flush=True)
        time.sleep(2)
    raise TimeoutError(f"Job {prompt_id} exceeded {timeout_s}s")


def ensure_file(server: str, image: dict[str, Any]) -> Path:
    path = OUTPUTS / image.get("subfolder", "") / image["filename"]
    if path.exists():
        return path
    query = urllib.parse.urlencode(
        {"filename": image["filename"], "subfolder": image.get("subfolder", ""), "type": image.get("type", "output")}
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(server + "/view?" + query, timeout=60) as response:
        path.write_bytes(response.read())
    return path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jobs", type=Path, default=ROOT / "jobs.json")
    parser.add_argument("--only", default="", help="Comma-separated job ids")
    parser.add_argument("--server", default="http://127.0.0.1:8188")
    parser.add_argument("--timeout", type=int, default=1800, help="Per-job timeout in seconds")
    parser.add_argument("--dry-run", action="store_true", help="Only build workflow JSON files")
    parser.add_argument("--force", action="store_true", help="Re-run jobs that already have a success record")
    args = parser.parse_args()
    server = args.server.rstrip("/")
    jobs = json.loads(args.jobs.read_text(encoding="utf-8"))
    only = {item.strip() for item in args.only.split(",") if item.strip()}
    if only:
        jobs = [job for job in jobs if job["id"] in only]
        unknown = only - {job["id"] for job in jobs}
        if unknown:
            raise SystemExit("Unknown job ids: " + ", ".join(sorted(unknown)))
    WORKFLOWS.mkdir(parents=True, exist_ok=True)
    RECORDS.mkdir(parents=True, exist_ok=True)

    for job in jobs:
        api, ui = build(job)
        api_path = WORKFLOWS / f"{job['id']}.api.json"
        ui_path = WORKFLOWS / f"{job['id']}.ui.json"
        api_path.write_text(json.dumps(api, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        ui_path.write_text(json.dumps(ui, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Built {job['id']}: {job['title']} ({len(api)} API nodes, {len(ui['nodes'])} UI nodes)")
        if args.dry_run:
            continue

        record_path = RECORDS / f"{job['id']}.json"
        if record_path.exists() and not args.force:
            old = json.loads(record_path.read_text(encoding="utf-8"))
            if old.get("status") == "success" and all(Path(p).exists() for p in old.get("output_paths", [])):
                print("  already complete; skipping")
                continue

        started = time.monotonic()
        print("  submitting...", flush=True)
        prompt_id = submit(server, job, api, ui)
        print(f"  queued as {prompt_id}", flush=True)
        entry = wait(server, prompt_id, args.timeout)
        elapsed = round(time.monotonic() - started, 2)
        images: list[dict[str, Any]] = []
        for node_id, node_output in entry.get("outputs", {}).items():
            for image in node_output.get("images", []):
                path = ensure_file(server, image)
                images.append({**image, "node_id": node_id, "path": str(path)})
        if not images:
            raise RuntimeError("Job completed without images")
        record = {
            "status": "success",
            "job_id": job["id"],
            "title": job["title"],
            "prompt_id": prompt_id,
            "elapsed_seconds": elapsed,
            "finished_at_unix": time.time(),
            "images": images,
            "output_paths": [item["path"] for item in images],
            "api_workflow": str(api_path),
            "ui_workflow": str(ui_path),
            "job": job,
        }
        record_path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"  DONE in {elapsed}s, {len(images)} image(s)", flush=True)
        for image in images:
            print("   ", image["path"], flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except urllib.error.URLError as exc:
        print(f"ComfyUI request failed: {exc}", file=sys.stderr)
        raise SystemExit(2)

