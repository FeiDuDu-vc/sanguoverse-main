"""Select finished ComfyUI runs, verify provenance, copy final images, and build manifest."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path
from typing import Any

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = ROOT / "outputs"
RECORDS = ROOT / "records"
FINAL = ROOT / "final"
sys.stdout.reconfigure(encoding="utf-8")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def check_grid(image: Image.Image, job: dict[str, Any]) -> tuple[int, int, int]:
    """Return logical pixel grid and verify every displayed block is uniform."""
    width, height = image.size
    if not job.get("pixel_size"):
        return width, height, 0
    px = int(job.get("pixel_width", job["pixel_size"]))
    py = int(job.get("pixel_height", job["pixel_size"]))
    assert width % px == 0 and height % py == 0
    fx, fy = width // px, height // py
    pixels = image.convert("RGB").load()
    non_uniform = 0
    for by in range(py):
        for bx in range(px):
            block = {
                pixels[bx * fx + dx, by * fy + dy]
                for dy in range(fy)
                for dx in range(fx)
            }
            if len(block) != 1:
                non_uniform += 1
    return px, py, non_uniform


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--selection", type=Path, default=ROOT / "selection.json")
    args = parser.parse_args()
    selection = json.loads(args.selection.read_text(encoding="utf-8"))
    jobs = {job["id"]: job for job in json.loads((ROOT / "jobs.json").read_text(encoding="utf-8"))}
    weights = json.loads((ROOT / "weights.json").read_text(encoding="utf-8"))
    FINAL.mkdir(parents=True, exist_ok=True)
    final_images: list[dict[str, Any]] = []

    for entry in selection:
        run_id = entry["run_id"]
        job = jobs[run_id]
        record_path = RECORDS / f"{run_id}.json"
        record = json.loads(record_path.read_text(encoding="utf-8"))
        assert record["status"] == "success"
        crisp = [item for item in record["images"] if "-crisp_" in item["filename"]]
        if not crisp:
            raise RuntimeError(f"{run_id}: no crisp output found")
        src = Path(crisp[0]["path"])
        assert src.resolve().is_relative_to(OUTPUTS.resolve())
        dest = FINAL / f"{entry['slug']}.png"
        shutil.copy2(src, dest)

        api_path = Path(record["api_workflow"])
        ui_path = Path(record["ui_workflow"])
        api = json.loads(api_path.read_text(encoding="utf-8"))
        ui = json.loads(ui_path.read_text(encoding="utf-8"))
        with Image.open(dest) as image:
            assert image.format == "PNG"
            assert list(image.size) == [job["width"], job["height"]]
            px, py, non_uniform = check_grid(image, job)
            assert non_uniform == 0, f"{run_id}: {non_uniform} non-uniform pixel blocks"
            assert "prompt" in image.info and "workflow" in image.info
            embedded_api = json.loads(image.info["prompt"])
            embedded_ui = json.loads(image.info["workflow"])
            assert embedded_api == api, f"{run_id}: embedded API prompt differs from saved API workflow"
            for key in ("last_node_id", "last_link_id", "nodes", "links"):
                assert embedded_ui[key] == ui[key], f"{run_id}: embedded UI {key} differs from saved UI workflow"
            colors = image.convert("RGB").getcolors(maxcolors=1_000_000)
            final_images.append(
                {
                    "index": len(final_images) + 1,
                    "run_id": run_id,
                    "slug": entry["slug"],
                    "title_zh": entry["title_zh"],
                    "title_en": entry["title_en"],
                    "caption": entry["caption"],
                    "badge": entry["badge"],
                    "file": f"final/{dest.name}",
                    "width": job["width"],
                    "height": job["height"],
                    "logical_pixels": [px, py],
                    "pixel_scale": job["width"] // px,
                    "unique_colors": len(colors) if colors else None,
                    "size_bytes": dest.stat().st_size,
                    "sha256": sha256(dest),
                    "source_output": str(src.relative_to(ROOT)).replace("\\", "/"),
                    "record": f"records/{run_id}.json",
                    "api_workflow": f"workflows/local/{run_id}.api.json",
                    "ui_workflow": f"workflows/local/{run_id}.ui.json",
                    "checkpoint": job["checkpoint"],
                    "loras": job.get("loras", []),
                    "seed": job["seed"],
                    "steps": job["steps"],
                    "cfg": job["cfg"],
                    "sampler": job["sampler"],
                    "scheduler": job["scheduler"],
                    "prompt": job["positive"],
                    "negative_prompt": job["negative"],
                    "elapsed_seconds_including_queue": record["elapsed_seconds"],
                    "prompt_id": record["prompt_id"],
                    "pixel_grid_verified": True,
                    "embedded_workflow_verified": True,
                }
            )
            print(
                f"{len(final_images):02d} {entry['title_zh']} -> {dest.relative_to(ROOT)} "
                f"({image.size[0]}x{image.size[1]}, logical {px}x{py}, {len(colors)} colours)"
            )

    used_checkpoint = {entry["checkpoint"] for entry in final_images}
    used_lora = {lora["name"] for entry in final_images for lora in entry["loras"]}
    weight_files = {item["file"] for item in weights}
    for entry in final_images:
        assert entry["checkpoint"] in weight_files
        assert all(lora["name"] in weight_files for lora in entry["loras"])
    for item in weights:
        item["used_in_final_images"] = (
            item["file"] in used_checkpoint or item["file"] in used_lora
        )
        path = Path(item["installed_path"])
        item["installed_and_size_checked"] = path.exists() and path.stat().st_size == item["size_bytes"]
        assert item["installed_and_size_checked"], f"Weight missing or changed: {path}"

    manifest = {
        "schema": 1,
        "title": "ComfyUI Pixel Art Field Test",
        "project": "跨时空三国杀",
        "environment": {
            "comfyui": "0.49.0",
            "comfyui_frontend": "1.61.21",
            "python": "3.12.14",
            "torch": "2.16.0+cpu",
            "device": "cpu",
            "cpu": "AMD Ryzen 7 H 255 w/ Radeon 780M Graphics (8 cores / 16 logical processors)",
            "ram_bytes": 27714904064,
            "gpu_acceleration_tested": False,
            "comfyui_install": "D:\\AI\\ComfyUI",
            "local_gui": "http://127.0.0.1:8188",
            "note": "Windows AMD iGPU was not used; this run used the CPU PyTorch build only.",
        },
        "pixel_pass": "Core ComfyUI ImageScale nodes: nearest-exact down to the logical pixel grid, then nearest-exact up to display size. No custom nodes, palette quantization, or external image edit was applied.",
        "elapsed_note": "Wall-clock time from submission until files were saved, including any queue wait; another local job briefly shared the server during the last runs.",
        "weights": weights,
        "final_images": final_images,
        "upstream_workflows": "see workflow_sources.json",
    }
    (ROOT / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Wrote manifest for {len(final_images)} final images")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
