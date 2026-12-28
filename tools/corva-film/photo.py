"""Makes a photo from a sentence, on an ordinary computer: Z-Image-Turbo (Apache 2.0).

    python photo.py enc prompts.json texts.pt
    python photo.py run prompts.json texts.pt out-folder 768 576 6

prompts.json: [{"id": "leak-1", "p": "what the photo shows", "s": 1}]. The sentences are read first and
kept, so the two big models never need memory at the same time (16 GB is enough). A picture
that already exists is skipped.
"""
import sys, json, os, time, torch
torch.set_num_threads(4)
R = os.environ.get("ZIMAGE", "/tmp/gen/zit"); mode, pj, ep = sys.argv[1:4]; P = json.load(open(pj)); bf = torch.bfloat16
from diffusers import ZImagePipeline
if mode == "enc":
    from transformers import AutoModel, AutoTokenizer
    te = AutoModel.from_pretrained(R + "/text_encoder", dtype=bf, low_cpu_mem_usage=True)
    pipe = ZImagePipeline(scheduler=None, vae=None, text_encoder=te, tokenizer=AutoTokenizer.from_pretrained(R + "/tokenizer"), transformer=None)
    old = torch.load(ep) if os.path.exists(ep) else {}; t = time.time()
    with torch.inference_mode():
        for q in P:
            if old.get(q["id"], [None])[0] == q["p"]: continue
            e, _ = pipe.encode_prompt(prompt=q["p"], device="cpu", do_classifier_free_guidance=False); old[q["id"]] = [q["p"], e[0].clone()]
    torch.save(old, ep); print("encoded", len(P), round(time.time() - t))
else:
    from diffusers import AutoencoderKL, FlowMatchEulerDiscreteScheduler, ZImageTransformer2DModel
    out, W, H, N = sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7]); os.makedirs(out, exist_ok=True); E = torch.load(ep)
    tr = ZImageTransformer2DModel.from_pretrained(R + "/transformer", torch_dtype=bf, low_cpu_mem_usage=True)
    pipe = ZImagePipeline(scheduler=FlowMatchEulerDiscreteScheduler.from_pretrained(R + "/scheduler"), vae=AutoencoderKL.from_pretrained(R + "/vae", torch_dtype=torch.float32), text_encoder=None, tokenizer=None, transformer=tr); pipe.set_progress_bar_config(disable=True)
    with torch.inference_mode():
        for q in P:
            f = f"{out}/{q['id']}.png"
            if os.path.exists(f): continue
            t = time.time(); im = pipe(prompt=None, prompt_embeds=[E[q["id"]][1]], width=q.get("w", W), height=q.get("h", H), num_inference_steps=N, guidance_scale=0.0, generator=torch.Generator().manual_seed(q.get("s", 1))).images[0]
            im.save(f); print(q["id"], round(time.time() - t), "s", flush=True)
