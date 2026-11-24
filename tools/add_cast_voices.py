#!/usr/bin/env python3
"""Register every cast / chat line in public/voice/lines.json so make_voice.py can render them.

    python3 tools/add_cast_voices.py

Only adds entries that are missing; existing story clips are untouched. Actual
audio generation needs Piper + the voice models (tools/models/*.onnx).
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'src', 'core'))
os.chdir(ROOT)

# Mirror of lineId() in src/core/hash.ts — keep in sync.
def line_id(who, hi):
    # cyrb53 — must match src/core/hash.ts exactly.
    s = (who or '') + '|' + (hi or '')
    h1, h2 = 0xdeadbeef, 0x41c6ce57
    M = 0xffffffff
    for ch in s:
        c = ord(ch)
        h1 = ((h1 ^ c) * 2654435761) & M
        h2 = ((h2 ^ c) * 1597334677) & M
    h1 = (((h1 ^ (h1 >> 16)) * 2246822507) & M) ^ (((h2 ^ (h2 >> 13)) * 3266489909) & M)
    h2 = (((h2 ^ (h2 >> 16)) * 2246822507) & M) ^ (((h1 ^ (h1 >> 13)) * 3266489909) & M)
    return str(4294967296 * (2097151 & h2) + (h1 & M) & 0xffffffffffffffff).replace('L','')


# Speaker label used by chat.js for each cast key (see cast.js `name:` fields).
DISPLAY = {
  'chacha':'Chacha','mummy':'Mummy','papa':'Papa','nishan':'Nishan','nishant':'Nishant',
  'manish':'Manish','nikhil':'Nikhil','suraj':'Suraj','abhishek':'Abhishek',
  'adarsh':'Adarsh','aditya':'Aditya','karan':'Karan','daksh':'Daksh','harsh':'Harsh',
  'chaiwala':'Chaiwala','shopkeeper':'Dukandar','police':'Havaldar',
  'aunty':'Aunty','uncle':'Uncle','kid':'Bachcha','default':'Aadmi',
  'father':'Papa','mother':'Mummy','daughter':'Beti','gatekeeper':'Havaldar','farmer':'Aadmi','neighbor':'Padosi'
}

# Pull each speaker's lines by walking the CAST / TOPICS blocks in source order.
def collect(path):
    out = {}
    speaker = 'Aadmi'
    in_block = None
    for raw in open(path, encoding='utf8'):
        m = re.match(r"\s{2}([A-Za-z_]+):\s*(?:\{|\[)", raw)
        if m:
            speaker = m.group(1)
            in_block = speaker
        for hi, en in re.findall(r"\['([^']+)',\s*'([^']+)'\]", raw):
            label = speaker
            label = DISPLAY.get(speaker, speaker)
            out[line_id(label, hi)] = {'who': label, 'hi': hi, 'en': en, 'src': 'cast'}
    return out

entries = {}
for path in ('src/core/cast.js', 'src/core/chat.js'):
    entries.update(collect(path))

p = 'public/voice/lines.json'
L = json.load(open(p))
before = len(L)
for k, v in entries.items():
    L.setdefault(k, v)
json.dump(L, open(p, 'w'), ensure_ascii=False, indent=1)
print(f'voice manifest: {before} -> {len(L)} entries (+{len(L)-before})')
print('run `python3 tools/make_voice.py` to synthesise the new clips (needs Piper).')
