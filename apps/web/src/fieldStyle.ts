import type {StyleSpecification} from "maplibre-gl";

// 背景に施設記号・標高・注記を載せない。駅、路線、チームはアプリ側で重ねる。
export function fieldStyle(boundary:number[][]):StyleSpecification {
  const major=["in","rdCtg",0,1,3] as const;
  return {
    version:8,
    sources:{
      gsi:{
        type:"vector",minzoom:4,maxzoom:16,
        tiles:["https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/{z}/{x}/{y}.pbf"],
        attribution:'<a href="https://maps.gsi.go.jp/vector/" target="_blank" rel="noopener">国土地理院 ベクトルタイルを加工</a>',
      },
      loop:{type:"geojson",attribution:'<a href="https://nlftp.mlit.go.jp/ksj/" target="_blank" rel="noopener">国土数値情報（鉄道2024年・行政区域2025年）を加工</a>', tolerance:0,data:{type:"LineString",coordinates:boundary}},
      outside:{type:"geojson",tolerance:0,data:{type:"Polygon",coordinates:[
        [[-179,-85],[179,-85],[179,85],[-179,85],[-179,-85]],boundary,
      ]}},
    },
    layers:[
      {id:"land",type:"background",paint:{"background-color":"#e8edf1"}},
      {id:"water",type:"fill",source:"gsi","source-layer":"waterarea",paint:{"fill-color":"#b2d4e8"}},
      {id:"river",type:"line",source:"gsi","source-layer":"river",paint:{"line-color":"#b2d4e8","line-width":2}},
      {id:"buildings",type:"fill",source:"gsi","source-layer":"building",minzoom:15,
        filter:["==",["geometry-type"],"Polygon"],
        paint:{"fill-color":"#9cacc0","fill-opacity":["interpolate",["linear"],["zoom"],15,0,16,0.44,17,0.58]}},
      {id:"streets",type:"line",source:"gsi","source-layer":"road",minzoom:12,
        paint:{"line-color":"#fff","line-opacity":["interpolate",["linear"],["zoom"],12,0,14,0.9],
          "line-width":["interpolate",["linear"],["zoom"],12,0.6,14,1.6,17,6]}},
      {id:"arterial-edge",type:"line",source:"gsi","source-layer":"road",filter:[...major],
        paint:{"line-color":"#cbd5de","line-width":["interpolate",["linear"],["zoom"],10,1.6,14,5,17,13]}},
      {id:"arterial",type:"line",source:"gsi","source-layer":"road",filter:[...major],
        paint:{"line-color":"#fff","line-width":["interpolate",["linear"],["zoom"],10,0.9,14,3.4,17,11]}},
      {id:"outside",type:"fill",source:"outside",paint:{"fill-color":"#cfd8e1","fill-antialias":false}},
      {id:"edge",type:"line",source:"loop",paint:{"line-color":"#fff","line-width":7}},
      {id:"rail",type:"line",source:"loop",paint:{"line-color":"#134bde","line-width":3.5}},
    ],
  };
}
