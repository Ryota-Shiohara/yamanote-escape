// ブラウザのメモリ内でだけ使用する仮想試合。通信・永続化の依存を持たない。
import {advance,current,record,type Game} from "./game";
import {formats,outside,type Format} from "./field";
import {visible,metres,pairState,policy,runnerGrid,type Feed} from "./visibility";
import {teamName,type Activity} from "./simulation";

export type Point=[number,number];
export const starts:Point[]=[
  [139.7301,35.686],[139.742,35.706],[139.73,35.665],[139.75,35.69],
  [139.714,35.697],[139.762,35.713],[139.735,35.641],
];
export const faults={ok:"正常",offline:"通信断",lost:"測位不能",empty:"電池切れ",inaccurate:"低精度",revoked:"同意撤回"};
type Device={joined:boolean;point:Point;fault:keyof typeof faults;feed:Feed};
export const kinds={start:"開始",pause:"停止・再開",capture:"捕獲・訂正",time:"残り時間",end:"終了",result:"結果",logup:"LOG UP受付",mission:"ミッション達成",vc:"VC入室"};
export class Solo {
  now=0;
  speed=1;
  auto=false;
  format:Format="group";
  fine=500;
  update=0;
  count=4;
  minutes=60;
  first=0;
  scheduled?:number;
  fixed=false;
  game?:Game;
  activity:Activity[]=[];
  sizes=starts.map(()=>2);
  devices:Device[][]=[];
  codes:string[]=[];
  generation=0;
  queue:{code:string;actor:number}[]=[];
  offline=false;
  log:string[]=[];
  enabled=new Set(Object.keys(kinds));
  onNotice?: (text:string,scannedAt?:number)=>void;
  sync=true;
  get running(){return this.game?.runningSince!=null;}
  get teams(){
    return this.devices.map((pair,i)=>({name:teamName(i),hunter:i===this.first || !!this.game?.caught.includes(i),
      members:pair.map((_,j)=>i+"-"+j)}));
  }
  constructor(){this.reset();this.start();}
  reset(){
    this.generation++;
    this.now=0;this.speed=1;this.fixed=false;this.scheduled=undefined;this.game=undefined;
    this.queue=[];this.offline=false;this.log=[];this.activity=[];
    this.devices=starts.slice(0,this.count).map(([x,y],i)=>Array.from({length:this.sizes[i]},(_,j)=>({
      joined:true,point:[x+j*.0001,y],fault:"ok",feed:{},
    })));
    this.codes=this.devices.map((_,i)=>"SOLO-"+this.generation+"-"+i);
  }
  note(text:string,kind?:keyof typeof kinds,scannedAt?:number){
    if(kind && !this.enabled.has(kind)) return;
    this.log.unshift("+"+this.now+"秒　"+text);
    this.log.length=Math.min(40,this.log.length);
    if(kind)this.onNotice?.(text,scannedAt);
  }
  get ready(){return this.devices.every(pair=>pair.every(d=>d.joined));}
  start(){
    if(this.game) return;
    this.scheduled=undefined;
    if(!this.ready) return;
    this.game=advance(undefined,this.teams,{command:"start",minutes:this.minutes},this.now*1000);
    this.sample();
    this.note("ゲーム開始","start");
  }
  control(command:"pause"|"resume"|"finish"){
    if(!this.game || this.game.end) return;
    this.game=advance(this.game,this.teams,{command},this.now*1000);
    if(command==="finish") this.result();
    else {
      if(command==="resume"){
        this.devices.flat().forEach(d=>d.feed={});
        this.sample();
      }
      this.note(command==="pause"?"一時停止":"再開","pause");
    }
  }
  result(){
    this.note("ゲーム終了","end");
    const n=this.teams.filter(t=>t.hunter).length;
    this.note("鬼 "+n+"組 ／ 逃走 "+(this.count-n)+"組","result");
  }
  step(seconds:number){
    const until=this.now+seconds;
    while(this.now<until && !this.game?.end){
      const delta=Math.min(5,until-this.now,(this.scheduled??Infinity)-this.now);
      this.now+=delta;
      if(this.scheduled && this.now>=this.scheduled){this.start();continue;}
      const g=this.game;
      if(!g || (!this.running && !this.fixed)) continue;
      const next=current(this.running?g:{...g,runningSince:(this.now-delta)*1000},this.now*1000);
      if(!this.running) next.runningSince=null;
      this.game=next;
      for(const m of [10,5,1]) if(g.remaining>m*60000 && next.remaining<=m*60000) this.note("残り"+m+"分","time");
      if(next.end){this.result();break;}
      if(!this.running) continue;
      if(this.auto) this.devices.forEach((pair,i)=>pair.forEach(d=>{
        const angle=this.now/150+i;
        d.point=[d.point[0]+Math.cos(angle)*delta*.00004,d.point[1]+Math.sin(angle)*delta*.00003];
      }));
      this.sample();
    }
  }
  sample(forceTeam=-1){
    if(!this.running) return;
    this.devices.forEach((pair,i)=>{
      for(const [j,d] of pair.entries()){
        if(d.fault==="revoked"){d.feed={};continue;}
        if(d.fault!=="ok" && d.fault!=="inaccurate") continue;
        const [longitude,latitude]=d.point;
        const s={longitude,latitude,accuracy:d.fault==="ok"?8+j:350,measuredAt:this.now,receivedAt:this.now};
        d.feed.latest=s;
        const slots=d.feed.slots??={};
        for(const sec of [10,15,30,45,60,120]){
          if(i===forceTeam || !slots[sec] || this.now-slots[sec].receivedAt>=(this.update||sec)) slots[sec]=s;
        }
      }
      const [a,b]=pair.map(d=>d.feed.latest);
      const apart=!this.teams[i].hunter && a && b && this.now-Math.min(a.measuredAt,b.measuredAt)<=policy.stale &&
        metres(a,b)>policy.minimumSeparation+(a.accuracy??500)+(b.accuracy??500);
      for(const d of pair) d.feed.separatedSince=apart?(d.feed.separatedSince??this.now):null;
    });
  }
  project(view:number,member=0){
    const teams=this.teams;
    const feeds=new Map<string,Feed>();
    const warnings:string[]=[];
    const viewer=teams[view]?.members[member]??"";
    if(!this.running) return {markers:[],warnings};
    if(view>=0 && this.devices[view][member]?.fault==="revoked")
      return {markers:[],warnings:["位置共有への同意を撤回中"]};
    teams.forEach((team,i)=>team.members.forEach((uid,j)=>{
      const feed=this.devices[i][j].feed;
      feeds.set(uid,feed);
      if(view>=0 && uid!==viewer) return;
      if(feed.latest && outside(feed.latest,this.now)) warnings.push(team.name+"-"+(j+1)+" 範囲外の可能性");
    }));
    teams.forEach((t,i)=>{
      if(view>=0 && view!==i) return;
      const state=pairState(t,feeds,this.now,0);
      if(state==="extended" || state==="warning") warnings.push(t.name+(state==="extended"?" 離脱補正中":" ペア離脱"));
    });
    // デモを繰り返して視点比較できるように抽選順を固定する。
    const markers=visible(teams,feeds,viewer,view<0,this.now,0,
      (team,epoch,extended)=>runnerGrid(this.fine,!!teams[view]?.hunter,team+epoch,extended),
      this.format,(team,epoch)=>formats[(team+epoch)%4]);
    return {markers,warnings};
  }
  scan(actor:number,code:string){
    const target=this.codes.indexOf(code);
    if(!this.running || !this.teams[actor]?.hunter || target<0 || this.teams[target].hunter){
      this.note("捕獲できません。進行状態・陣営・QRを確認してください");return false;
    }
    if(this.offline){
      if(!this.queue.some(q=>q.code===code)) this.queue.push({code,actor});
      this.note("圏外・捕獲を保留");return false;
    }
    return this.capture(target);
  }
  reconnect(){
    this.offline=false;
    for(const q of this.queue.splice(0)) this.scan(q.actor,q.code);
  }
  capture(target:number){
    if(!this.running || !this.teams[target] || this.teams[target].hunter) return false;
    this.game=advance(this.game,this.teams,{command:"capture",target},this.now*1000);
    this.note(teamName(target)+" 捕獲・鬼に転換","capture",Date.now());
    if(this.game.end) this.result();
    return true;
  }
  correct(target:number,reason:string){
    const g=this.game;
    if(!g || !g.caught.includes(target) || (g.end && g.end!=="all") || !reason.trim()) return;
    this.game=record({...g,end:undefined,caught:g.caught.filter(i=>i!==target)},"correct",target);
    this.codes[target]+="-R";
    this.note(teamName(target)+" 捕獲訂正","capture");
    this.note("運営記録　"+reason);
    this.sample();
  }
}
