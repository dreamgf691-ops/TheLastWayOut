#!/usr/bin/env python3
"""Generate HeyGen test voices for every scripted line, Hindi (Devanagari) + English.

The original Sarvam/Sedge clips are never touched: output goes to
public/voice/heygen/{hi,en}/<id>.ogg with its own manifest.

Usage:
  export HEYGEN_API_KEY=sk_...
  python3 tools/make_voice_heygen.py            # all lines (resumable)
  python3 tools/make_voice_heygen.py --limit 60 # quick test subset
  HEYGEN_VOICE_ID=<clone-id> python3 tools/make_voice_heygen.py  # use your clone for all lines
"""
import asyncio, json, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
API = 'https://api.heygen.com/v3/models/audio/tts'
KEY = os.environ.get('HEYGEN_API_KEY')
if not KEY:
    print('HEYGEN_API_KEY is not set'); sys.exit(1)
CLONE = os.environ.get('HEYGEN_VOICE_ID')
MODEL = 'heygen-voice-1-turbo-free' if not CLONE else 'heygen-voice-1'
LIMIT = None
if '--limit' in sys.argv:
    LIMIT = int(sys.argv[sys.argv.index('--limit') + 1])

# One consistent voice per character, with the correct gender. Nishan and
# Nishant are both young men; only Mummy / Awaaz / the daughter are women.
_MALE = '9252544abbc04ed48ecb2e7394cdf5f3'      # Braith
_FEMALE = '4270665fc47f44aa989c093bb3dc2b99'    # Janet
_OLDER = 'b5c5b28db1ea408abc7d851202983bdb'     # Roderic
PUBLIC = {
    'male': _MALE, 'female': _FEMALE,
    'Nishan': _MALE, 'Nishant': 'c30ecab014cb4a8d816d07f6b2b625c8',  # Brodie
    'Uncle': _OLDER, 'Chacha': _OLDER,
    'Awaaz': '84bc506c91674034aa1d32e22903f627',   # Deirdre
    'Mummy': 'e0f19302aa394eea8090b45ba677fcbc',   # Tarni
    'Beti': _FEMALE, 'Daughter': _FEMALE,
    'Arunab': _MALE, 'Karan': 'c30ecab014cb4a8d816d07f6b2b625c8',
    'Aman': _OLDER, 'Rohan': _MALE,
    'Chaiwala': _MALE, 'Farmer': _OLDER, 'Padosi': _MALE,
    'Ajnabi': _OLDER, 'Stranger': _OLDER, 'Dost': _MALE,
}
FEMALE = {'Mummy', 'Beti', 'Daughter', 'Awaaz'}

def voice_for(who):
    if CLONE: return CLONE
    return PUBLIC.get(who, PUBLIC['female'] if who in FEMALE else PUBLIC['male'])

lex = {}
for tok in open('tools/lexicon.txt', encoding='utf8').read().split():
    a, b = tok.split('='); lex[a] = b

def dev(t):
    t = re.sub(r'\([^)]*\)\s*', '', t).replace('’', "'")
    t = re.sub(r"[A-Za-z]+", lambda m: lex.get(m.group(0).lower(), m.group(0).lower()), t)
    t = re.sub(r'\.\.\.', '…', t).replace('—', ', ')
    t = re.sub(r'(?<=[\u0900-\u097F])\.(?=\s|$)', '।', t)
    return t.strip()

def clean(t): return re.sub(r'\([^)]*\)\s*', '', t).replace('—', ', ').replace('...', '…').strip()

OUT = 'public/voice/heygen'
for lang in ('hi', 'en'):
    os.makedirs(f'{OUT}/{lang}', exist_ok=True)
MANIFEST = f'{OUT}/lines.json'
manifest = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}

import urllib.request, urllib.error

async def generate(k, l, lang):
    ogg = f'{OUT}/{lang}/{k}.ogg'
    if os.path.exists(ogg) and manifest.get(k, {}).get('d_' + lang): return 0
    text = dev(l['hi']) if lang == 'hi' else clean(l['en'])
    text = text.strip(' ,.…')
    if not text: return 0
    body = json.dumps({
        'model': MODEL, 'voice_id': voice_for(l.get('who', '')),
        'text': text[:10000], 'language': lang,
        'expressiveness_boost': 0.6,
    }).encode()
    delay = 2
    for attempt in range(8):
        try:
            req = urllib.request.Request(API, data=body, headers={
                'X-Api-Key': KEY, 'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read())
            url = data['data']['audio_url']
            wav = f'/tmp/opencode/heygen-{k}-{lang}.wav'
            urllib.request.urlretrieve(url, wav)
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav,
                            '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '5', ogg], check=True)
            os.remove(wav)
            dur = round(float(subprocess.check_output([
                'ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                '-of', 'csv=p=0', ogg]).decode().strip()), 2)
            entry = manifest.setdefault(k, {'who': l.get('who'), 'hi': l.get('hi'), 'en': l.get('en')})
            entry['d_' + lang] = dur
            print('ok', lang, k, text[:30], flush=True)
            return 1
        except urllib.error.HTTPError as e:
            if e.code == 429:
                ra = e.headers.get('Retry-After')
                delay = int(ra) if ra else min(60, delay * 2)
            elif e.code in (500, 503):
                delay = min(60, delay * 2)
            else:
                print('ERR', lang, k, e.code, e.read()[:120], flush=True); return 0
        except Exception as e:
            delay = min(60, delay * 2)
        await asyncio.sleep(delay)
    print('SKIP', lang, k, 'rate limited', flush=True)
    return 0

async def main():
    lines = json.load(open('public/voice/lines.json'))
    items = list(lines.items())
    if LIMIT: items = items[:LIMIT]
    jobs = [generate(k, l, lang) for k, l in items for lang in ('hi', 'en')]
    sem = asyncio.Semaphore(4)
    async def bounded(job):
        async with sem: return await job
    done = await asyncio.gather(*(bounded(j) for j in jobs))
    json.dump(manifest, open(MANIFEST, 'w'), ensure_ascii=False, indent=1)
    print('generated', sum(done), 'clips of', len(jobs), flush=True)

asyncio.run(main())
