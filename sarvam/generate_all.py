#!/usr/bin/env python3
"""Bulk-generate the game's voice lines with Sarvam Bulbul TTS.

Text prep mirrors tools/make_voice_edge.py (same lexicon + acting pass), but the
spoken audio comes from Sarvam. Output keeps the existing lineId filenames so
subtitles and hashes in the game stay untouched.

Examples:
  sarvam/.venv/bin/python sarvam/generate_all.py --limit 4          # smoke test
  sarvam/.venv/bin/python sarvam/generate_all.py --who Chacha
  sarvam/.venv/bin/python sarvam/generate_all.py --install          # write into public/voice/
"""
import argparse
import asyncio
import base64
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def load_env():
    f = HERE / '.env'
    if not f.exists():
        sys.exit('missing sarvam/.env')
    for line in f.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        os.environ.setdefault(k.strip(), v.strip())


load_env()

# --- text prep (mirrors tools/make_voice_edge.py) -------------------------
lex = {}
for tok in (ROOT / 'tools' / 'lexicon.txt').read_text(encoding='utf8').split():
    a, b = tok.split('=')
    lex[a] = b


def dev(t):
    t = re.sub(r'\([^)]*\)\s*', '', t).replace('’', "'")
    t = re.sub(r'[A-Za-z]+', lambda m: lex.get(m.group(0).lower(), m.group(0).lower()), t)
    t = re.sub(r'\.\.\.', '…', t).replace('—', ', ')
    t = re.sub(r'(?<=[\u0900-\u097F])\.(?=\s|$)', '।', t)
    return t.strip()


def en_clean(t):
    return re.sub(r'\([^)]*\)\s*', '', t).replace('—', ', ').replace('...', '…').strip()


_STARTERS = (r'(Haan|Ha|Nahi|Na|Bas|Theek hai|Achha|Arre|Oye|Bhai|Chal|Dekh|Sun|Uncle|Chacha|Mummy|'
             r'Yes|Yeah|No|Okay|Alright|Look|Listen|Come on|Wait|Well|So|But|And|Now)')


def act(t):
    t = re.sub(r'\s+', ' ', t.strip()).replace('’', "'").replace('...', '…')
    t = re.sub(r'\s*,\s*', ', ', t)
    t = re.sub(r'^' + _STARTERS + r'\.\s+', r'\1… ', t)
    t = re.sub(r'^' + _STARTERS + r'\s+', r'\1, ', t)
    t = re.sub(r'(?<=[a-z])\. (?=[A-Z][a-z]{1,6}\b)', ', ', t)
    if len(t) < 26 and not any(c in t for c in '?!…'):
        t = t.rstrip('.') + '…'
    return t.strip()


# who -> (hindi persona, english persona, pace, pitch)
# Persona IDs come from https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices
VOICES = {
    'Nishan':   ('aayan_hi_conversational', 'dev_en_conversational',   1.0,   0.0),
    'Nishant':  ('kabir_hi_conversational', 'deven_en_conversation',   1.02,  0.02),
    'Uncle':    ('ashok_hi_character',      'girish_en_documentary',   0.92, -0.08),
    'Mummy':    ('simran_hi_conversation',  'simran_en_conversation',  0.98,  0.0),
    'Chacha':   ('mohit_hi_conversational', 'deven_en_conversation',   0.94, -0.04),
    'Awaaz':    ('mukul_hi_suspense',       'varun_en_suspense',       0.88, -0.12),
    'Ajnabi':   ('advait_hi_character',     'rustom_en_suspense',      0.92, -0.06),
    'Padosi':   ('sumit_hi_conversational', 'girish_en_documentary',   0.96, -0.02),
    'Chaiwala': ('mahesh_hi_documentary',   'girish_en_documentary',   1.0,   0.0),
}
DEFAULT = ('aayan_hi_conversational', 'dev_en_conversational', 1.0, 0.0)
EXTRA = {
    'awaaz_1': ('Awaaz', 'Yahan kya kar rahe ho?', 'What are you doing here?'),
    'awaaz_2': ('Awaaz', 'Nishaan... Nishaant...', 'Nishan... Nishant...'),
    'awaaz_3': ('Awaaz', 'Bhai... rasta kho gaya hoon.', 'Brother... I have lost my way.'),
}

