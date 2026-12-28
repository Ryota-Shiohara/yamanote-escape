import json,zipfile,sys
from shapely.geometry import box,shape,LineString
from shapely.ops import polygonize,unary_union
def load(path,file):
    with zipfile.ZipFile(path) as z:
        for f in json.loads(z.read(file))["features"]:
            yield f['properties'],shape(f['geometry'])
bounds=box(139.67,35.59,139.81,35.76)
rail=[g.intersection(bounds) for p,g in load(sys.argv[1],'UTF-8/N02-24_RailroadSection.geojson') if p['N02_003'] in ['山手線','東北線','東海道線','東北本線','東海道本線'] and g.intersects(bounds)]
# N02-24 の品川〜高輪ゲートウェイは駅を通る西側の線が北端で途切れる。
# 並行線を品川まで折り返さないよう、北端と東側の線を同緯度で接続。
end=(139.74330882735933,35.64250835079855)
rail.append(LineString([end,(139.746,end[1])]))
lines=unary_union(rail)
field=max(polygonize(lines),key=lambda g:g.area)
wards={}
for p,g in load(sys.argv[2],'N03-20250101_13.geojson'):
    if g.intersects(field):
        name=p['N03_004']
        wards.setdefault(name,[]).append(g.intersection(field))

# 駅の線形の中点を参照。乗換駅は最も近いホームの代表点を使う。
def xy(p):
    return [round(p[0],6),round(p[1],6)]
def ring(g):
    return [xy(p) for p in g.simplify(.000035).exterior.coords]
stations=[]
for p,g in load(sys.argv[1],'UTF-8/N02-24_Station.geojson'):
    if g.distance(field)<.001:
        stations.append([p['N02_005'],xy(g.interpolate(.5,normalized=True).coords[0])])
assert 0.006<field.area<0.0066 and len(wards)==12 and 100<len(stations)<400
def emit(key,data,kind):
    print('export const '+key+':'+kind+'='+json.dumps(data,separators=(',',':'),ensure_ascii=False)+';')
print('// 国土数値情報「鉄道」「行政区域」を加工。出典・再生成手順は docs/design/field.md を参照。')
emit('boundary',ring(field),'number[][]')
emit('platforms',stations,'[string,number[]][]')
districts={}
for name,parts in wards.items():
    area=unary_union(parts)
    polygons=[area] if area.geom_type=='Polygon' else area.geoms
    assert all(not poly.interiors for poly in polygons)
    districts[name]=[ring(poly) for poly in polygons if poly.area>1e-9]
emit('districts',districts,'Record<string,number[][][]>')
# 外接矩形の中心が区外になることがあるので、最大のポリゴン内の点を固定する。
anchors={}
for name,parts in wards.items():
    area=unary_union(parts)
    polygons=[area] if area.geom_type=='Polygon' else area.geoms
    anchors[name]=xy(max(polygons,key=lambda p:p.area).representative_point().coords[0])
emit('anchors',anchors,'Record<string,[number,number]>')
