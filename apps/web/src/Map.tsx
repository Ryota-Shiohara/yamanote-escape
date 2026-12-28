// 駅の順序をもとに描いた模式図。現在地や参加者の測位結果は使わない。
const stations = [
  [478,343,"東京",18,7], [471,381], [461,424,"新橋",18,7], [457,458],
  [430,493], [420,535], [395,577,"品川",17,15], [344,602], [303,577], [265,543,"目黒",-19,7],
  [213,497], [166,449,"渋谷",-19,8], [158,390], [171,337],
  [163,297,"新宿",-20,7], [172,253], [163,208], [183,168], [211,124,"池袋",-20,4],
  [265,107], [302,99], [352,76,"駒込",0,-21], [397,93], [446,120],
  [470,156,"日暮里",18,6], [481,188], [480,223,"上野",19,7],
  [470,249], [475,278,"秋葉原",18,6], [480,310],
] as const;
const rail = stations.map(([x,y]) => [x,y].join(",")).join(" ");

export function MapArt({ field = false, mask = false, pins, boundary = true }: { mask?:boolean; boundary?:boolean; field?: boolean; pins?: import("./Field").Pin[] } = {}) {
  return <div className="map" aria-hidden="true">
    <svg viewBox="0 0 640 660" fill="none" overflow="visible">
      <defs>
        <pattern id="streets" width="98" height="106" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <path d="M0 0H98V106H0ZM22 0V106M48 0V106M78 0V106M0 14H78M22 31H98M0 58H98M0 86H98M34 31V58M62 58V86" stroke="white" strokeWidth="2.4"/>
          <path d="M0 41H48M0 72H22M48 96H98M89 0V31" stroke="white"/>
        </pattern>
        <pattern id="blocks" href="#streets" patternTransform="rotate(-18) scale(.74)"/>
        <pattern id="town" href="#streets" patternTransform="rotate(8) scale(1.15 .9)"/>
      </defs>
      <path fill="#e6ebf1" d="M-700-700H1400V1400H-700z"/>
      <path fill="url(#streets)" d="M-700-700H1400V1400H-700z"/>
      <path fill="url(#blocks)" d="M-700 548L171 211L244 209L470 348L670 173L1100 178V-700H-700ZM50 740L260 550L440 600L480 266L1000 5V1000H50Z"/>
      <path fill="url(#town)" d="M-390 184L105 207L273 420L212 508L-439 630ZM308 343L205 232L301 77L518 118L426 333Z"/>
      <g fill="#cedfd9" stroke="#fff" strokeWidth="3">
        <path d="M100 359l34-25 28 14-19 55-49-9zM177 325l12-20 44 11-18 31zM443 172l37 9-9 41-37-6zM31 108l-64-11 43 46 31 4zM276 165l28-34 15 39-30 22zM434 452l43 20 6-41-26-6zM271 398l20-36 54 26-35 45zM72 554l54-56 16 51-33 27zM574 56l50-57 23 28-25 44z"/>
        <path d="M336 314l41-27 41 20 17 42-23 43-37-6-40-29z" stroke="#b2cadf" strokeWidth="6"/>
      </g>
      <g stroke="#bdd6ec" strokeWidth="13">
        <path d="M-55-88Q219 88 346 26T571 109C599 164 624 159 585 222S565 308 584 334 569 392 533 423L533 514"/>
        <path strokeWidth="5" d="M-57 222Q59 263 140 204T311 228 440 271L564 270M539 311l64 83 94 27M682 330L536 485"/>
      </g>
      <path fill="#bdd6ec" d="M1400 399L643 447 582 486 563 461 525 473 504 443 478 482 501 526 469 535 452 511 439 542 465 576 428 599 447 656 399 763 517 990H1400Z"/>
      <path fill="#e6ebf1" d="M543 461l55-41 18 24-55 50zM532 522l42-28 36 54-43 30zM499 593l33-23 20 34-29 21zM611 482l58-32 34 51-57 36z"/>
      <g stroke="white" strokeWidth="5" strokeLinejoin="round">
        <path d="M-100 295L117 307 219 269 307 311 351 405 476 376 580 339 822 158M-80 417L91 452 170 449 276 355 331 328 423 257 521 222 788 185M-30 92L165 180 214 276 339 240 447 268 695 526M202-88L236 154 185 374 293 490 514 510M364-80L325 158 377 274 505 370 660 252M66 826L198 562 245 440 427 402 508 455M-100 715L120 608 303 557 419 535M479-92L458 104 433 292 460 401 392 720"/>
        <path d="M-114 278L60 193 97 61 244 32 349 32 500 48 639 194 685 292M-10 639Q223 685 351 711M249 748L302 460 200 422 210 341 303 200 521 65 688 31M105 734L100 467 38 337 46 270 231 202 363 222 437 190 487 11" strokeWidth="8"/>
      </g>
      <path d="M-160 320L162 297 275 271 319 286 411 264 475 278 705 277M478 343L642 307 750 320M166 449L28 573 -80 552M397 577L350 797M481 188L510-30M211 124L72 63 -51 64" stroke="#a8b6c6" strokeWidth="3" strokeDasharray="8 4"/>
      {(field || mask) && <path fill={mask?"#cfd8e1":"#7389ab"} fillOpacity={mask?1:0.29} fillRule="evenodd" d={`M-700-700H1400V1400H-700Z M${rail}Z`}/>}
      {boundary && <>
      <polygon points={rail} fill="#134bde" fillOpacity=".045" stroke="white" strokeWidth="15" strokeLinejoin="round"/>
      <polygon points={rail} stroke="#134bde" strokeWidth="8" strokeLinejoin="round"/>
      {stations.map(([x,y,label,dx,dy]) => <g key={x+"-"+y}>
        <circle cx={x} cy={y} r={label ? 8 : 4.5} stroke="#134bde" strokeWidth="3.5" fill="white"/>
        {label && <text x={x+dx} y={y+dy} textAnchor={dx<0?"end":dx?"start":"middle"} fill="#172235" stroke="white" strokeWidth="6" paintOrder="stroke" fontWeight="bold" fontSize="21">{label}</text>}
      </g>)}
      </>}
      {pins?.map(({position:p,point,hunter,selected,coarse},i)=>{
        const n = Math.floor(p);
        const coord = (k:0|1)=>point ? (k===0?320+(point[0]-139.735)*4100:330-(point[1]-35.68)*4100) : stations[n][k]+(stations[(n+1)%30][k]-stations[n][k])*(p-n);
        return <g key={i} transform={`translate(${coord(0)} ${coord(1)})`}>
          {coarse && <circle r="34" stroke="#111419" strokeWidth="3" strokeDasharray="5 4"/>}
          {selected && <circle r="28" stroke="#134bde" strokeWidth="4"/>}
          <rect x="-23" y="-23" width="46" height="46" rx={hunter?6:23} stroke="white" strokeWidth="4" fill={hunter?"#111419":"#134bde"}/>
          <text y="9" fontSize="28" fontWeight="bold" textAnchor="middle" fill="white">{i+1}</text>
        </g>;
      })}
      {!field && <>
      <path d="M248 381L288 349 262 313 311 285 348 296 387 230" stroke="#111419" strokeWidth="4" strokeDasharray="8 7" strokeLinejoin="round"/>
      <rect x="226" y="359" width="44" height="44" rx="9" stroke="white" strokeWidth="5" fill="#111419"/>
      <circle cx="387" cy="230" r="52" fill="#134bde" opacity=".12"/>
      <circle cx="387" cy="230" r="36" fill="#134bde" opacity=".2"/>
      <circle cx="387" cy="230" r="22" fill="#134bde" stroke="white" strokeWidth="5"/>
      <path d="M376 235l19-16-3 24-6-10z" fill="white"/>
      <text x="248" y="389" textAnchor="middle" fontWeight="bold" fontSize="22" fill="white">鬼</text>
      </>}
    </svg>
  </div>;
}
