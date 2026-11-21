#!/usr/bin/env python3
"""Generate atmospheric voice one-shots for the 360-degree horror soundscape.

Writes public/voice/atmos/<id>.ogg. Keys are read from sarvam/.env; nothing is
printed or committed. Run with: sarvam/.venv/bin/python sarvam/generate_atmos.py
"""
import asyncio
import base64
import os
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def load_env():
    f = HERE / '.env'
    if not f.exists():
        raise SystemExit('missing sarvam/.env')
    for line in f.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            os.environ.setdefault(k.strip(), v.strip())


load_env()
key = os.environ.get('SARVAM_API_KEY')
if not key:
    raise SystemExit('SARVAM_API_KEY is not set in sarvam/.env')

# id -> who, Roman-Hinglish text, English text, voice, rate, pitch
# All atmospheric voices are female neural voices, rendered slow and low-pitched
# so a distant whisper or a name in the dark reads as genuinely unsettling.
HI_F = 'simran_hi_latenight'  # female Hindi persona with a late-night, eerie tone
EN_F = 'neha_en_latenight'    # female English persona, slow and unsettling
LINES = {
    'atm_call':     ('Awaaz', 'Nishaan... Nishaant... kahan ho?', 'Nishan... Nishant... where are you?', HI_F, '-22%', '-18Hz'),
    'atm_whisper':  ('Awaaz', 'Sun rahe ho? Main yahin hoon.', 'Can you hear me? I am right here.', HI_F, '-24%', '-22Hz'),
    'atm_dontlook': ('Awaaz', 'Peechhe mat dekhna. Bas chalte jao.', 'Do not look behind you. Just keep walking.', HI_F, '-26%', '-26Hz'),
    'atm_moan':     ('Awaaz', 'Aah... koi hai? Koi madad karega?', 'Ah... is someone there? Will anyone help?', HI_F, '-20%', '-24Hz'),
    'atm_laugh':    ('Awaaz', 'Ha... ha... ha...', 'Ha... ha... ha...', HI_F, '-18%', '-20Hz'),
    'atm_scream':   ('Awaaz', 'Aaaaaah!', 'Aaaaaah!', HI_F, '-8%', '+18Hz'),
    'atm_hum':      ('Awaaz', 'Hmm... hmm.', 'Hmm... hmm.', HI_F, '-20%', '-14Hz'),
    'atm_name':     ('Awaaz', 'Nishan.', 'Nishan.', HI_F, '-28%', '-28Hz'),
}

lex = {}
for tok in (ROOT / 'tools' / 'lexicon.txt').read_text(encoding='utf8').split():
    if '=' in tok:
        a, b = tok.split('=', 1)
        lex[a.lower()] = b


def dev(t):
    t = re.sub(r'\([^)]*\)\s*', '', t)
    t = re.sub(r'[A-Za-z]+', lambda m: lex.get(m.group(0).lower(), m.group(0).lower()), t)
    return re.sub(r'(?<=[\u0900-\u097F])\.(?=\s|$)', '।', t).strip()


OUT = ROOT / 'public' / 'voice' / 'atmos'
OUT.mkdir(parents=True, exist_ok=True)

from sarvamai import AsyncSarvamAI

client = AsyncSarvamAI(api_subscription_key=key)
sem = asyncio.Semaphore(4)


async def one(k, text, lang, voice, rate, pitch):
    ogg = OUT / f'{k}_{lang}.ogg'
    async with sem:
        for attempt in range(4):
            try:
                r = await client.text_to_speech.convert(
                    text=text, language_code='hi-IN' if lang == 'hi' else 'en-IN',
                    model='bulbul:v4-flash', speaker=voice,
                    pace=1 + float(rate.rstrip('%')) / 100,
                    pitch=float(pitch.rstrip('Hz')) / 100, output_audio_codec='mp3')
                mp3 = OUT / f'{k}_{lang}.mp3'
                mp3.write_bytes(base64.b64decode(r.audios[0]))
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(mp3), '-t', '6',
                                '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '5', str(ogg)], check=True)
                mp3.unlink(missing_ok=True)
                return 1
            except Exception as e:
                if attempt == 3:
                    print(f'FAIL {k}/{lang}: {type(e).__name__}: {str(e)[:100]}')
                    return 0
                await asyncio.sleep(1.5 * (attempt + 1))


async def main():
    jobs = []
    for k, (_who, hi, en, voice, rate, pitch) in LINES.items():
        jobs.append(one(k, dev(hi), 'hi', voice, rate, pitch))
        jobs.append(one(k, en, 'en', EN_F, rate, pitch))
    r = await asyncio.gather(*jobs)
    print(f'rendered {sum(r)} of {len(jobs)} atmospheric clips')


asyncio.run(main())
