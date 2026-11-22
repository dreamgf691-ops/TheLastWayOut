#!/usr/bin/env python3
"""Build a funny Bhojpuri-flavoured test voice set for every scripted line.

HeyGen has no Bhojpuri locale, so the text is rewritten into Bhojpuri-style
Devanagari and spoken with language=hi. English lines get a comic
Bhojpuri-Hinglish makeover. Output is separate from the Sarvam and HeyGen sets.

Usage:
  export HEYGEN_API_KEY=sk_...
  python3 tools/make_voice_bhojpuri.py --manifest-only   # just write the text
  python3 tools/make_voice_bhojpuri.py --limit 20        # quick test
  python3 tools/make_voice_bhojpuri.py                   # all lines (resumable)
"""
import asyncio, json, os, re, subprocess, sys, urllib.request, urllib.error
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
KEY = os.environ.get('HEYGEN_API_KEY')
LIMIT = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
MANIFEST_ONLY = '--manifest-only' in sys.argv
API = 'https://api.heygen.com/v3/models/audio/tts'
VOICE = os.environ.get('HEYGEN_VOICE_ID', '80b17a1be1594e578b92c0ddf4a37fc8')  # Lewis (fallback)
# Distinct HeyGen public voices per character. Women get female voices; the
# narrator/Awaaz gets a lower female voice for the horror beats.
VOICES = {
    'Nishan':  ('9252544abbc04ed48ecb2e7394cdf5f3', '4270665fc47f44aa989c093bb3dc2b99'),  # Braith / Janet
    'Nishant': ('c30ecab014cb4a8d816d07f6b2b625c8', '31001ed1e3e54c79a88458cb03ca123a'),  # Brodie / Leanne
    'Chacha':  ('b5c5b28db1ea408abc7d851202983bdb', 'b5c5b28db1ea408abc7d851202983bdb'),  # Roderic
    'Uncle':   ('b5c5b28db1ea408abc7d851202983bdb', 'b5c5b28db1ea408abc7d851202983bdb'),
    'Papa':    ('80b17a1be1594e578b92c0ddf4a37fc8', '80b17a1be1594e578b92c0ddf4a37fc8'),
    'Mummy':   ('e0f19302aa394eea8090b45ba677fcbc', 'e0f19302aa394eea8090b45ba677fcbc'),  # Tarni
    'Beti':    ('f264d09b4320461b9873abbe9283b505', 'f264d09b4320461b9873abbe9283b505'),  # Prudence
    'Daughter':('f264d09b4320461b9873abbe9283b505', 'f264d09b4320461b9873abbe9283b505'),
    'Awaaz':   ('84bc506c91674034aa1d32e22903f627', '84bc506c91674034aa1d32e22903f627'),  # Deirdre
    'Chaiwala':('80b17a1be1594e578b92c0ddf4a37fc8', '80b17a1be1594e578b92c0ddf4a37fc8'),
}
FEMALE = {'Mummy', 'Beti', 'Daughter', 'Awaaz'}

def voice_for(who, lang):
    if os.environ.get('HEYGEN_VOICE_ID'): return VOICE
    pair = VOICES.get(who)
    if not pair: return VOICE
    return pair[1] if (lang == 'en' and who in FEMALE) else pair[0]

# Hinglish -> Devanagari, using the same lexicon as the original voice scripts.
lex = {}
for tok in open('tools/lexicon.txt', encoding='utf8').read().split():
    a, b = tok.split('='); lex[a] = b

def to_dev(t):
    return re.sub(r'[A-Za-z]+', lambda m: lex.get(m.group(0).lower(), m.group(0).lower()), t)

