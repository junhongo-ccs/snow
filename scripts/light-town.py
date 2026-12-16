# Makes the light town: each leaf tile with its texture shrunk and its batch table (the buildings'
# attributes, unused) left out, under one flat tileset.json. 
# python scripts/light-town.py <raw folder> public/town-lite 512 80   (needs Pillow)
import io, json, math, os, struct, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
raw, out, size, quality = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])

def pad(b, n, c): return b + c * (-len(b) % n)

def lighten_glb(g):
    jl = struct.unpack('<I', g[12:16])[0]
    j = json.loads(g[20:20 + jl]); start = 20 + jl + 8
    images = {im['bufferView']: im for im in j.get('images', [])}
    body = b''
    for i, v in enumerate(j['bufferViews']):
        o = start + v.get('byteOffset', 0); d = g[o:o + v['byteLength']]
        if i in images:
            p = Image.open(io.BytesIO(d)); s = size / max(p.size)
            if s < 1: p = p.resize([max(1, round(x * s)) for x in p.size], Image.LANCZOS)
            if p.mode == 'RGBA' and p.getchannel('A').getextrema() == (255, 255): p = p.convert('RGB')
            b = io.BytesIO(); p.save(b, 'WEBP', quality=quality, method=6); d = b.getvalue()
            images[i]['mimeType'] = 'image/webp'
        body = pad(body, 8, b'\0'); v['byteOffset'] = len(body); v['byteLength'] = len(d); body += d
    body = pad(body, 8, b'\0'); j['buffers'] = [{'byteLength': len(body)}]
    js = pad(json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(), 4, b' ')
    js += b' ' * (-(20 + len(js) + 8) % 8)
    n = 12 + 8 + len(js) + 8 + len(body)
    return struct.pack('<4sII', b'glTF', 2, n) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(body), b'BIN\0') + body

for name in ('buildings', 'bridges'):
    info = json.load(open(os.path.join(raw, name, 'leaves.json'), encoding='utf-8')); d = os.path.join(out, name); os.makedirs(d, exist_ok=True)
    kids, total = [], 0
    for l in info['leaves']:
        b = open(os.path.join(raw, name, l['file']), 'rb').read()
        if b[:4] == b'b3dm':
            fj, fb, bj, bb = struct.unpack('<4I', b[12:28]); feature = b[28:28 + fj + fb]
            g = lighten_glb(b[28 + fj + fb + bj + bb:]); tail = -(28 + len(feature) + len(g)) % 8
            assert (28 + fj + fb) % 4 == 0
            b = struct.pack('<4s6I', b'b3dm', 1, 28 + len(feature) + len(g) + tail, fj, fb, 0, 0) + feature + g + b'\0' * tail
        else: b = lighten_glb(b)
        open(os.path.join(d, l['file']), 'wb').write(b); total += len(b)
        kids.append({'boundingVolume': {'region': l['region']}, 'geometricError': 0, 'content': {'uri': l['file']}})
    r = [k['boundingVolume']['region'] for k in kids]
    region = [min(x[0] for x in r), min(x[1] for x in r), max(x[2] for x in r), max(x[3] for x in r), min(x[4] for x in r), max(x[5] for x in r)]
    json.dump({'asset': info['asset'], 'geometricError': 1000, 'root': {'boundingVolume': {'region': region}, 'geometricError': 1000, 'refine': 'ADD', 'children': kids}}, open(os.path.join(d, 'tileset.json'), 'w'), separators=(',', ':'))
    print(name, len(kids), 'tiles', round(total / 1e6, 1), 'MB')
