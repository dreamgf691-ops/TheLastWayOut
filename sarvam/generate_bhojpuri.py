#!/usr/bin/env python3
"""Generate the funny Bhojpuri-flavoured voice set with Sarvam Bulbul.

Sarvam has no bho-IN locale (verified), so Bhojpuri-styled Devanagari is spoken
with hi-IN. The English (comic Hinglish) lines use en-IN.

  sarvam/.venv/bin/python sarvam/generate_bhojpuri.py --limit 10
  sarvam/.venv/bin/python sarvam/generate_bhojpuri.py
"""
import argparse, asyncio, base64, json, os, subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for line in (HERE / '.env').read_text().splitlines():
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1); os.environ.setdefault(k.strip(), v.strip())
from sarvamai import AsyncSarvamAI

ap = argparse.ArgumentParser()
ap.add_argument('--limit', type=int, default=0)
args = ap.parse_args()

OUT = ROOT / 'public' / 'voice' / 'bhojpuri'
for lang in ('hi', 'en'): (OUT / lang).mkdir(parents=True, exist_ok=True)
MP = OUT / 'lines.json'
manifest = json.loads(MP.read_text(encoding='utf8'))
items = list(manifest.items())
if args.limit: items = items[:args.limit]

client = AsyncSarvamAI(api_subscription_key=os.environ['SARVAM_API_KEY'])
sem = asyncio.Semaphore(4)

def duration(p):
    return round(float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
        'format=duration', '-of', 'csv=p=0', str(p)]).decode().strip()), 2)

async def one(k, l, lang):
    ogg = OUT / lang / f'{k}.ogg'
    if ogg.exists() and l.get('d_' + lang): return 'cached'
    text = (l.get(lang) or '').strip(' ,.…।')
    if not text: return 'empty'
    async with sem:
        for attempt in range(4):
            try:
                resp = await client.text_to_speech.convert(
                    text=text[:800], language_code='hi-IN' if lang == 'hi' else 'en-IN',
                    model='bulbul:v4-flash', speaker='aayan_hi_conversational' if lang == 'hi' else 'dev_en_conversational',
                    pace=1.05, output_audio_codec='mp3')
                mp3 = OUT / lang / f'{k}.mp3'
                mp3.write_bytes(base64.b64decode(resp.audios[0]))
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(mp3),
                                '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '5', str(ogg)], check=True)
                mp3.unlink(missing_ok=True)
                l['d_' + lang] = duration(ogg)
                print('ok', lang, k, text[:34], flush=True)
                return 'ok'
            except Exception as e:
                if attempt == 3: print('ERR', lang, k, type(e).__name__, str(e)[:100], flush=True); return 'err'
                await asyncio.sleep(2 * (attempt + 1))
    return 'err'

async def main():
    jobs = [one(k, l, lang) for k, l in items for lang in ('hi', 'en')]
    res = await asyncio.gather(*jobs)
    MP.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf8')
    print('done', {s: res.count(s) for s in set(res)}, flush=True)
asyncio.run(main())
