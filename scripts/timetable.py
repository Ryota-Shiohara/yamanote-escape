"""公開GTFSをゲーム対象の駅間に絞る。実行例: python scripts/timetable.py rail-source.zip"""
import csv
import datetime as dt
import io
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "apps/web/src/railJourney.ts"
OUTPUT = ROOT / "apps/web/public/data/rail-timetable.json"
route_ids = {
    "JR 山手線": "JR-East.Yamanote", "JR 中央線快速": "JR-East.ChuoRapid",
    "JR 中央・総武線各駅停車": "JR-East.ChuoSobuLocal",
    **{f"東京メトロ {jp}線": f"TokyoMetro.{en}" for jp, en in [
        ("銀座", "Ginza"), ("丸ノ内", "Marunouchi"), ("日比谷", "Hibiya"),
        ("東西", "Tozai"), ("千代田", "Chiyoda"), ("有楽町", "Yurakucho"),
        ("半蔵門", "Hanzomon"), ("南北", "Namboku"), ("副都心", "Fukutoshin")]},
    **{f"都営地下鉄 {jp}線": f"Toei.{en}" for jp, en in [
        ("浅草", "Asakusa"), ("三田", "Mita"), ("新宿", "Shinjuku"), ("大江戸", "Oedo")]},
}
source = SOURCE.read_text(encoding="utf-8")
groups = re.findall(r'\{name:"([^"]+)",stations:"([^"]+)"\.split\(" "\)\}', source)
loop = re.search(r'export const stations = "([^"]+)"', (ROOT / "functions/src/stations.ts").read_text(encoding="utf-8"))[1].split()
groups.append(("JR 山手線", " ".join(loop + loop[:1])))
names = list(dict.fromkeys(name for _, stations in groups for name in stations.split()))
indices = {name: i for i, name in enumerate(names)}
allowed = {}
for line, stations in groups:
    stations = stations.split()
    edges = allowed.setdefault(route_ids[line], set())
    for a, b in zip(stations, stations[1:]):
        edges.update(((a, b), (b, a)))

with zipfile.ZipFile(sys.argv[1]) as archive:
    def rows(filename):
        return csv.DictReader(io.TextIOWrapper(archive.open(filename), encoding="utf-8-sig", newline=""))

    stops = {}
    for row in rows("stops.txt"):
        name = row["stop_name"].split(" ")[0].split("〈")[0].replace("ヶ", "ケ").replace("麴", "麹")
        # 駅名が「千駄ヶ谷」のような表記では元データと照合する。
        for candidate in (name, name.replace("ケ", "ヶ")):
            if candidate in indices:
                stops[row["stop_id"]] = candidate
                break
    services = list(rows("calendar.txt"))
    exceptions = list(rows("calendar_dates.txt"))
    trips = {}
    route_names = {value: key for key, value in route_ids.items()}
    for row in rows("trips.txt"):
        label = (row["trip_short_name"] + " " + row["trip_headsign"]).lower()
        # 東京フリーきっぷで追加料金が必要な便は候補にしない。
        paid = any(word in label for word in ("有料", "toll", "ライナー", "liner", "s-train", "特急"))
        if row["route_id"] in allowed and not paid:
            trips[row["trip_id"]] = (row["route_id"], row["service_id"])
    connections = []
    previous = {}
    trip_numbers = {}
    def seconds(value):
        h, m, s = map(int, value.split(":"))
        return h * 3600 + m * 60 + s
    for row in rows("stop_times.txt"):
        trip_id = row["trip_id"]
        if trip_id not in trips:
            continue
        route, service = trips[trip_id]
        name = stops.get(row["stop_id"])
        prev = previous.get(trip_id)
        if prev and int(row["stop_sequence"]) <= prev[2]:
            raise SystemExit("stop_times.txt の列車内の駅順が不正です")
        if prev and name and (prev[0], name) in allowed[route] and prev[1] and row["arrival_time"]:
            trip_number = trip_numbers.setdefault(trip_id, len(trip_numbers))
            connections.append([seconds(prev[1]), seconds(row["arrival_time"]), indices[prev[0]],
                                indices[name], route_names[route], trip_number, service,
                                prev[2], int(row["stop_sequence"])])
        previous[trip_id] = (name, row["departure_time"], int(row["stop_sequence"]))
    connections.sort()
    actual = {(c[4], names[c[2]], names[c[3]]) for c in connections}
    missing = [(route_names[route], a, b) for route, edges in allowed.items() for a, b in edges
               if (route_names[route], a, b) not in actual]
    if missing:
        raise SystemExit(f"時刻データがない対象駅間があります: {missing}")
    # 変換日時ではなく、配布元のファイル作成日時で鮮度を判定する。
    now = dt.datetime(*archive.getinfo("calendar.txt").date_time, tzinfo=dt.timezone.utc).isoformat(timespec="seconds")
    output = {"generatedAt": now, "stations": names, "calendar": services,
              "exceptions": exceptions, "connections": connections,
              "stopIds": stops, "sourceRoutes": route_ids}
    if not connections:
        raise SystemExit("利用可能な駅間データがありません")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(names)}駅、{len(connections)}駅間を生成: {OUTPUT}")
