"""国土数値情報 N02-24 からデモと交通機関で共用する駅・路線を抽出。"""
import json
import re
import sys
import zipfile
from pathlib import Path
from shapely.geometry import Polygon, shape

source = Path("functions/src/fieldData.ts").read_text()
field = Polygon(json.loads(re.search(r"export const boundary:.*?=(.*);", source)[1]))
extent = field.buffer(.001)
operators = {"東京地下鉄": "東京メトロ", "東京都": "都営地下鉄", "東日本旅客鉄道": "JR"}
loop = re.search('export const stations = "(.*?)"', Path("functions/src/stations.ts").read_text(encoding="utf-8"))[1].split()


def features(kind):
    with zipfile.ZipFile(sys.argv[1]) as z:
        for f in json.loads(z.read(f"UTF-8/N02-24_{kind}.geojson"))["features"]:
            p = f["properties"]
            op = operators.get(p["N02_004"])
            line = p["N02_003"]
            if not op or (op == "都営地下鉄" and "号線" not in line):
                continue
            if op == "JR" and line not in ("山手線", "東北線", "東海道線", "中央線", "総武線"):
                continue
            yield op, re.sub(r"^\d+号線", "", line), p, shape(f["geometry"])


def xy(pt):
    return [round(v, 6) for v in pt[:2]]


stations = {}
yamanote = {}
paths = {}
for op, line, p, geom in features("Station"):
    name = p["N02_005"].replace("市ヶ谷", "市ケ谷").replace("霞ヶ関", "霞ケ関")
    if not geom.intersects(extent) and name not in loop:
        continue
    if op == "JR" and line not in ("中央線", "総武線"):
        if name in loop:
            mid = geom.interpolate(.5, normalized=True)
            if name not in yamanote or field.boundary.distance(mid) < field.boundary.distance(yamanote[name]):
                yamanote[name] = mid
        continue
    point = geom.interpolate(.5, normalized=True)
    if line == "総武線" and name == "東京":
        continue
    row = stations.setdefault(name, [xy(point.coords[0]), [], False])
    if field.covers(point) and not row[2]:
        row[0], row[2] = xy(point.coords[0]), True
    label = op + " " + line
    if label not in row[1]:
        row[1].append(label)

for op, line, p, geom in features("RailroadSection"):
    if op == "JR" and line not in ("中央線", "総武線"):
        continue
    if not geom.intersects(extent):
        continue
    clipped = geom.intersection(extent)
    for g in getattr(clipped, "geoms", [clipped]):
        if g.geom_type == "LineString" and g.length > .00002:
            paths.setdefault(op + " " + line, []).append([xy(pt) for pt in g.simplify(.00007).coords])

assert sum(k.startswith("東京メトロ") for k in paths) == 9
assert sum(k.startswith("都営地下鉄") for k in paths) == 4
print("// 国土数値情報（鉄道2024年）を加工。再生成は docs/design/field.md 参照。")
assert set(loop) == set(yamanote)
print("export const loop:number[][]=" + json.dumps([xy(yamanote[n].coords[0]) for n in loop + loop[:1]]) + ";")
for key, data, kind in [("interchanges", stations, "[number[],string[],boolean]"), ("sections", paths, "number[][][]")]:
    print("export const " + key + ":Record<string," + kind + ">={")
    for name, value in sorted(data.items()):
        print("  " + json.dumps(name, ensure_ascii=False) + ":" + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ",")
    print("};")
