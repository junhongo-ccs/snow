# Keeps only a GLB's base color: drops its tangents and every UV set but the first, and its
# normal, metal-rough, occlusion and emissive maps, and makes it matte (metalness 0, roughness 1).
# The first step in lightening a model for the phone and the Quest (README, 3D モデル); the
# unused buffers are then dropped by glTF Transform's prune.
#   python -I scripts/glb-base-color-only.py in.glb out.glb
import json
import struct
import sys

src, dst = sys.argv[1], sys.argv[2]
data = open(src, 'rb').read()
json_length = struct.unpack('<I', data[12:16])[0]
gltf = json.loads(data[20:20 + json_length])
rest = data[20 + json_length:]  # the binary chunk, untouched

for material in gltf['materials']:
    for key in ('normalTexture', 'emissiveTexture', 'occlusionTexture', 'emissiveFactor'):
        material.pop(key, None)
    pbr = material.setdefault('pbrMetallicRoughness', {})
    pbr.pop('metallicRoughnessTexture', None)
    pbr.update(metallicFactor=0.0, roughnessFactor=1.0)
for mesh in gltf['meshes']:
    for primitive in mesh['primitives']:
        primitive['attributes'] = {k: v for k, v in primitive['attributes'].items() if k in ('POSITION', 'NORMAL', 'TEXCOORD_0')}

text = json.dumps(gltf, separators=(',', ':')).encode()
text += b' ' * ((4 - len(text) % 4) % 4)
header = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + len(rest))
open(dst, 'wb').write(header + struct.pack('<I4s', len(text), b'JSON') + text + rest)