# Bhojpuri-flavoured substitutions for the Devanagari text. Short words use
# Devanagari word boundaries so "हम" cannot corrupt "हम्म" etc.
HI = [
    ('हैं', 'हऽ'), ('है', 'हऽ'), ('हूँ', 'हऽ'), ('हूं', 'हऽ'),
    ('क्या', 'का'), ('कहाँ', 'कँहा'), ('कहां', 'कँहा'), ('क्यों', 'काँहे'),
    ('नहीं', 'ना'), ('चलो', 'चलऽ'), ('जाओ', 'जाऽ'), ('आओ', 'आऽ'),
    ('करो', 'करऽ'), ('करना', 'करऽ'), ('देखो', 'देखऽ'), ('सुनो', 'सुनऽ'),
    ('यहाँ', 'इँहा'), ('वहाँ', 'ऊँहा'), ('अभी', 'अखन'), ('अब', 'अखन'),
    ('बहुत', 'भारी'), ('अच्छा', 'बढ़िया'), ('ठीक', 'ठीक-ठाक'),
    ('बात', 'बानी'), ('बातें', 'बानियाँ'), ('बोला', 'कहलऽ'), ('बोलो', 'बोलऽ'),
    ('रुपये', 'रुपया'), ('पैसे', 'पैसा'), ('भाई', 'भैया'),
]
WORD_HI = [('हम', 'हमनी'), ('तुम', 'तू'), ('आप', 'राजा'),
           ('बेटा', 'बबुआ'), ('बेटी', 'बेटी रानी'), ('माँ', 'माई'), ('माता', 'माई')]

def wsub(t, a, b):
    return re.sub(r'(?<![\u0900-\u097F])' + re.escape(a) + r'(?![\u0900-\u097F])', b, t)

FUN_HI = [' बानी करऽ!', ' मज़ा आ गइल!', ' अरे वाह राजा!', ' चलऽ आगे, देखऽ का होई!', ' हँसी-मज़ाक चलऽ babua!']
PREFIX_HI = {
    'Nishan': ['सुनऽ भैया, ', 'बानी सुनऽ, ', 'अरे राजा, '],
    'Nishant': ['अरे babua, ', 'भैया कहऽ, ', 'सुनऽ भैया, '],
    'Chacha': ['अरे बबुआ, ', 'सुनऽ राजा, '],
    'Uncle': ['अरे बबुआ, ', 'सुनऽ राजा, '],
    'Mummy': ['बेटा सुनऽ, ', 'अरे babua, '],
    'Beti': ['पिताजी सुनऽ, ', 'babua रानी, '],
    'Awaaz': ['सुनऽ... ', 'अरे babua... '],
}
FUN_EN = [' bani kar, babua!', ' arre wah raja!', ' aur chai garam!', ' scene bana diya raja!', ' full masala, bhaiya!']
PREFIX_EN = {
    'Nishan': ['Bani suno bhaiya, ', 'Sun raja, '],
    'Nishant': ['Are babua, ', 'Bhaiya bolo, '],
    'Chacha': ['Are babua, ', 'Suno raja, '],
    'Uncle': ['Are babua, ', 'Suno raja, '],
    'Mummy': ['Beta suno, ', 'Are babua, '],
    'Beti': ['Pitaji suno, ', 'Babua rani, '],
    'Awaaz': ['SunO... ', 'Are babua... '],
}

def bhojpuri_hi(text, idx, who):
    t = re.sub(r'\([^)]*\)\s*', '', text).replace('’', "'")
    t = to_dev(t)
    for a, b in HI: t = t.replace(a, b)
    for a, b in WORD_HI: t = wsub(t, a, b)
    t = t.replace('...', '…').replace('—', ', ')
    opts = PREFIX_HI.get(who, ['सुनऽ, ', 'अरे राजा, '])
    return (opts[idx % len(opts)] + t + FUN_HI[idx % len(FUN_HI)]).strip()

