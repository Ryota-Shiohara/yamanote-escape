const key='rehearsal'
if(location.hash){
 sessionStorage.setItem(key,location.hash.slice(1))
 history.replaceState(null,'','/')
}
export function logout(){sessionStorage.removeItem(key);location.reload()}
export async function roster(task,signal){
 const res=await fetch('/play',{method:'POST',headers:{Authorization:'Bearer '+sessionStorage.getItem(key),'Content-Type':'application/json'},body:JSON.stringify(task),signal})
 if(!res.ok)throw Error('login_required')
 const {now,body,error,point}=await res.json()
 window.simNow=Math.max(window.simNow||0,now)
 window.simPoint=point
 if(error)throw Error(error)
 return body
}
export async function demoCacheKey(){throw Error('対象外です')}
