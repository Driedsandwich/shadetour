"""Recompute sun or shade with other libraries and compare with sample.ts.

node scripts/crosscheck/sample.ts > points.json
python3 scripts/crosscheck/crosscheck.py points.json

Sun position comes from astral, building outlines and ray hits from shapely.
Both programs read data/area.json, so an error in the map data is not detected.
"""
import datetime as dt
import json
import math
import pathlib
import sys

from astral import Observer
from astral.sun import azimuth, elevation
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

LAT, LON = 40.7534, -73.9854
MX, MY = math.cos(math.radians(LAT)) * 111320, 111045


def metres(c):
    return (c[0] - LON) * MX, (c[1] - LAT) * MY


area = json.loads((pathlib.Path(__file__).parents[2] / "data/area.json").read_text())
buildings = []
for b in area["buildings"]:
    if not b.get("heightM"):
        continue
    for p in b["polygons"]:
        shape = Polygon([metres(c) for c in p["outer"]], [[metres(c) for c in r] for r in p.get("inner", p.get("holes", []))])
        buildings.append((shape if shape.is_valid else shape.buffer(0), b["heightM"]))
tree = STRtree([s for s, _ in buildings])
tallest = max(h for _, h in buildings)

differ = 0
for sample in json.load(open(sys.argv[1])):
    when = dt.datetime.fromisoformat(sample["time"].replace("Z", "+00:00"))
    where = Observer(LAT, LON)
    az = math.radians(azimuth(where, when))
    slope = math.tan(math.radians(elevation(where, when, with_refraction=False)))
    agree = 0
    for lon, lat, in_sun in sample["points"]:
        x, y = metres((lon, lat))
        reach = tallest / slope
        ray = LineString([(x, y), (x + reach * math.sin(az), y + reach * math.cos(az))])
        shaded = False
        for i in tree.query(ray):
            shape, height = buildings[i]
            hit = shape.intersection(ray)
            if not hit.is_empty and hit.distance(Point(x, y)) * slope < height:
                shaded = True
                break
        agree += shaded != in_sun
    total = len(sample["points"])
    differ += total - agree
    print(f"{sample['time']}  {agree} of {total} points agree")
sys.exit(1 if differ else 0)
