"""Makes a photo move, on an ordinary computer: FastWan 2.2 (Apache 2.0), 3 steps.

    python clip.py text jobs.json texts.pt
    python clip.py run jobs.json texts.pt out-folder 832 480 81     (6 minutes a clip)
    python clip.py show jobs.json texts.pt out-folder 832 480 81    (10 minutes a clip)

jobs.json: [{"id": "hotel", "image": "hotel.png", "p": "what moves", "s": 1}]. The photo is
the first frame, so the clip starts exactly where the still picture leaves off.
"""
import json, os, subprocess, sys, time, numpy as np, torch
from PIL import Image

R = os.environ.get("WAN", "/tmp/gen/wan"); mode, jobs, texts = sys.argv[1:4]; J = json.load(open(jobs)); bf = torch.bfloat16; torch.set_num_threads(4)
if mode == "text":
    from transformers import AutoTokenizer, UMT5EncoderModel
    tk = AutoTokenizer.from_pretrained(R + "/tokenizer"); te = UMT5EncoderModel.from_pretrained(R + "/text_encoder", dtype=bf, low_cpu_mem_usage=True); E = {}
    with torch.inference_mode():
        for q in J:
            i = tk(q["p"], padding="max_length", max_length=512, truncation=True, return_tensors="pt"); n = int(i.attention_mask.sum()); e = te(i.input_ids, i.attention_mask).last_hidden_state; e[:, n:] = 0; E[q["id"]] = e.clone()
    torch.save(E, texts); print("encoded", len(J)); sys.exit()

from diffusers import AutoencoderKLWan, WanTransformer3DModel
out, W, H, N = sys.argv[4], *map(int, sys.argv[5:8]); os.makedirs(out, exist_ok=True); E = torch.load(texts); STEPS = [1000, 757, 522]
vae = AutoencoderKLWan.from_pretrained(R + "/vae", torch_dtype=bf); vae.enable_tiling(tile_sample_min_height=256, tile_sample_min_width=256, tile_sample_stride_height=224, tile_sample_stride_width=224)
mean, std = (torch.tensor(v).view(1, -1, 1, 1, 1) for v in (vae.config.latents_mean, vae.config.latents_std))
if mode == "show":   # turns what "run" kept into a clip, with the big model out of memory
    fast = open("/proc/cpuinfo").read().count("amx_bf16") > 0; vae.to(bf if fast else torch.float32); vae.disable_tiling()   # one piece is twice as fast as overlapping tiles, and fits now
    t1 = time.time(); vae.decoder.register_forward_hook(lambda *a: print("  part done", round(time.time() - t1), "s", flush=True))
    with torch.inference_mode():
        for q in J:
            f = f"{out}/{q['id']}.mp4"
            if os.path.exists(f) or not os.path.exists(f"{out}/{q['id']}.pt"): continue
            t0 = time.time(); z = torch.load(f"{out}/{q['id']}.pt"); y = vae.decode((z * std + mean).to(vae.dtype)).sample[0].float(); y = ((y.permute(1, 2, 3, 0).clamp(-1, 1) + 1) * 127.5).round().to(torch.uint8).numpy()
            p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", f], stdin=subprocess.PIPE); p.communicate(y.tobytes()); print(f, y.shape, round(time.time() - t0), "s", flush=True)
    sys.exit()
net = WanTransformer3DModel.from_pretrained(R + "/transformer", torch_dtype=bf, low_cpu_mem_usage=True).eval()
with torch.inference_mode():
    for q in J:
        f = f"{out}/{q['id']}.pt"
        if os.path.exists(f): continue
        t0 = time.time(); g = torch.Generator().manual_seed(q.get("s", 1)); im = Image.open(q["image"]).convert("RGB"); k = max(W / im.width, H / im.height); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); l, t = (im.width - W) // 2, (im.height - H) // 2; im = im.crop((l, t, l + W, t + H))
        x = torch.tensor(np.asarray(im)).permute(2, 0, 1)[None, :, None].float() / 127.5 - 1; first = (vae.encode(x.to(bf)).latent_dist.mode().float() - mean) / std
        shape = (1, first.shape[1], (N - 1) // 4 + 1, *first.shape[-2:]); mask = torch.ones(shape); mask[:, :, 0] = 0; z = torch.randn(shape, generator=g)
        for i, s in enumerate(STEPS):
            z = (1 - mask) * first + mask * z; ts = (mask[0, 0, :, ::2, ::2] * s).flatten()[None]
            v = net(hidden_states=z.to(bf), timestep=ts, encoder_hidden_states=E[q["id"]].to(bf), return_dict=False)[0].float(); clean = z - s / 1000 * v
            z = clean if i == len(STEPS) - 1 else (1 - STEPS[i + 1] / 1000) * clean + STEPS[i + 1] / 1000 * torch.randn(shape, generator=g); print(q["id"], "step", i + 1, round(time.time() - t0), "s", flush=True)
        z = (1 - mask) * first + mask * z; torch.save(z, f)
