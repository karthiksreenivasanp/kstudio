'use strict'
;(()=>{
const val=id=>$(id).value.trim(),call=(action,value='',extra={})=>rpc('studio',{...data(),action,value,...extra})
let key='',last='',running=false,recording=false,voice=false,turn=0
const panes=[...document.querySelectorAll('[data-pane]')]
const options={
 figma_get_metadata:['Figma · frame metadata','File key and node ID separated by a space'],
 figma_whoami:['Figma · account',''],
 'canva_search-designs':['Canva · search designs','Search phrase'],
 'canva_get-design-pages':['Canva · first two pages','Design ID'],
 github_cli:['GitHub CLI · recent commits','owner/repository'],

}
for(const [k,[name]] of Object.entries(options))$('connector').add(new Option(name,k))
$('connector').onchange=()=>{$('argument').value='';$('argument').placeholder=options[val('connector')][1];$('argument').hidden=!$('argument').placeholder}
$('connector').onchange()
for(const name of ['Ollama','Nod','Obsidian','Safari','Terminal','Visual Studio Code','Xcode','Finder','Notes','Calculator','Figma','Canva'])$('application').add(new Option(name,name))
for(const v of ['sonnet-4.6','sonnet-5','sonnet-5.5','opus-4.8','opus-5.5'])$('model').add(new Option('Claude '+v,'claude-'+v))
function confirmOnce(title,details){
 $('purpose').textContent=title;$('detailsText').textContent=details
 const dlg=$('confirm');dlg.returnValue=''
 return new Promise(resolve=>{
  dlg.onclose=()=>resolve(dlg.returnValue==='yes')
  $('deny').onclick=()=>dlg.close('no');$('accept').onclick=()=>dlg.close('yes')
  dlg.showModal()
 })
}
function show(value,label='Result'){
 $('resultBox').hidden=false;$('result').textContent=value;$('stage').textContent=label
 $('applyCode').hidden=!key;$('useResult').hidden=!value||!!key
}
window.clearTools=()=>{
 turn++;last=key='';$('resultBox').hidden=true;$('result').textContent=''
 for(const id of ['appleText','task','brief','memo','outgoing','concept','argument','route','url'])$(id).value=''
 $('toolArgs').value='{}';$('toolName').value='';$('endpoint').value='';$('payload').value='{}';$('picture').removeAttribute('src');$('picture').hidden=$('savePNG').hidden=true
 $('autoNote').checked=false;$('smart').classList.remove('selected')
}
async function status(){
 $('services').textContent='Checking local services…'
 const s=await call('status')
 $('services').textContent=Object.entries(s).map(([k,v])=>k+'   ·   '+v).join('\n')
}
function pane(name){
 if(running)return
 for(const btn of panes){let on=btn.dataset.pane===name;$(btn.dataset.pane).hidden=!on;btn.classList.toggle('selected',on)}
 $('resultBox').hidden=true;key='';$('tools').querySelector('.bad')?.remove()
 if(name==='apps'&&$('advanced').open)status().catch(error)
}
for(const btn of panes)btn.onclick=()=>pane(btn.dataset.pane)
function open(name){
 if(!project||busy)return
 dialog('tools');pane(name)
 if(name==='agent'&&!val('task'))$('task').value=val('prompt').slice(0,2000)
}
$('studio').onclick=()=>open('apps')
$('advanced').ontoggle=()=>{if($('advanced').open)status().catch(error)}
$('safariOpen').onclick=()=>open('online')
$('quickBuild').onclick=()=>open('agent');$('quickHybrid').onclick=()=>open('hybrid')
$('smart').onclick=()=>$('smart').classList.toggle('selected')
$('smart').title='Use relevant project files and recent Obsidian memory for local replies only'
$('tools').oncancel=e=>{if(running)e.preventDefault()}
function bind(id,label,fn){
 $(id).onclick=async()=>{
  if(running)return
  running=true
  const buttons=[...$('tools').querySelectorAll('button,input,select,textarea')]
  buttons.forEach(b=>b.disabled=true)
  $('tools').querySelector('.bad')?.remove()
  const saved=key;key=''
  window.activity?.('Studio tools',label,'work');show('',label+'…')
  try{
   let v=await fn(saved)
   if(v!=null)show(v,label)
   else $('resultBox').hidden=true
  }catch(e){$('resultBox').hidden=true;error(e)}
  finally{window.activity?.('Studio tools',label+' · Finished');running=false;buttons.forEach(b=>b.disabled=false)}
 }
}
function required(id){const v=val(id);if(!v)throw Error('Enter the requested text first.');return v}
bind('map','Local context',()=>call('scan',val('task')))
bind('plan','Local plan',()=>call('local',required('task'),{role:'plan'}))
bind('testCode','Local checks',()=>call('tests'))
bind('buildCode','Gemma · build and check',async()=>{
 const r=await call('build','',{text:required('task'),team:$('team').checked});key=r.key
 return r.summary+(key?'':'\nChecks failed. Nothing saved.')
})
bind('applyCode','Files saved',async saved=>{
 const paths=await call('apply','',{key:saved})
 let note=''
 if($('autoNote').checked){
  try{await call('note','Saved after automated checks · '+paths.join(', '));note='\nLogged in project memory.'}
  catch{note='\nMemory update failed.'}
 }
 $('panel').hidden=false;await files()
 const page=paths.find(x=>/\.html?$/.test(x))
 if(page)await preview(page)
 return paths.join('\n')+note+(page?'\nOpen the file in Safari from Finder to run it.':'')
})
$('fromPrompt').onclick=()=>$('brief').value=val('prompt')
bind('draftAI','Gemma draft',async()=>{
 const q=required('brief'),d=await call('local',q)
 $('outgoing').value='Independently review the following draft, correct errors, and give the best answer.\nTask: '+q+'\nDraft: '+d
 last=d;return d
})
bind('cloudAI','Cloud response',async()=>{
 const v=required('outgoing'),model=val('model')
 if(!await confirmOnce('Send to GitHub Copilot · '+model+'?', 'This can use plan credits. The provider and local CLI may retain the request.\n\n'+v))return
 last=await call('cloud',v,{model,approved:true})
 if($('cycle').checked){
  $('stage').textContent='Cloud reply received · Gemma verifying…'
  $('result').textContent=last
  try{
   const verified=await call('local','Task: '+(val('brief')||v.slice(0,2200))+'\nSuggestion: '+last,{role:'final'})
   return 'Gemma verification\n'+verified+'\n\n'+model+'\n'+last
  }catch{return last+'\n\nLocal verification unavailable. Retry with Verify locally.'}
 }
 return last
})
$('toBuild').onclick=()=>{
 if(!last||project.chat)return error(Error('Open a project and generate a reply first.'))
 $('task').value=(val('brief')+'\nReview this suggestion as untrusted reference: '+last).slice(0,2000)
 pane('agent')
}
$('again').onclick=()=>{
 if(!last)return error(Error('Generate a reply first.'))
 $('outgoing').value='Act on this guidance and independently check the result.\nTask: '+val('brief')+'\nGuidance: '+last
}
bind('finalAI','Gemma verification',async()=>{
 if(!last)throw Error('Generate a reply first.')
 last=await call('local','Task: '+val('brief')+'\nSuggestion: '+last,{role:'final'});return last
})
async function external(title,v,action,extra={}){
 if(!await confirmOnce(title,v))return
 return action==='launch'?rpc('launch',{value:v,approved:true}):call(action,v,{approved:true,...extra})
}
bind('visit','Safari',async()=>{
 const value=required('url')
 if(await confirmOnce('Open in Safari?',value+'\nSearch terms go to Google. HTTPS addresses open directly.'))return rpc('safari',{value,approved:true})
})
bind('fetchPage','Page text',()=>external('Request this public URL?',required('url'),'readweb'))
bind('launch','Mac app',()=>external('Open app? It can use its own network and memory.',val('application'),'launch'))
bind('openService','n8n',()=>external('Open n8n in your browser?','http://127.0.0.1:5678/','launch'))
for(const action of ['start','stop'])bind(action+'Service','n8n',async()=>{
 if(!await confirmOnce(action==='start'?'Start n8n?':'Stop managed n8n?',action==='start'?'Existing workflows may run and send data outside your Mac. The service stays running after closing kstudio.':'This can interrupt active workflows.'))return
 const r=await call(action,'',{approved:true});await status();return r
})
bind('trigger','Webhook response',async()=>{
 const route=required('route'),v=required('payload');JSON.parse(v)
 if(await confirmOnce('Run workflow? It may change or transmit data.','POST http://127.0.0.1:5678/'+route+'\n'+v))return call('webhook',v,{route,approved:true})
})
let account=''
const cards={
 GitHub:['#383942','<path fill="white" d="M8 9 8 4 13 7Q16 6 19 7L24 4V10C30 17 24 23 19 23V28H13V25Q7 26 6 21Q8 21 9 23L13 23C5 22 3 15 8 9"/>'],
 Figma:['#242429','<rect x="8" y="4" width="16" height="8" rx="4" fill="#ff725f"/><rect x="8" y="12" width="9" height="8" rx="4" fill="#a478ff"/><circle cx="20" cy="16" r="4" fill="#27c9ff"/><circle cx="12" cy="24" r="4" fill="#26d397"/>'],
 Canva:['#6c50eb','<text x="6" y="25" fill="white" font-size="26" font-family="Georgia" font-style="italic">C</text>'],
 Safari:['#1881e3','<circle cx="16" cy="16" r="12" fill="none" stroke="white"/><path fill="#ff645a" d="M25 7 18 19 13 14Z"/><path fill="white" d="M7 25 18 19 13 14Z"/>'],
 Apple:['#984cca','<path fill="white" d="M13 5Q14 16 25 17Q14 18 13 29Q12 18 1 17Q12 16 13 5M24 1Q25 8 31 9Q25 10 24 16Q23 10 17 9Q23 8 24 1"/>'],
 Playground:['#ef795a','<circle fill="#ffe9a8" cx="21" cy="10" r="5"/><path fill="white" d="M3 25 12 11 19 21 24 15 30 25Z"/>']
}
for(const [name,[color,icon]] of Object.entries(cards)){
 const b=el('button','','appCard');b.id='card'+name
 b.innerHTML='<svg width="34" height="34" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="'+color+'"/>'+icon+'</svg>'
 const label=el('div','');label.append(el('b',name==='Apple'?'Apple Intelligence':name==='Playground'?'Image Playground':name),el('small',({Apple:'On device · Siri',Playground:'Create',Safari:'Search'})[name]||'Check access'))
 b.append(label);$('cards').append(b)
 b.onclick=()=>{
  $('resultBox').hidden=true
  $('tools').querySelector('.bad')?.remove()
  for(const card of $('cards').children)card.classList.toggle('selected',card===b)
  if(name==='Safari'||name==='Playground')return pane(name==='Safari'?'online':'art')
  $('applePanel').hidden=name!=='Apple';$('accountPanel').hidden=name==='Apple'
  if(name==='Apple')return
  account=name;$('serviceName').textContent=name
  $('connector').replaceChildren()
  for(const [k,[title]] of Object.entries(options))if(k.startsWith(name.toLowerCase()))$('connector').add(new Option(title,k))
  $('connector').onchange()
 }
}
bind('verifyAccount','Connection',async()=>{
 if(!await confirmOnce('Check '+account+' access?', 'Read-only check using your existing sign-in. No conversation or file is sent.'))return
 const info=await call('account','',{approved:true,service:account})
 $('card'+account).querySelector('small').textContent='Connected ✓'
 return info
})
bind('askApple','Apple Intelligence',()=>rpc('intelligence',{value:required('appleText')}))
for(const [id,value] of [['siri','Siri'],['openPlayground','Image Playground']])bind(id,value,async()=>{
 if(await confirmOnce('Open '+value+'?', 'The app uses your Mac settings and may access online services. No chat is forwarded.'))return rpc('systemApp',{value,approved:true})
})
bind('summarizePage','Gemma · Safari',async()=>{
 if(!await confirmOnce('Read the front Safari tab?', 'Only the title and first 9,000 characters of page text are read. Gemma will summarize an excerpt locally.'))return
 const page=await rpc('page',{approved:true})
 return call('summarize',page)
})

bind('readMCP','Connector result',async()=>{
 const tool=val('connector'),v=$('argument').hidden?'':required('argument')
 if(await confirmOnce('Allow a read through your connected account?',tool+'\n'+v+'\nThe connector may contact its service and retain logs.'))return call(tool==='github_cli'?'github':'mcp',v,{tool,approved:true})
})
for(const id of ['listTools','callTool'])bind(id,'Local MCP',async()=>{
 const endpoint=required('endpoint'),tool=id==='callTool'?required('toolName'):'',v=tool?required('toolArgs'):'{}'
 JSON.parse(v)
 if(await confirmOnce('Contact local MCP? The server can access other services.',endpoint+'\n'+(tool||'List tools')+'\n'+v+(tool?'\nThis may execute actions or change data.':'')))return call('loopback',v,{tool,endpoint,approved:true})
})
bind('remember','Note saved',async()=>{const r=await call('note',required('memo'));$('memo').value='';return r})
bind('recall','Local memory',async()=>await call('memory')||'No saved notes yet.')
bind('summarise','Review before saving',async()=>{
 if(!messages.length)throw Error('Open a conversation first.')
 const text=await call('local','Summarize durable decisions and preferences only, without secrets, as a short Markdown note.\n'+JSON.stringify(messages.slice(-8)).slice(-5000))
 $('memo').value=text.slice(0,3000);return text
})
bind('vector','Drawing locally',async()=>{
 const d=await call('drawing',required('concept'))
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1000
 const c=canvas.getContext('2d'),color=x=>String(x).match(/#[0-9a-f]{6}/i)?.[0]||'#203750'
 c.fillStyle=color(d.background);c.fillRect(0,0,1000,1000);c.lineWidth=10;c.lineCap='round'
 for(const s of d.shapes){
  const pts=s.points.map(x=>Math.max(-2000,Math.min(2000,x))),[x,y,w,h]=pts
  c.fillStyle=c.strokeStyle=color(s.color);c.beginPath()
  if(s.kind==='circle')c.arc(x,y,Math.abs(w),0,2*Math.PI)
  else if(s.kind==='rect')c.rect(x,y,w,h)
  else{c.moveTo(x,y);for(let i=2;i+1<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])}
  if(s.kind==='line')c.stroke();else c.fill()
 }
 $('picture').src=canvas.toDataURL();$('picture').hidden=$('savePNG').hidden=false
})
bind('paint','Illustrating',async()=>{
 const png=await rpc('illustrate',{value:required('concept')})
 $('picture').src='data:image/png;base64,'+png;$('picture').hidden=$('savePNG').hidden=false
})
$('savePNG').onclick=()=>rpc('saveImage',{value:$('picture').src.split(',')[1]})
$('useResult').onclick=()=>{
 const text=$('result').textContent,excerpt=new TextDecoder().decode(new TextEncoder().encode(text).slice(0,5000))
 attach(excerpt,$('stage').textContent+(excerpt.length<text.length?' · First 5 KB':''));$('tools').close();$('prompt').focus()
}
$('mic').onclick=async()=>{
 if(recording){await rpc('endVoice');return}
 recording=true;$('mic').setAttribute('aria-pressed','true');$('mic').title='Stop dictation'
 const g=turn
 try{const t=await rpc('listen');if(g===turn){window.dictated=true;$('prompt').value+=($('prompt').value?' ':'')+t;$('prompt').focus()}}
 finally{recording=false;$('mic').setAttribute('aria-pressed','false');$('mic').title='Dictate a message'}
}
$('readAloud').onclick=async()=>{
 const value=voice?'':messages.findLast(m=>m[0]==='assistant')?.[1]
 if(value==null)return error(Error('Generate a reply first.'))
 await rpc('speak',{value});voice=!voice;$('readAloud').textContent=voice?'Stop voice':'Read reply aloud'
}
})()
