"""Re-encode public/tex/*.jpg smaller without visible loss.
    python3 -P tools/models/recompress_tex.py [--dry]
Use -P: tools/models/inspect.py (a Blender helper) would otherwise shadow
Python's own `inspect` module and crash the import of PIL.
Same file names and pixel sizes, so no code changes. Normal maps keep full
chroma (4:4:4) at q95; colour/roughness maps use q88. A file is only replaced
when the new one is smaller and its PSNR vs the original is >= 34 dB (>= 38 dB
for normal maps); otherwise it is left alone. Measured on this set: 26.9 MB ->
about 14 MB. The originals are in git history if anything looks off.
"""
import io, os, sys
import numpy as np
from PIL import Image

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'tex')
DRY = '--dry' in sys.argv
before = after = kept = 0
for f in sorted(os.listdir(SRC)):
    if not f.lower().endswith(('.jpg', '.jpeg')):
        continue
    p = os.path.join(SRC, f)
    old = os.path.getsize(p)
    im = Image.open(p).convert('RGB')
    nor = '_nor' in f
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=95 if nor else 88, subsampling=0, optimize=True, progressive=True)
    new = buf.getbuffer().nbytes
    got = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert('RGB'), dtype=np.float32)
    mse = float(((np.asarray(im, dtype=np.float32) - got) ** 2).mean())
    psnr = 99.0 if mse == 0 else 10 * np.log10(255 * 255 / mse)
    ok = new < old and psnr >= (38 if nor else 34)
    before += old
    if ok:
        after += new
        if not DRY:
            open(p, 'wb').write(buf.getvalue())
    else:
        after += old
        kept += 1
        print('kept', f, 'new', new, 'old', old, 'psnr %.1f' % psnr)
print('total %.1f MB -> %.1f MB (%d files left unchanged)%s' % (before / 1048576, after / 1048576, kept, '  [dry run]' if DRY else ''))
