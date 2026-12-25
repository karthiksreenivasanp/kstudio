import { DurableObject } from 'cloudflare:workers'

function result(value,status=200) {
  return Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
}

export default {
  async fetch(request,env) {
    const key=env.KSTUDIO_KEY
    if (!key || !/^[a-f0-9]{64}$/.test(key) || request.headers.get('Authorization')!=='Bearer '+key)
      return result({},401)
    const url=new URL(request.url)
    const match=/^\/alarm\/([0-9a-f]{32})$/.exec(url.pathname)
    if(!match||url.search)return result({},404)
    const timer=env.TIMERS.get(env.TIMERS.idFromName(match[1]))
    if(request.method==='PUT'){
      if(+request.headers.get('Content-Length')>80)return result({},413)
      const data=await request.json().catch(()=>null)
      const due=data?.due
      if(!Number.isSafeInteger(due)||Object.keys(data).length!==1||
         due*1000<Date.now()-86400000*366||due*1000>Date.now()+86400000*367)return result({},400)
      return result(await timer.arm(due))
    }
    if(request.method==='DELETE'){await timer.clear();return result({})}
    if(request.method!=='GET')return result({},405)
    const state=await timer.read()
    return result(state||{},state?200:404)
  }
}

export class SessionAlarm extends DurableObject {
  async arm(due){
    const item={due,ready:false}
    await this.ctx.storage.put('timer',item)
    await this.ctx.storage.setAlarm(Math.max(due*1000,Date.now()+100))
    return item
  }
  async read(){return await this.ctx.storage.get('timer')}
  async clear(){
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }
  async alarm(){
    const item=await this.read()
    if(!item)return
    const expire=item.due*1000+31*86400000
    if(Date.now()>=expire)return this.clear()
    if(Date.now()<item.due*1000)return this.ctx.storage.setAlarm(item.due*1000)
    await this.ctx.storage.put('timer',{due:item.due,ready:true})
    await this.ctx.storage.setAlarm(expire)
  }
}
