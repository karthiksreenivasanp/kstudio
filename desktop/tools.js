'use strict'
;(()=>{
const val=id=>$(id).value.trim(),call=(action,value='',extra={})=>rpc('studio',{...data(),action,value,...extra})
let key='',last='',running=false,recording=false,voice=false,turn=0
const panes=[...document.querySelectorAll('[data-pane]')]
function confirmOnce(title,details,allow='Allow once'){
 $('accept').textContent=allow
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
window.confirmOnce=confirmOnce;window.showResult=show;window.openTool=open;window.bindTool=bind
window.clearTools=()=>{
 turn++;window.resetStudio?.();last=key='';$('resultBox').hidden=true;$('result').textContent=''
 for(const id of ['task','brief','memo','outgoing','concept','url'])$(id).value=''
 $('toolArgs').value='{}';$('toolName').value='';$('endpoint').value='';$('picture').removeAttribute('src');$('picture').hidden=$('savePNG').hidden=true
 $('params').replaceChildren();$('accountPanel').hidden=$('mcpPanel').hidden=true;for(const c of $('cards').children)c.classList.remove('selected')
 $('autoNote').checked=false
}
function pane(name){
 $('toolHeading').textContent=({apps:'Apps & tools',art:'Images',agent:'Build',design:'Design',hybrid:'AI team',brain:'Project notes',online:'Web search'})[name]
 if(name==='hybrid')window.loadProviders?.().catch(error)
 if(name==='design')window.loadDesign?.().catch(error)
 if(running)return
 for(const btn of panes){let on=btn.dataset.pane===name;$(btn.dataset.pane).hidden=!on;btn.classList.toggle('selected',on)}
 $('resultBox').hidden=true;key='';$('tools').querySelector('.bad')?.remove()

}
for(const btn of panes)btn.onclick=()=>pane(btn.dataset.pane)
function open(name){
 if(!project||busy)return
 if(!$('tools').open)dialog('tools');pane(name)
 if(name==='agent'&&!val('task'))$('task').value=val('prompt').slice(0,2000)
}
$('studio').onclick=()=>open('apps')

$('safariOpen').onclick=()=>{open('online');$('url').value=val('prompt')}
$('quickHybrid')?.addEventListener('click',()=>open('hybrid'))
$('tools').oncancel=e=>{if(running)e.preventDefault()}
function bind(id,label,fn){
 $(id).onclick=async()=>{
  if(running)return
  running=true
  const buttons=[...$('tools').querySelectorAll('button,input,select,textarea')].filter(b=>!b.disabled)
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
bind('buildCode','Local model · build and check',async()=>{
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
bind('draftAI','Local model draft',async()=>{
 const q=required('brief'),d=await call('local',q)
 $('outgoing').value='Independently review the following draft, correct errors, and give the best answer.\nTask: '+q+'\nDraft: '+d
 last=d;return d
})
bind('runTeam','Team result',async()=>{
 last=await window.runStudio(required('brief'),confirmOnce)
 return last
})
bind('cloudAI','Cloud response',async()=>{
 const v=required('outgoing'),model=val('model')
 last=await window.cloudStep(model,v,confirmOnce)
 if(!last)return
 if($('cycle').checked){
  $('stage').textContent='Cloud reply received · Local model verifying…'
  $('result').textContent=last
  try{
   const verified=await call('local','Task: '+(val('brief')||v.slice(0,2200))+'\nSuggestion: '+last,{role:'final'})
   return 'Local model verification\n'+verified+'\n\n'+model+'\n'+last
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
bind('finalAI','Local model verification',async()=>{
 if(!last)throw Error('Generate a reply first.')
 last=await call('local','Task: '+val('brief')+'\nSuggestion: '+last,{role:'final'});return last
})
async function external(title,v,action,extra={}){
 if(!await confirmOnce(title,v))return
 return call(action,v,{approved:true,...extra})
}
bind('visit','Safari',async()=>{
 const value=required('url')
 if(await confirmOnce('Open in Safari?',value+'\nSearch terms go to Google. HTTPS addresses open directly.'))return rpc('safari',{value,approved:true})
})
bind('fetchPage','Page text',()=>external('Request this public URL?',required('url'),'readweb'))
for(const [id,value] of [['openPlayground','Image Playground']])bind(id,value,async()=>{
 if(await confirmOnce('Open '+value+'?', 'The app uses your Mac settings and may access online services. No chat is forwarded.'))return rpc('systemApp',{value,approved:true})
})
bind('summarizePage','Local model · Safari',async()=>{
 if(!await confirmOnce('Read the front Safari tab?', 'Only the title and first 9,000 characters of page text are read. Local model will summarize an excerpt locally.'))return
 const page=await rpc('page',{approved:true})
 return call('summarize',page)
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
 await presentArt(canvas.toDataURL(),val('concept'))
})
bind('paint','Illustrating',async()=>{
 const png=await rpc('illustrate',{value:required('concept')})
 await presentArt('data:image/png;base64,'+png,val('concept'))
})
$('savePNG').onclick=()=>rpc('saveImage',{value:$('picture').src.split(',')[1]})
$('useResult').onclick=()=>{
 const text=$('result').textContent,excerpt=new TextDecoder().decode(new TextEncoder().encode(text).slice(0,5000))
 attach(excerpt,$('stage').textContent+(excerpt.length<text.length?' · First 5 KB':''));$('tools').close();$('prompt').focus()
}
$('mic').onclick=async()=>{
 if(recording){await rpc('endVoice');return}
 recording=true;$('flag').textContent='Listening…';$('mic').setAttribute('aria-pressed','true');$('mic').title='Stop dictation'
 const g=turn
 try{const t=await rpc('listen');if(g===turn){window.dictated=true;$('prompt').value+=($('prompt').value?' ':'')+t;$('prompt').focus()}}
 finally{recording=false;if(!busy)$('flag').textContent='';$('mic').setAttribute('aria-pressed','false');$('mic').title='Dictate a message'}
}
$('readAloud').onclick=async()=>{
 const value=voice?'':messages.findLast(m=>m[0]==='assistant')?.[1]
 if(value==null)return error(Error('Generate a reply first.'))
 await rpc('speak',{value});voice=!voice;$('readAloud').textContent=voice?'Stop voice':'Read reply aloud'
}
})()