def bhojpuri_en(text, idx, who):
    t = re.sub(r'\([^)]*\)\s*', '', text).replace('’', "'").replace('—', ', ').replace('...', '…')
    words = {
        'you': 'bhaiya', 'You': 'Bhaiya', 'we': 'hamni', 'We': 'Hamni',
        'is': 'ha', 'are': 'ha', 'do not': 'mat', "don't": 'mat', 'come': 'aao',
        'Come': 'Aao', 'good': 'baddhiya', 'fine': 'theek-thaak', 'friend': 'yaar raja',
        'brother': 'bhaiya', 'uncle': 'chacha raja', 'run': 'bhaag raja',
    }
    words.update({'talk': 'bani kar', 'say': 'bani kar', 'son': 'babua', 'daughter': 'babua rani',
                  'money': 'paisa', 'village': 'gaon', 'forest': 'jungle', 'home': 'ghar'})
    for a, b in words.items(): t = re.sub(r'\b' + re.escape(a) + r'\b', b, t)
    opts = PREFIX_EN.get(who, ['Sun raja, ', 'Are babua, '])
    return (opts[idx % len(opts)] + t + FUN_EN[idx % len(FUN_EN)]).strip()

BASE = json.load(open('public/voice/lines.json'))
OUT = 'public/voice/bhojpuri'
for lang in ('hi', 'en'): os.makedirs(f'{OUT}/{lang}', exist_ok=True)
MP = f'{OUT}/lines.json'
manifest = json.load(open(MP)) if os.path.exists(MP) else {}
items = list(BASE.items())
if LIMIT: items = items[:LIMIT]

for i, (k, l) in enumerate(items):
    who = l.get('who', '')
    manifest.setdefault(k, {
        'who': who,
        'hi': bhojpuri_hi(l.get('hi', ''), i, who),
        'en': bhojpuri_en(l.get('en', ''), i, who),
        'src': 'bhojpuri-fun',
    })
json.dump(manifest, open(MP, 'w'), ensure_ascii=False, indent=1)
print('manifest written', len(manifest), flush=True)
if MANIFEST_ONLY: sys.exit(0)
if not KEY: print('HEYGEN_API_KEY not set; manifest only'); sys.exit(0)

async def one(k, l, lang):
    ogg = f'{OUT}/{lang}/{k}.ogg'
    if os.path.exists(ogg) and manifest[k].get('d_' + lang): return 0
    text = l[lang].strip(' ,.…')
    if not text: return 0
    body = json.dumps({'model': 'heygen-voice-1-turbo-free', 'voice_id': voice_for(l.get('who', ''), lang),
                       'text': text[:10000], 'language': 'hi', 'expressiveness_boost': 0.9}).encode()
    delay = 2
    for attempt in range(8):
        try:
            req = urllib.request.Request(API, data=body, headers={'X-Api-Key': KEY, 'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=120) as r: data = json.loads(r.read())
            wav = f'/tmp/opencode/bhojpuri-{k}-{lang}.wav'
            urllib.request.urlretrieve(data['data']['audio_url'], wav)
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ar', '44100',
                            '-c:a', 'libvorbis', '-q:a', '5', ogg], check=True)
            os.remove(wav)
            dur = round(float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
                'format=duration', '-of', 'csv=p=0', ogg]).decode().strip()), 2)
            manifest[k]['d_' + lang] = dur
            print('ok', lang, k, text[:32], flush=True)
            return 1
        except urllib.error.HTTPError as e:
            if e.code == 429:
                ra = e.headers.get('Retry-After'); delay = int(ra) if ra else min(60, delay * 2)
            elif e.code in (500, 503): delay = min(60, delay * 2)
            else: print('ERR', lang, k, e.code, e.read()[:100], flush=True); return 0
        except Exception: delay = min(60, delay * 2)
        await asyncio.sleep(delay)
    print('SKIP', lang, k, flush=True)
    return 0

async def main():
    jobs = [one(k, l, lang) for k, l in items for lang in ('hi', 'en')]
    sem = asyncio.Semaphore(4)
    async def bounded(j):
        async with sem: return await j
    done = await asyncio.gather(*(bounded(j) for j in jobs))
    json.dump(manifest, open(MP, 'w'), ensure_ascii=False, indent=1)
    print('generated', sum(done), 'of', len(jobs), flush=True)
asyncio.run(main())
