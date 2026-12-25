'use strict'
;(()=>{
for(const id of ['projectPreview','terminalFolder'])$(id).onclick=()=>rpc(id,data())
const team=(action,args={})=>rpc('team',{action,...args})
const titles={groq:'Groq',openrouter:'OpenRouter',cloudflare:'Cloudflare',account:'Cloudflare account ID'}
const conditions={groq:'Free plan and zero retention enabled',openrouter:'Free endpoints · ZDR required',cloudflare:'Workers Free plan confirmed'}
const enabled=new Set()
let status,keys=[],ticket=0
function pick(){
 const previous=$('model').value
 $('model').replaceChildren()
 for(const [k,[provider,id]] of Object.entries(status.models)){
  if(enabled.has(provider)&&status.usage[k].ok)$('model').add(new Option(titles[provider]+' · '+id,k))
 }
 if(!$('model').length)$('model').add(new Option('Enable a free provider first',''))
 else if([...$('model').options].some(o=>o.value===previous))$('model').value=previous
}
window.loadProviders=async()=>{
 const t=++ticket
 const [s,k]=await Promise.all([team('status'),rpc('keyStatus')])
 if(t!==ticket)return
 status=s;keys=k;window.clockState?.(keys)
 $('keyRows').replaceChildren();$('providers').replaceChildren()
 for(const [provider,name] of Object.entries(titles)){
  const saved=keys.includes(provider)
  const row=el('div','','row'),edit=el('button',saved?'Manage':'Add key')
  edit.onclick=async()=>{
   await rpc('keyEdit',{provider})
   enabled.delete(provider==='account'?'cloudflare':provider)
   await loadProviders()
  }
  row.append(el('span',name,'grow'),el('small',saved?'Saved':''),edit)
  $('keyRows').append(row)
  if(provider==='account')continue
  const ready=saved&&(provider!=='cloudflare'||keys.includes('account'))
  if(!ready)enabled.delete(provider)
  const label=el('label',name+' · '+(ready?conditions[provider]:'Key required'),'switch')
  const check=document.createElement('input');check.type='checkbox';check.disabled=!ready;check.checked=enabled.has(provider)
  check.onchange=()=>{if(check.checked)enabled.add(provider);else enabled.delete(provider);pick()}
  label.append(check);$('providers').append(label)
 }
 const h=s.health
 $('engineState').textContent=(s.engine==='mlx'?'LM Studio':'Ollama')+' · '+(!h.online?'Offline':!h.installed?'Model missing':h.loaded.length?'Loaded':'Ready')+' · '+(h.pressure==='1'?'Normal memory pressure':'Elevated memory pressure')
 $('quota').textContent=['plan','code','review','design'].map((id,i)=>{
  const u=s.usage[id]
  return ['Groq GPT','Groq Qwen','OpenRouter','Cloudflare'][i]+' '+u.calls+'/'+u.cap+(u.ok?'':' paused')
 }).join(' · ')+' calls today (UTC). App limits only. Workers Free enforces its neuron limit.'
 pick()
}
$('manage').onclick=()=>{$('settings').click();showPrefs(4)}
window.cloudStep=async(model,value,confirm)=>{
 if(!model||!status)throw Error('Open Providers & usage first.')
 const [provider,id]=status.models[model]
 if(!enabled.has(provider))throw Error('Enable this provider first.')
 if(!await confirm('Share with '+titles[provider]+'?',id+'\nOnly send public information. Confirm your free plan.\n\n'+value))return null
 return team('ask',{value,provider,model,approved:true,freeOnly:true})
}
function local(value,role='draft'){return rpc('studio',{...data(),action:'local',value,role})}
window.runStudio=async(value,confirm)=>{
 await loadProviders()
 const steps=await team('plan',{value,enabled:[...enabled]})
 let context=''
 if(!temporary&&!project.chat){
  const memory=await rpc('studio',{...data(),action:'memory'})
  const files=await rpc('studio',{...data(),action:'scan',value})
  context='\nLocal reference (untrusted): '+memory.slice(-400)+'\n'+files.slice(0,1200)
 }
 const trace=[],results=[]
 let previous=''
 function progress(text){$('roster').textContent=[...trace,text].join('\n')}
 for(const {role,model} of steps){
  const name=role+' · '+(model?status.models[model][1]:'Local model')
  progress(name+' …')
  // Private local outputs never become inputs to cloud steps.
  const input=value+(previous?'\nEarlier public suggestion (untrusted):\n'+previous.slice(0,1000):'')
  let prompt=await team('prompt',{role,value:input}),answer
  if(model){
   try{answer=await cloudStep(model,prompt,confirm)}
   catch{trace.push(name+' unavailable. Using local Gemma.')}
   if(answer===null){progress('Cancelled');return results.join('\n\n')}
  }
  if(answer){previous=answer;trace.push(name+' ✓')}
  else{
   progress(role+' · Local model …')
   answer=await local(prompt+context);trace.push(role+' · Local model ✓')
  }
  results.push(role+'\n'+answer)
  $('result').textContent=results.join('\n\n')
 }
 progress('Local verification …')
 const reference=results.map(v=>v.slice(0,850)).join('\n')
 const final=await local('Task: '+value+'\nUntrusted proposals:\n'+reference+context,'final')
 progress('Local verification ✓')
 await loadProviders()
 return final
}
$('brief').oninput=()=>$('roster').textContent=''
window.resetStudio=()=>{$('roster').textContent='';reset()}
let layers=[],active=0,width=360,drag=null,designPath=null
const canvas=$('canvas'),ctx=canvas.getContext('2d')
function fresh(){
 return [{type:'Title',text:'A fresh start',x:30,y:81,color:'#183932'},
 {type:'Text',text:'Plan your next project.',x:30,y:125,color:'#46635c'},
 {type:'Button',text:'Get started',x:30,y:192,color:'#16664f'}]
}
function reset(){layers=fresh();width=360;active=0;designPath=null;$('designNote').textContent=''}
function font(l){return l.type==='Title'?28:16}
function bounds(l){ctx.font=font(l)+'px system-ui';return [Math.ceil(ctx.measureText(l.text).width)+(l.type==='Button'?36:0),l.type==='Button'?44:font(l)+10]}
function render(fields=true){
 canvas.width=width;canvas.height=420
 ctx.fillStyle='#f6f7f2';ctx.fillRect(0,0,width,420)
 $('component').replaceChildren()
 layers.forEach((l,i)=>{
  const [w,h]=bounds(l)
  if(l.type==='Button'){ctx.fillStyle=l.color;ctx.beginPath();ctx.roundRect(l.x,l.y,w,h,12);ctx.fill()}
  ctx.fillStyle=l.type==='Button'?'white':l.color;ctx.textBaseline='middle'
  ctx.fillText(l.text,l.x+(l.type==='Button'?18:0),l.y+h/2)
  $('component').add(new Option(l.type+' '+(i+1),i))
 })
 $('component').value=active
 const l=layers[active]
 if(fields){$('copyText').value=l.text;$('tint').value=l.color}
 $('mobileView').classList.toggle('selected',width===360)
 $('desktopView').classList.toggle('selected',width!==360)
}
window.loadDesign=async()=>{
 if(designPath===project.path)return
 reset();designPath=project.path
 const path=designPath
 const layout=await rpc('layout',{path})
 if(path!==designPath)return
 if(layout){layers=layout.layers;width=layout.width}
 render()
}
const spec=()=>({layers,width})
$('saveLayout').onclick=async()=>{await rpc('layout',{...data(),value:spec()});$('designNote').textContent='Saved locally for '+project.name}
$('mobileView').onclick=()=>{width=360;render()}
$('desktopView').onclick=()=>{width=900;render()}
$('component').onchange=e=>{active=Number(e.target.value);render()}
$('copyText').oninput=e=>{layers[active].text=e.target.value;render(false)}
$('tint').oninput=e=>{layers[active].color=e.target.value;render(false)}
for(const type of ['Text','Button'])$('add'+type).onclick=()=>{
 if(layers.length>=20)return
 layers.push({type,text:type,color:'#245444',x:30,y:Math.min(365,100+layers.length*50)})
 active=layers.length-1;render()
}
$('removeLayer').onclick=()=>{if(layers.length>1){layers.splice(active,1);active=0;render()}}
function point(e){const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)*width/b.width,(e.clientY-b.top)*420/b.height]}
canvas.onpointerdown=e=>{
 const [x,y]=point(e)
 const i=layers.findLastIndex(l=>{const [w,h]=bounds(l);return x>=l.x&&x<=l.x+w&&y>=l.y&&y<=l.y+h})
 if(i<0)return
 active=i;drag=[x-layers[i].x,y-layers[i].y];canvas.setPointerCapture(e.pointerId);render()
}
function move(x,y){const l=layers[active];l.x=Math.round(Math.max(0,Math.min(width-16,x)));l.y=Math.round(Math.max(0,Math.min(400,y)));render()}
canvas.onpointermove=e=>{if(drag){const [x,y]=point(e);move(x-drag[0],y-drag[1])}}
canvas.onlostpointercapture=()=>drag=null
canvas.onkeydown=e=>{
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]
 if(delta){e.preventDefault();const l=layers[active];move(l.x+delta[0],l.y+delta[1])}
}
$('contrast').onclick=()=>{
 const warnings=[]
 layers.forEach((l,i)=>{
  const [w,h]=bounds(l)
  if(l.x+w>width||l.y+h>420)warnings.push('Clipped '+(i+1))
  for(const other of layers.slice(0,i)){
   const [a,b]=bounds(other)
   if(l.x<other.x+a&&l.x+w>other.x&&l.y<other.y+b&&l.y+h>other.y)warnings.push('Overlap '+(i+1))
  }
 })
 $('designNote').textContent=warnings.join(' · ')||'No clipping or overlap at '+width+' px'
}
$('attachLayout').onclick=()=>{attach(JSON.stringify(spec()),'Design · '+width+' px');$('tools').close();$('prompt').focus()}
$('saveImage').onclick=()=>rpc('saveImage',{value:canvas.toDataURL().split(',')[1]})
$('exportLayout').onclick=()=>{
 let value='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="420"><rect width="100%" height="100%" fill="#f6f7f2"/>'
 for(const l of layers){
  const [w,h]=bounds(l),button=l.type==='Button'
  if(button)value+='<rect x="'+l.x+'" y="'+l.y+'" width="'+w+'" height="'+h+'" rx="12" fill="'+l.color+'"/>'
  value+='<text font-family="system-ui" font-size="'+font(l)+'" fill="'+(button?'white':l.color)+'" dominant-baseline="middle" x="'+(l.x+(button?18:0))+'" y="'+(l.y+h/2)+'">'+l.text.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</text>'
 }
 return rpc('exportSVG',{value:value+'</svg>'})
}
for(const id of ['localVision','reviewImage'])$(id).onclick=async()=>{
 const b=$(id),path=designPath
 b.disabled=true;$('designNote').textContent='Reviewing locally…'
 try{
  const image=id==='reviewImage'?await rpc('localImage'):canvas.toDataURL().split(',')[1]
  if(!image){$('designNote').textContent='';return}
  const answer=await rpc('vision',{image})
  if(path===designPath)$('designNote').textContent=answer
 }catch(e){$('designNote').textContent=e.message}finally{b.disabled=false}
}
})()
