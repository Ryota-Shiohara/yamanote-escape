import type {Profile} from "../../../functions/src/profiles";
export type Side={logPoints?:number;name:string;mine:boolean;hunter:boolean;area?:string};
type Entry={teamIndex:number;pending:boolean;points:number};
export type Card=Profile & {hunter:boolean;points:number;count:number;rank:number;total:number;area?:string};
export function standings(teams:Side[],profiles:Profile[]|undefined,entries:Entry[]):Card[]{
  const scores=teams.map((t,i)=>{
    const approved=entries.filter(e=>!e.pending && e.teamIndex===i);
    const points=approved.reduce((n,e)=>n+e.points,t.logPoints??0),count=approved.length;
    const profile=profiles?.[i];
    const captured=profile?.captured??(t.hunter && profile && !profile.initialHunter?{points,count}:undefined);
    return {...t,photo:profile?.photo??null,members:profile?.members??[],initialHunter:profile?.initialHunter??t.hunter,captured,
      points,count,...captured};
  });
  const runners=scores.filter(t=>!t.hunter);
  return scores.map(t=>({...t,total:runners.length,rank:t.hunter?0:1+runners.filter(r=>r.points>t.points).length}));
}
