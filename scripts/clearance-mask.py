"""Make the virtual clearance's mask (M06): where the snow is taken away.

PLATEAU 渋谷区 2025's road model, LOD2 (vector tiles, z16), has the road's surface split into
roadway (車道部), roadway at junctions (車道交差部) and sidewalk (歩道部). This keeps the roadway at
ground level (not on viaducts, bridges or in tunnels), drops what is narrower than MIN_WIDTH (a
morphological opening with a disk of that diameter: narrow lanes stay buried, as they would in snow
country, where they are cleared last), and writes it as a grayscale PNG over the site's area
(src/data/site.ts), north up: 255 where the snow is cleared, 0 where it lies.

Run once, and again if the area or the rule changes (needs numpy and Pillow):

    python -I scripts/clearance-mask.py src/data/clearance-mask.png

The tiles are downloaded to a temporary folder, not kept. The result is a virtual scenario drawn on
the road's shape: no city's real clearing (spec F05).
"""

import math
import struct
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

# PLATEAU data catalog (https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets), 渋谷区
# 13113, 2025, tran (交通（道路）モデル), LOD2, MVT. z16 is its finest level.
TILES = ("https://assets.cms.plateau.reearth.io/assets/5d/acf25e-5ef2-454c-8b44-aaab5faeb3f9/"
         "13113_shibuya-ku_pref_2025_citygml_1_op_tran_mvt_lod2/{z}/{x}/{y}.mvt")
ZOOM = 16
# The site's area, [west, south, east, north] in degrees: SHIBUYA.area in src/data/site.ts.
AREA = (139.6961, 35.6559, 139.7049, 35.6631)
SIZE = 2048  # px a side: about 0.39 m a pixel over the area
ROADWAY = {"車道部", "車道交差部"}
OFF_GROUND = {"高架橋", "橋梁", "トンネル"}
MIN_WIDTH = 5.5  # m: roadway narrower than this stays under the snow
MIN_PIECE = 400  # m²: a piece of wide roadway smaller than this, on its own, stays too


# ─── a minimal vector-tile (protobuf) reader ─────────────────────────────────

def varint(buf, i):
    shift = result = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if b < 0x80:
            return result, i
        shift += 7


def fields(buf):
    """(field number, wire type, value) for each field of a message."""
    i = 0
    while i < len(buf):
        key, i = varint(buf, i)
        number, wire = key >> 3, key & 7
        if wire == 0:
            value, i = varint(buf, i)
        elif wire == 2:
            n, i = varint(buf, i)
            value, i = buf[i:i + n], i + n
        elif wire == 1:
            value, i = buf[i:i + 8], i + 8
        elif wire == 5:
            value, i = buf[i:i + 4], i + 4
        else:
            raise ValueError(f"wire type {wire}")
        yield number, wire, value


def packed(buf):
    out, i = [], 0
    while i < len(buf):
        v, i = varint(buf, i)
        out.append(v)
    return out


def zigzag(n):
    return (n >> 1) ^ -(n & 1)


def value(buf):
    for number, _, v in fields(buf):
        if number == 1:
            return v.decode("utf-8")
        if number == 2:
            return struct.unpack("<f", v)[0]
        if number == 3:
            return struct.unpack("<d", v)[0]
        if number in (4, 5):
            return v
        if number == 6:
            return zigzag(v)
        if number == 7:
            return bool(v)
    return None


def rings(geometry):
    """The geometry's rings, in tile units."""
    out, ring, x, y, i = [], [], 0, 0, 0
    while i < len(geometry):
        command, count = geometry[i] & 7, geometry[i] >> 3
        i += 1
        if command == 7:  # ClosePath
            out.append(ring)
            ring = []
            continue
        for _ in range(count):
            x += zigzag(geometry[i])
            y += zigzag(geometry[i + 1])
            i += 2
            if command == 1:  # MoveTo
                ring = [(x, y)]
            else:  # LineTo
                ring.append((x, y))
    return out


def layers(tile):
    """{layer name: (extent, [(properties, rings)])} for the tile's polygon features."""
    out = {}
    for number, _, layer in fields(tile):
        if number != 3:
            continue
        name, extent, keys, values, features = "", 4096, [], [], []
        for n, _, v in fields(layer):
            if n == 1:
                name = v.decode("utf-8")
            elif n == 2:
                features.append(v)
            elif n == 3:
                keys.append(v.decode("utf-8"))
            elif n == 4:
                values.append(value(v))
            elif n == 5:
                extent = v
        parsed = []
        for feature in features:
            tags, geometry, kind = [], [], 0
            for n, _, v in fields(feature):
                if n == 2:
                    tags = packed(v)
                elif n == 3:
                    kind = v
                elif n == 4:
                    geometry = packed(v)
            if kind != 3:  # polygons only
                continue
            props = {keys[tags[k]]: values[tags[k + 1]] for k in range(0, len(tags), 2)}
            parsed.append((props, rings(geometry)))
        out[name] = (extent, parsed)
    return out


