"""Build a ComfyUI API prompt and a matching drag-and-drop UI workflow.

Only core ComfyUI nodes are used, so these workflows do not need custom nodes.
The node ids and layout are deterministic so the API prompt and UI graph stay
in sync and can be reviewed in the ComfyUI canvas.
"""

from __future__ import annotations

from typing import Any


DEFAULT_NEGATIVE = (
    "blurry, smooth, photo, photorealistic, 3d render, vector art, text, "
    "watermark, signature, lowres, jpeg artifacts, deformed, bad anatomy"
)


class Graph:
    def __init__(self, job: dict[str, Any]) -> None:
        self.job = job
        self.api: dict[str, dict[str, Any]] = {}
        self.nodes: list[dict[str, Any]] = []
        self.links: list[list[Any]] = []
        self.link_id = 0
        self.next_id = 1
        self.order = 0
        self.raw_prefix = f"pixel-art-tests/{job['id']}/{job['id']}-raw"
        self.pixel_prefix = f"pixel-art-tests/{job['id']}/{job['id']}-crisp"

    def add(
        self,
        class_type: str,
        title: str,
        pos: list[int],
        size: list[int],
        widgets: list[Any],
        inputs: list[tuple[str, str]] | None = None,
        outputs: list[tuple[str, str]] | None = None,
        api_inputs: dict[str, Any] | None = None,
    ) -> tuple[int, dict[str, Any]]:
        node_id = self.next_id
        self.next_id += 1
        ui_inputs = [
            {"name": name, "type": typ, "link": None} for name, typ in (inputs or [])
        ]
        ui_outputs = [
            {"name": name, "type": typ, "links": [], "slot_index": i}
            for i, (name, typ) in enumerate(outputs or [])
        ]
        node = {
            "id": node_id,
            "type": class_type,
            "title": title,
            "pos": pos,
            "size": size,
            "flags": {},
            "order": self.order,
            "mode": 0,
            "inputs": ui_inputs,
            "outputs": ui_outputs,
            "properties": {"Node name for S&R": class_type},
            "widgets_values": widgets,
        }
        self.order += 1
        self.nodes.append(node)
        self.api[str(node_id)] = {
            "inputs": api_inputs or {},
            "class_type": class_type,
            "_meta": {"title": title},
        }
        return node_id, node

    def connect(
        self,
        origin_id: int,
        origin_slot: int,
        target_id: int,
        input_name: str,
        type_name: str,
    ) -> None:
        self.link_id += 1
        origin = next(n for n in self.nodes if n["id"] == origin_id)
        target = next(n for n in self.nodes if n["id"] == target_id)
        target_slot = next(
            i for i, item in enumerate(target["inputs"]) if item["name"] == input_name
        )
        assert target["inputs"][target_slot]["type"] == type_name
        assert origin["outputs"][origin_slot]["type"] == type_name
        self.links.append(
            [self.link_id, origin_id, origin_slot, target_id, target_slot, type_name]
        )
        origin["outputs"][origin_slot]["links"].append(self.link_id)
        target["inputs"][target_slot]["link"] = self.link_id
        self.api[str(target_id)]["inputs"][input_name] = [str(origin_id), origin_slot]

    def finish(self) -> tuple[dict[str, Any], dict[str, Any]]:
        ui = {
            "last_node_id": max(n["id"] for n in self.nodes),
            "last_link_id": self.link_id,
            "nodes": self.nodes,
            "links": self.links,
            "groups": [],
            "config": {},
            "extra": {
                "ds": {"scale": 0.72, "offset": [40, 60]},
                "frontendVersion": "1.61.21",
            },
            "version": 0.4,
        }
        return self.api, ui