ap = argparse.ArgumentParser()
ap.add_argument('--limit', type=int, default=0, help='only first N lines (per language)')
ap.add_argument('--who', default=None)
ap.add_argument('--lang', choices=['hi', 'en', 'both'], default='both')
ap.add_argument('--out-dir', default=str(HERE / 'gen'))
ap.add_argument('--install', action='store_true', help='copy generated clips into public/voice/')
ap.add_argument('--force', action='store_true', help='regenerate clips already in --out-dir')
ap.add_argument('--concurrency', type=int, default=4)
ap.add_argument('--alt', action='store_true', help='use the second key from .env')
args = ap.parse_args()

key_name = 'SARVAM_API_KEY_ALT' if args.alt else 'SARVAM_API_KEY'
key = os.environ.get(key_name)
if not key:
    sys.exit(f'{key_name} is not set in sarvam/.env')

from sarvamai import AsyncSarvamAI

L = json.loads((ROOT / 'public' / 'voice' / 'lines.json').read_text(encoding='utf8'))
for k, (w, h, e) in EXTRA.items():
    L.setdefault(k, {'who': w, 'hi': h, 'en': e, 'src': 'extra'})

OUT = Path(args.out_dir)
for lang in ('hi', 'en'):
    (OUT / lang).mkdir(parents=True, exist_ok=True)
sem = asyncio.Semaphore(args.concurrency)
client = AsyncSarvamAI(api_subscription_key=key)
ffprobe = shutil.which('ffprobe')


def duration(path):
    if not ffprobe:
        return 0.0
    try:
        return round(float(subprocess.check_output(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)]
        ).decode().strip()), 2)
    except Exception:
        return 0.0


async def one(k, lang, text, speaker, pace, pitch):
    ogg = OUT / lang / f'{k}.ogg'
    if ogg.exists() and not args.force:
        return 'cached', duration(ogg)
    if not text.strip(' ,.…।'):
        return 'empty', 0.0
    async with sem:
        for attempt in range(4):
            try:
                resp = await client.text_to_speech.convert(
                    text=text,
                    language_code='hi-IN' if lang == 'hi' else 'en-IN',
                    model='bulbul:v4-flash',
                    speaker=speaker,
                    pace=pace,
                    pitch=pitch,
                    output_audio_codec='mp3',
                )
                mp3 = OUT / lang / f'{k}.mp3'
                mp3.write_bytes(base64.b64decode(resp.audios[0]))
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(mp3),
                                '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '5', str(ogg)], check=True)
                mp3.unlink(missing_ok=True)
                return 'ok', duration(ogg)
            except Exception as e:
                if attempt == 3:
                    print(f'FAIL {lang}/{k}: {type(e).__name__}: {str(e)[:120]}', flush=True)
                    return 'failed', 0.0
                await asyncio.sleep(1.5 * (attempt + 1))


async def main():
    jobs = []
    for k, l in L.items():
        if args.who and l['who'] != args.who:
            continue
        hv, ev, pace, pitch = VOICES.get(l['who'], DEFAULT)
        whisper = bool(re.search(r'\((fusfusakar|whisper)', l['hi'], re.I)) or l['en'].lower().startswith('(whisper')
        if whisper:
            pace = max(0.5, pace - 0.1)
        if args.lang in ('hi', 'both'):
            jobs.append((k, 'hi', dev(act(l['hi'])), hv, pace, pitch))
        if args.lang in ('en', 'both'):
            en_txt = en_clean(act(l['en']))
            if not en_txt.strip(' ,.…') and l['who'] == 'Awaaz':
                en_txt, ev = dev(act(l['hi'])), hv
            jobs.append((k, 'en', en_txt, ev, pace, pitch))
    if args.limit:
        jobs = jobs[:args.limit]
    results = await asyncio.gather(*[one(*j) for j in jobs])
    counts = {}
    for status, d in results:
        counts[status] = counts.get(status, 0) + 1
    # durations are only written when installing into the game
    if args.install:
        for (k, lang, *_), (status, d) in zip(jobs, results):
            if status in ('ok', 'cached') and d:
                L[k]['d_' + lang] = d
        (ROOT / 'public' / 'voice' / 'lines.json').write_text(
            json.dumps(L, ensure_ascii=False, indent=1), encoding='utf8')
        for lang in ('hi', 'en'):
            src, dst = OUT / lang, ROOT / 'public' / 'voice' / lang
            dst.mkdir(parents=True, exist_ok=True)
            for ogg in src.glob('*.ogg'):
                shutil.copy2(ogg, dst / ogg.name)
    print('key:', key_name, '| jobs:', len(jobs), '|', counts)


asyncio.run(main())