# ─── the mask ────────────────────────────────────────────────────────────────

def tile_range():
    west, south, east, north = AREA
    n = 2 ** ZOOM
    tx = lambda lon: int((lon + 180) / 360 * n)
    ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return [(x, y) for x in range(tx(west), tx(east) + 1) for y in range(ty(north), ty(south) + 1)]


def to_pixel(x, y, u, v, extent):
    """A point in tile (x, y), in tile units (u, v), as a pixel of the mask."""
    n = 2 ** ZOOM
    lon = (x + u / extent) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + v / extent) / n))))
    west, south, east, north = AREA
    return (lon - west) / (east - west) * SIZE, (north - lat) / (north - south) * SIZE


def signed_area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def disk(mask, radius, grow):
    """The mask eroded (grow False) or dilated (grow True) by a disk of `radius` px."""
    r = int(math.ceil(radius))
    padded = np.pad(mask, r, constant_values=False)
    out = np.zeros_like(mask) if grow else np.ones_like(mask)
    h, w = mask.shape
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > radius * radius:
                continue
            shifted = padded[r + dy:r + dy + h, r + dx:r + dx + w]
            out = (out | shifted) if grow else (out & shifted)
    return out


def drop_small(mask, min_pixels):
    """The mask without its connected pieces smaller than `min_pixels` (4-connected), found by
    joining each row's runs to the runs they touch in the row above."""
    parent = []

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    runs = []  # (row, start, end, run id)
    above = []
    for y, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.astype(np.int8), [0]))))
        here = []
        for start, end in zip(edges[::2], edges[1::2]):
            run = len(parent)
            parent.append(run)
            for _, s, e, other in above:
                if s < end and start < e:
                    a, b = find(run), find(other)
                    if a != b:
                        parent[a] = b
            here.append((y, start, end, run))
        runs.extend(here)
        above = here
    size = {}
    for _, start, end, run in runs:
        root = find(run)
        size[root] = size.get(root, 0) + end - start
    out = mask.copy()
    for y, start, end, run in runs:
        if size[find(run)] < min_pixels:
            out[y, start:end] = False
    return out


def main(out_path):
    image = Image.new("L", (SIZE, SIZE), 0)
    draw = ImageDraw.Draw(image)
    count = holes = 0
    with tempfile.TemporaryDirectory() as folder:
        for x, y in tile_range():
            url = TILES.format(z=ZOOM, x=x, y=y)
            path = Path(folder) / f"{x}_{y}.mvt"
            urllib.request.urlretrieve(url, path)
            extent, features = layers(path.read_bytes()).get("TrafficArea", (4096, []))
            for props, polygon in features:
                if props.get("tran_function") not in ROADWAY:
                    continue
                if props.get("uro_RoadStructureAttribute_uro_sectionType") in OFF_GROUND:
                    continue
                # Exterior rings wind one way, holes the other (the first ring is an exterior).
                outer = signed_area(polygon[0]) > 0 if polygon else True
                holes += sum((signed_area(r) > 0) != outer for r in polygon)
                for ring in polygon:
                    points = [to_pixel(x, y, u, v, extent) for u, v in ring]
                    if len(points) >= 3:
                        draw.polygon(points, fill=255 if (signed_area(ring) > 0) == outer else 0)
                count += 1

    west, south, east, north = AREA
    meters_per_px = (north - south) * 110940 / SIZE
    roadway = np.array(image) > 127
    radius = MIN_WIDTH / 2 / meters_per_px
    wide = disk(disk(roadway, radius, grow=False), radius, grow=True) & roadway
    # The junctions of narrow lanes are a little wider than the lanes, and stay behind as spots.
    wide = drop_small(wide, MIN_PIECE / meters_per_px ** 2)
    Image.fromarray((wide * 255).astype(np.uint8)).save(out_path, optimize=True)
    print(f"{count} roadway polygons ({holes} holes), {meters_per_px:.2f} m/px, "
          f"{roadway.mean() * 100:.1f}% roadway, {wide.mean() * 100:.1f}% kept as wide -> {out_path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "src/data/clearance-mask.png")