def build(job: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    g = Graph(job)
    width, height = int(job["width"]), int(job["height"])
    loras = job.get("loras", [])

    ckpt_id, _ = g.add(
        "CheckpointLoaderSimple",
        "Load pixel-art checkpoint",
        [40, 240],
        [320, 98],
        [job["checkpoint"]],
        outputs=[("MODEL", "MODEL"), ("CLIP", "CLIP"), ("VAE", "VAE")],
        api_inputs={"ckpt_name": job["checkpoint"]},
    )
    self_model, self_clip = (ckpt_id, 0), (ckpt_id, 1)

    lora_y = 380
    for index, lora in enumerate(loras):
        lora_id, _ = g.add(
            "LoraLoader",
            f"LoRA: {lora['name']}",
            [40, lora_y + index * 122],
            [320, 106],
            [lora["name"], lora.get("strength_model", 0.8), lora.get("strength_clip", 0.8)],
            inputs=[("model", "MODEL"), ("clip", "CLIP")],
            outputs=[("MODEL", "MODEL"), ("CLIP", "CLIP")],
            api_inputs={
                "lora_name": lora["name"],
                "strength_model": lora.get("strength_model", 0.8),
                "strength_clip": lora.get("strength_clip", 0.8),
            },
        )
        g.connect(self_model[0], self_model[1], lora_id, "model", "MODEL")
        g.connect(self_clip[0], self_clip[1], lora_id, "clip", "CLIP")
        self_model, self_clip = (lora_id, 0), (lora_id, 1)

    pos_id, _ = g.add(
        "CLIPTextEncode",
        "Positive prompt",
        [430, 80],
        [420, 190],
        [job["positive"]],
        inputs=[("clip", "CLIP")],
        outputs=[("CONDITIONING", "CONDITIONING")],
        api_inputs={"text": job["positive"]},
    )
    g.connect(self_clip[0], self_clip[1], pos_id, "clip", "CLIP")

    neg_id, _ = g.add(
        "CLIPTextEncode",
        "Negative prompt",
        [430, 310],
        [420, 160],
        [job.get("negative", DEFAULT_NEGATIVE)],
        inputs=[("clip", "CLIP")],
        outputs=[("CONDITIONING", "CONDITIONING")],
        api_inputs={"text": job.get("negative", DEFAULT_NEGATIVE)},
    )
    g.connect(self_clip[0], self_clip[1], neg_id, "clip", "CLIP")

    latent_id, _ = g.add(
        "EmptyLatentImage",
        "Canvas size",
        [430, 510],
        [320, 106],
        [width, height, int(job.get("batch_size", 1))],
        outputs=[("LATENT", "LATENT")],
        api_inputs={
            "width": width,
            "height": height,
            "batch_size": int(job.get("batch_size", 1)),
        },
    )

    sampler_id, _ = g.add(
        "KSampler",
        "Pixel-art sampler",
        [900, 220],
        [320, 262],
        [
            int(job["seed"]),
            "fixed",
            int(job.get("steps", 24)),
            float(job.get("cfg", 7.0)),
            job.get("sampler", "dpmpp_2m"),
            job.get("scheduler", "karras"),
            float(job.get("denoise", 1.0)),
        ],
        inputs=[
            ("model", "MODEL"),
            ("positive", "CONDITIONING"),
            ("negative", "CONDITIONING"),
            ("latent_image", "LATENT"),
        ],
        outputs=[("LATENT", "LATENT")],
        api_inputs={
            "seed": int(job["seed"]),
            "steps": int(job.get("steps", 24)),
            "cfg": float(job.get("cfg", 7.0)),
            "sampler_name": job.get("sampler", "dpmpp_2m"),
            "scheduler": job.get("scheduler", "karras"),
            "denoise": float(job.get("denoise", 1.0)),
        },
    )
    g.connect(self_model[0], self_model[1], sampler_id, "model", "MODEL")
    g.connect(pos_id, 0, sampler_id, "positive", "CONDITIONING")
    g.connect(neg_id, 0, sampler_id, "negative", "CONDITIONING")
    g.connect(latent_id, 0, sampler_id, "latent_image", "LATENT")

    decode_id, _ = g.add(
        "VAEDecode",
        "Decode pixels",
        [1280, 240],
        [220, 70],
        [],
        inputs=[("samples", "LATENT"), ("vae", "VAE")],
        outputs=[("IMAGE", "IMAGE")],
    )
    g.connect(sampler_id, 0, decode_id, "samples", "LATENT")
    g.connect(ckpt_id, 2, decode_id, "vae", "VAE")

    raw_id, _ = g.add(
        "SaveImage",
        "Save raw 512px output",
        [1570, 80],
        [360, 500],
        [g.raw_prefix],
        inputs=[("images", "IMAGE")],
        api_inputs={"filename_prefix": g.raw_prefix},
    )
    g.connect(decode_id, 0, raw_id, "images", "IMAGE")

    if job.get("pixel_size"):
        pw = int(job.get("pixel_width", job["pixel_size"]))
        ph = int(job.get("pixel_height", job["pixel_size"]))
        down_id, _ = g.add(
            "ImageScale",
            f"Pixel pass: downsample to {pw}×{ph}",
            [1280, 390],
            [320, 130],
            ["nearest-exact", pw, ph, "disabled"],
            inputs=[("image", "IMAGE")],
            outputs=[("IMAGE", "IMAGE")],
            api_inputs={
                "upscale_method": "nearest-exact",
                "width": pw,
                "height": ph,
                "crop": "disabled",
            },
        )
        g.connect(decode_id, 0, down_id, "image", "IMAGE")
        up_id, _ = g.add(
            "ImageScale",
            f"Pixel pass: nearest-neighbour ×{width // pw}",
            [1580, 620],
            [320, 130],
            ["nearest-exact", width, height, "disabled"],
            inputs=[("image", "IMAGE")],
            outputs=[("IMAGE", "IMAGE")],
            api_inputs={
                "upscale_method": "nearest-exact",
                "width": width,
                "height": height,
                "crop": "disabled",
            },
        )
        g.connect(down_id, 0, up_id, "image", "IMAGE")
        save_id, _ = g.add(
            "SaveImage",
            "Save crisp pixel-grid output",
            [1900, 620],
            [360, 500],
            [g.pixel_prefix],
            inputs=[("images", "IMAGE")],
            api_inputs={"filename_prefix": g.pixel_prefix},
        )
        g.connect(up_id, 0, save_id, "images", "IMAGE")

    return g.finish()
