#!/usr/bin/env python3
"""One minimal Sarvam text-to-speech call.

Run with the venv python:
  sarvam/.venv/bin/python sarvam/first_call.py
  sarvam/.venv/bin/python sarvam/first_call.py --alt          # try the other key
  sarvam/.venv/bin/python sarvam/first_call.py --speaker ishita_hi_ads

Keys are read from sarvam/.env (never printed or committed).
"""
import argparse
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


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

ap = argparse.ArgumentParser()
ap.add_argument('--alt', action='store_true', help='use the second key from .env')
ap.add_argument('--speaker', default='aayan_hi_conversational')
ap.add_argument('--model', default='bulbul:v4-flash')
ap.add_argument('--out', default='first_output.wav')
args = ap.parse_args()

key_name = 'SARVAM_API_KEY_ALT' if args.alt else 'SARVAM_API_KEY'
key = os.environ.get(key_name)
if not key:
    sys.exit(f'{key_name} is not set in sarvam/.env')

from sarvamai import SarvamAI
from sarvamai.play import save

client = SarvamAI(api_subscription_key=key)
try:
    audio = client.text_to_speech.convert(
        text='अरे निशान, निशांत! हेलमेट पहन के कहाँ चले?',
        language_code='hi-IN',
        model=args.model,
        speaker=args.speaker,
    )
except Exception as e:
    print(f'CALL FAILED [{key_name}] {type(e).__name__}: {str(e)[:200]}')
    sys.exit(1)

out = HERE / args.out
save(audio, str(out))
print(f'OK [{key_name}] saved {out.name} ({out.stat().st_size} bytes)')
