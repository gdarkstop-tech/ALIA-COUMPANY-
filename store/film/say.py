"""say.py <lines.json> <out dir>: each {id, text, style?, ref?, ref_text?, seed?, cfg?, steps?} spoken by VoxCPM2"""
import json, sys, time, pathlib, torch, soundfile as sf, numpy as np
from voxcpm import VoxCPM
torch.set_num_threads(4); D = pathlib.Path(__import__('os').environ['VOXCPM_MODEL'])  # a local copy of openbmb/VoxCPM2
t = time.time(); m = VoxCPM(str(D), zipenhancer_model_path=None, enable_denoiser=False, optimize=False, device='cpu'); print('loaded', round(time.time() - t), next(m.tts_model.parameters()).dtype, flush=True)
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
for l in json.load(open(sys.argv[1])):
    f = out / f"{l['id']}.wav"
    if f.exists(): continue
    t = time.time(); torch.manual_seed(l.get('seed', 7)); np.random.seed(l.get('seed', 7))
    text = (f"({l['style']})" if l.get('style') else '') + l['text']
    w = m.generate(text=text, reference_wav_path=l.get('ref'), prompt_wav_path=l.get('ref') if l.get('ref_text') else None, prompt_text=l.get('ref_text'), cfg_value=l.get('cfg', 2.0), inference_timesteps=l.get('steps', 10), retry_badcase=False)
    sr = m.tts_model.sample_rate; sf.write(f, w, sr); print(l['id'], round(len(w) / sr, 2), 's in', round(time.time() - t), 's', flush=True)
