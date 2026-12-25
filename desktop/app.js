'use strict'
const $=id=>document.getElementById(id),pending=new Map(),drafts=new Map()
let n=0,db,project,sid='',busy=false,generation=0,version=0,opened='',dir='',raw='',context='',messages=[],temporary=false,settings,src='',composing=false
window.receive=(id,r)=>{
 if(id===-2){if(r.changed)window.sessionUpdate?.();return}
 if('progress' in r){if(busy)$('flag').textContent=r.progress;return}
 const job=pending.get(id);if(!job)return
 if('delta' in r){job.onChunk?.(r.delta);return}
 pending.delete(id);if(r.ok)job.resolve(r.result);else job.reject(Error(r.error))
}
function rpc(op,data={},onChunk){
 const id=++n
 return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject,onChunk});window.webkit.messageHandlers.desk.postMessage({id,op,...data})})
}
function error(e){
 const dlg=Array.from(document.querySelectorAll('dialog[open]')).find(d=>d.matches(':modal')&&!d.inert&&d.contains(document.activeElement))||Array.from(document.querySelectorAll('dialog[open]')).at(-1),msg=e.message||String(e)
 const body=dlg?.querySelector('.body')
 if(body){body.querySelector('.bad')?.remove();const notice=el('div',msg,'bad');body.append(notice);notice.scrollIntoView({block:'nearest'})}
 else $('notice').textContent=msg
}
window.addEventListener('unhandledrejection',e=>error(e.reason))
function el(tag,text,cls=''){let x=document.createElement(tag);x.textContent=text;x.className=cls;return x}
function button(parent,name,fn,icon='',selected=false){
 const b=el('button','','left'+(selected?' selected':''));b.title=name
 if(icon)b.append(el('span',icon,'glyph'))
 b.append(el('span',name,'truncate'));b.onclick=fn;parent.append(b)
}
const data=()=>({path:project.path,sid})
function theme(){
 window.paintPet?.(settings.pet)
 document.documentElement.classList.toggle('light',settings.theme==='light'||settings.theme==='system'&&matchMedia('(prefers-color-scheme: light)').matches)
 document.documentElement.style.setProperty('--size',settings.size+'px')
 $('preview').classList.toggle('wrap',settings.wrap)
 $('prompt').title=settings.enter?'Return to send · Shift Return for a new line':'⌘ Return to send'
}
matchMedia('(prefers-color-scheme: light)').onchange=()=>theme()
let activeFolders=[],attachedImage=''
function folderNames(){return [...new Set(db.sessions.filter(x=>x.path===project.path).flatMap(x=>x.folders||[]))]}
function render(){
 if(!db)return
 $('projects').replaceChildren();$('history').replaceChildren()
 for(const p of db.projects.filter(p=>!p.chat)){
  const row=el('div','','row')
  button(row,p.name,()=>select(p),'▱',p.path===project?.path)
  const edit=el('button','•••');edit.title='Edit '+p.name;edit.onclick=()=>editProject(p)
  row.append(edit);$('projects').append(row)
 }
 const q=$('search').value.toLowerCase(),sections=new Map()
 for(const s of db.sessions){
  if(!(s.title+' '+(s.folders||[]).join(' ')).toLowerCase().includes(q))continue
  const p=db.projects.find(p=>p.path===s.path)
  if(!p)continue
  const groups=s.folders?.length?s.folders:['']
  for(const folder of groups){
   const groupKey=JSON.stringify([p.path,folder])
   if(!sections.has(groupKey)){
    const g=el('div','')
    if(folder||!p.chat){
     const h=el('div','','row collection'),label=(p.chat?'':p.name+(folder?' / ':''))+folder
     const create=el('button','＋');create.title='New chat in '+label;create.onclick=()=>select(p,'',false,folder?[folder]:[])
     h.append(el('span',label,'grow truncate'),create);g.append(h)
    }
    sections.set(groupKey,g);$('history').append(g)
   }
   const row=el('div','','row')
   button(row,(s.pin?'★ ':'')+s.title,()=>select(p,s.id),'',s.id===sid)
   const edit=el('button','•••','editChat');edit.title='Edit chat';edit.onclick=async()=>{if(busy)return;if(sid!==s.id)await select(p,s.id);if(sid===s.id)$('menu').click()}
   row.append(edit);sections.get(groupKey).append(row)
  }
 }
 if(!$('history').childElementCount)$('history').append(el('small',q?'No matches':'No chats yet'))
}
async function refresh(){db=await rpc('list');settings=db.prefs;window.fillLeads?.();theme();render()}
function draft(){return sid||JSON.stringify([project?.path,activeFolders])}
function attach(text='',name=''){
 if(!text)attachedImage=''
 context=text;$('attachedName').textContent=name;$('attached').hidden=!text&&!attachedImage
}
function controls(){
 $('images').disabled=$('more').disabled=busy
 $('send').textContent=busy?'■':'↑';$('send').title=busy?'Stop':'Send';$('send').disabled=!project
 $('temp').classList.toggle('on',temporary)
 $('temp').disabled=busy||!settings?.history
 $('retry').hidden=busy||!messages.some(m=>m[0]==='user')
 $('menu').disabled=busy||!messages.length
 $('flag').textContent=busy?'Working…':temporary?'Temporary · Not saved to history':''
 $('new').hidden=!!project?.chat&&!$('rail').hidden
 $('readAloud').hidden=!messages.some(m=>m[0]==='assistant')
 $('menu').hidden=!messages.length
 $('activeSkill').disabled=busy
 $('temp').setAttribute('aria-pressed',String(temporary))
 $('send').setAttribute('aria-label',$('send').title)
 for(const id of ['agents','buildOpen','schedule','lead','new','chat','add','studio','mic','refresh','paper','attach','detach'])$(id).disabled=busy
}
function draw(){
 const t=$('thread');t.replaceChildren(...messages.map(message))
 $('landing').hidden=!!messages.length;t.hidden=!messages.length;t.scrollTop=t.scrollHeight
}
async function select(p,id='',temp=false,folders=[]){
 if(busy||!p)return
 if(project&&!temporary)drafts.set(draft(),$('prompt').value)
 window.fillLeads?.(db.sessions.find(x=>x.id===id)?.agent||'main');window.resetSkills?.();activeFolders=id?db.sessions.find(x=>x.id===id)?.folders||[]:folders;window.dictated=false
 if(window.clearTools)window.clearTools();const g=++generation;version++;project=p;sid=id;dir='';opened='';raw='';src='';messages=[];temporary=temp||!settings.history
 $('prompt').value=temporary?'':drafts.get(draft())||'';$('prompt').style.height='auto';attach()
 $('notice').textContent='';$('crumb').textContent=db.sessions.find(s=>s.id===sid)?.title||activeFolders.join(' · ')||p.name;$('crumb').title=p.path
 $('greet').textContent=p.chat?'What’s on your mind?':'Work on '+p.name
 $('sub').textContent=activeFolders.join(' · ')
 $('ideas').replaceChildren()
 for(const [label,prefix] of p.chat?[['Explain a concept','Explain this in simple terms: '],['Draft a message','Help me write a message about '],['Compare options','Compare these options: ']]:[['Explain file','Explain the attached code and its dependencies.'],['Review changes','Review the attached diff for regressions.'],['Fix a bug','Propose a corrected version of the attached code. The issue is ']]){
  const b=el('button',label);b.onclick=()=>{$('prompt').value=prefix;$('prompt').focus()};$('ideas').append(b)
 }
 $('show').hidden=p.chat;$('panel').hidden=p.chat||innerWidth<1030
 if(!p.chat&&!$('panel').hidden)files()
 render();controls();draw();$('prompt').focus()
 if(id){$('send').disabled=true;try{const saved=await rpc('messages',data());if(g===generation){messages=saved;draw()}}finally{if(g===generation)controls()}}
}
function message([kind,text]){
 let node=el('div','','msg '+kind)
 if(kind==='image'){
  const img=el('img','');img.alt='Chat image';node.append(img)
  const src=text.startsWith('data:')?Promise.resolve(text):rpc('image',{action:'get',image:text}).then(x=>'data:image/png;base64,'+x)
  src.then(url=>{img.onload=()=>{if(node.isConnected&&node===node.parentNode.lastElementChild)$('thread').scrollTop=$('thread').scrollHeight};img.src=url;img.onclick=()=>viewArt(url,text)}).catch(()=>node.textContent='Image removed')
  return node
 }
 if(kind!=='assistant'){node.textContent=text;return node}
 renderReply(node,text)
 return node
}
// Build a small Markdown subset from text nodes. Never interpret model HTML.
function inlineText(parent,text,strong=true){
 const pieces=strong?/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g:/(`[^`\n]+`)/g
 text.split(pieces).forEach((bit,i)=>{
  if(i%2===0){if(bit)parent.append(document.createTextNode(bit));return}
  if(bit[0]==='`')parent.append(el('code',bit.slice(1,-1)))
  else{
   const bold=el('strong','')
   inlineText(bold,bit.slice(2,-2),false)
   parent.append(bold)
  }
 })
}
function codePanel(language){
 const box=el('div','','snippet'),bar=el('div','','snippetBar')
 const copy=el('button','Copy code'),pre=el('pre',''),code=el('code','')
 pre.append(code)
 copy.setAttribute('aria-live','polite')
 copy.title='Copy code'
 let reset
 copy.onclick=async()=>{
  clearTimeout(reset)
  try{
   if(!await rpc('copy',{value:code.textContent}))throw Error('Clipboard unavailable')
   copy.textContent='Copied ✓'
  }catch{
   const selection=window.getSelection()
   const range=document.createRange();range.selectNodeContents(code)
   selection.removeAllRanges();selection.addRange(range)
   copy.textContent='Press ⌘C'
  }
  reset=setTimeout(()=>copy.textContent='Copy code',1800)
 }
 bar.append(el('span',language||'Code','grow truncate'),copy)
 box.append(bar,pre)
 return {box,code,copy}
}
function renderReply(node,text,streaming=false){
 const parts=document.createDocumentFragment()
 const blocks=[...node.querySelectorAll('.snippet')]
 let block=0,fence='',source='',panel,paragraph,list
 function finishCode(closed){
  if(panel.code.textContent!==source)panel.code.textContent=source
  panel.copy.disabled=!source||(!closed&&streaming)
  panel.copy.title=panel.copy.disabled?'Waiting for code':'Copy code'
  parts.append(panel.box);panel=null;source=''
 }
 // Keep original whitespace and line endings inside fenced code.
 for(const row of text.match(/[^\n]*\n|[^\n]+$/g)||[]){
  const line=row.replace(/\r?\n$/,'')
  if(panel){
   const end=line.trim()
   if(end.length>=fence.length&&end[0]===fence[0]&&/^(`+|~+)$/.test(end))finishCode(true)
   else source+=row
   continue
  }
  const open=line.match(/^\s*(`{3,}|~{3,})[ \t]*([^`~]*)$/)
  if(open){
   paragraph=list=null;fence=open[1]
   const language=open[2].trim().split(/\s/)[0]
   panel=blocks[block++]?.parts||codePanel(language)
   panel.box.parts=panel
   panel.box.querySelector('span').textContent=language||'Code'
   continue
  }
  if(!line.trim()){paragraph=list=null;continue}
  const heading=line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/)
  if(heading){
   paragraph=list=null
   const title=el('h'+heading[1].length,'')
   inlineText(title,heading[2].replace(/[ \t]+#+$/,''))
   parts.append(title);continue
  }
  const bullet=line.match(/^\s*(?:[-*+]|(\d{1,9})[.)])[ \t]+(.+)$/)
  if(bullet){
   paragraph=null
   const type=bullet[1]?'ol':'ul'
   if(list?.localName!==type){
    list=el(type,'');if(bullet[1])list.start=Number(bullet[1]);parts.append(list)
   }
   const item=el('li','');inlineText(item,bullet[2]);list.append(item);continue
  }
  list=null
  if(!paragraph){paragraph=el('p','');parts.append(paragraph)}
  else paragraph.append(document.createTextNode('\n'))
  inlineText(paragraph,line)
 }
 if(panel)finishCode(false)
 node.replaceChildren(parts)
}
async function send(){
 if(!project||$('send').disabled||document.querySelector('dialog[open]'))return
 if(busy){$('flag').textContent='Stopping…';await rpc('stop');return}
 const text=$('prompt').value.trim()
 if(!text)return
 const agent=$('lead').value
 busy=true;controls();$('notice').textContent=''
 let consent
 const pictureRequest=imageRequest(text)
 try{
  consent=pictureRequest?{}:await reviewAgent(agent,text)
  if(!consent||$('prompt').value.trim()!==text||!busy){busy=false;controls();return}
 }catch(e){busy=false;controls();error(e);return}
 const old=draft(),thread=$('thread'),attached=context
 if(pictureRequest){
  busy=true;controls();$('notice').textContent='Open Image Playground to finish your image.'
  $('prompt').value='';$('prompt').style.height='auto'
  try{
   const png=await rpc('illustrate',{value:pictureRequest});
   await window.addImageToChat?.('data:image/png;base64,'+png,text)
   if(!window.addImageToChat)throw Error('Could not add the image to chat.')
   $('notice').textContent='';window.activity?.('Image ready','Apple Image Playground')
  }catch(e){$('prompt').value=text;error(e)}
  finally{busy=false;controls()}
  return
 }
 $('prompt').value='';$('prompt').style.height='auto'
 $('landing').hidden=true;thread.hidden=false
 const answer=el('div','','msg assistant'),question=message(['user',text])
 thread.append(question,answer);thread.scrollTop=thread.scrollHeight
 let chunk='',frame
 function flush(){
  const follow=thread.scrollHeight-thread.scrollTop-thread.clientHeight<110
  renderReply(answer,chunk,true);frame=0
  if(follow)thread.scrollTop=thread.scrollHeight
 }
 try{
  const chosen=db.agents.items.find(item=>item.id===agent)
  const smart=Boolean(chosen&&(chosen.model==='local'||chosen.children?.length))
  const agentic=/\b(?:plan|compare|organize|review|implement|update|edit|build|research|check|fix|search|summari[sz]e|create|write|test|inspect|investigate|design)\b/i.test(text)
  const result=await rpc('send',{...data(),agent,...consent,text,folders:activeFolders,skills:selectedSkills(),image:attachedImage,smart,agentic,context:attached,temporary,prior:temporary?messages.slice(-20):[]},token=>{
   chunk+=token;if(!frame)frame=requestAnimationFrame(flush)
  })
  if(!result)throw Error('Stopped. Your question is restored below.')
  sid=result.sid;messages=result.messages;drafts.delete(old);attach()
  const follow=thread.scrollHeight-thread.scrollTop-thread.clientHeight<110
  if(frame){cancelAnimationFrame(frame);frame=0}
  renderReply(answer,messages.at(-1)[1])
  if(follow)thread.scrollTop=thread.scrollHeight
  window.activity?.('Reply ready','Gemma · Local chat')
  if(settings.talk&&window.dictated)rpc('speak',{value:messages.at(-1)[1]}).catch(error)
  window.dictated=false
  if(result.truncated)$('notice').textContent='Reply limit reached. Ask to continue or raise the limit in Settings.'
  if(sid)refresh().then(()=>{if(sid===result.sid)$('crumb').textContent=db.sessions.find(s=>s.id===sid)?.title||project.name}).catch(error)
 }catch(e){
  window.activity?.('Reply stopped','Check kstudio');question.remove();answer.remove();$('prompt').value=text+($('prompt').value?'\n'+$('prompt').value:'');error(e)
  if(!messages.length)draw()
 }finally{if(frame)cancelAnimationFrame(frame);busy=false;controls()}
}
function imageRequest(value){
 const s=value.trim()
 const intent=/^(?:please\s+)?(?:create|generate|draw|paint|make)\s+(?:(?:me|a|an|the)\s+)*(?:image|picture|photo|illustration|artwork|graphic|wallpaper|poster|logo|banner|icon)\b/i
 if(!intent.test(s))return ''
 return s.replace(/^(?:please\s+)?(?:create|generate|draw|paint|make)\s+(?:(?:me|a|an|the)\s+)*/i,'').trim()||s
}
async function files(folder=''){
 const token=++version,g=generation
 $('fileTools').hidden=true;dir=folder;$('preview').hidden=true;$('files').hidden=false;$('diff').hidden=true;$('copy').hidden=true;$('files').replaceChildren()
 $('up').disabled=!dir;$('path').textContent=dir||project.name;$('browse').className='selected';$('changes').className=''
 const list=await rpc('files',{path:project.path,file:folder})
 if(token!==version||g!==generation)return
 for(const f of list){const path=(folder?folder+'/':'')+f.name;button($('files'),f.name,()=>f.folder?files(path):preview(path),f.folder?'▱':'≡')}
 if(!list.length)$('files').append(el('small','No visible files'))
}
async function preview(path,diff=false){
 const token=++version,g=generation
 const value=await rpc(diff?'diff':path?'read':'changes',{path:project.path,file:path})
 if(token!==version||g!==generation)return
 $('fileTools').hidden=false;$('edit').hidden=!path||diff
 if(path&&!diff)src=value
 opened=path;$('diff').hidden=!path;$('diff').textContent=diff?'Source':'Diff';raw=value;$('copy').hidden=false;$('up').disabled=false;$('files').hidden=true;$('preview').hidden=false;$('path').textContent=path||'Git status'
 $('changes').className=path?'':'selected';$('browse').className=path?'selected':''
 const pre=$('preview');pre.replaceChildren()
 if(diff)value.split('\n').forEach(line=>{const row=el('span',line+'\n');row.style.color=line.startsWith('+')?'#92dcad':line.startsWith('-')?'#ffaaa7':line.startsWith('@@')?'#9cc5ff':'';pre.append(row)})
 else if(path&&value.length<100000&&value.split('\n',2501).length<=2500)value.split('\n').forEach((line,i)=>pre.append(el('span',String(i+1).padStart(4)+'  ','lines'),document.createTextNode(line+'\n')))
 else pre.textContent=value
 pre.scrollTop=0;pre.scrollLeft=0
}
$('search').oninput=render;$('refresh').onclick=refresh
$('add').onclick=async()=>{const path=await rpc('add');if(path){await refresh();select(db.projects.find(p=>p.path===path))}}
$('chat').onclick=()=>select(db.projects.find(p=>p.chat));$('new').onclick=()=>select(project)
$('temp').onclick=()=>select(project,'',!temporary)
$('toggle').onclick=()=>{
 if(innerWidth<=980&&!$('panel').hidden){$('panel').hidden=true;$('rail').hidden=false}
 else $('rail').hidden=!$('rail').hidden
 controls()
}
$('close').onclick=()=>{$('panel').hidden=true};$('show').onclick=()=>{if($('panel').hidden)files();$('panel').hidden=!$('panel').hidden}
$('diff').onclick=()=>preview(opened,$('diff').textContent==='Diff')
$('browse').onclick=()=>files(dir);$('changes').onclick=()=>preview('');$('copy').onclick=()=>rpc('copy',{value:raw})
$('up').onclick=()=>files($('preview').hidden?dir.split('/').slice(0,-1).join('/'):dir)
$('send').onclick=send
$('retry').onclick=()=>{$('prompt').value=messages.findLast(m=>m[0]==='user')[1];$('prompt').focus()}
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(e.metaKey||settings.enter&&!e.shiftKey)){e.preventDefault();if(!busy)send()}}
$('prompt').oninput=e=>{e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+'px'}
$('paper').onclick=async()=>{const file=await rpc('attachment');if(file)attach(file.name+'\n'+file.text,file.name+' · Local attachment')}
$('detach').onclick=()=>attach()
$('attach').onclick=()=>{
 const sel=window.getSelection()
 const excerpt=sel.rangeCount&&$('preview').contains(sel.anchorNode)&&$('preview').contains(sel.focusNode)?sel.toString():''
 const content=excerpt||raw
 if(new TextEncoder().encode(content).length>6800)return error(Error('Select a smaller part of the preview to attach.'))
 attach((opened||'Git status')+'\n'+content,(opened||'Git status')+(excerpt?' · Selection':'')+' · '+content.length+' characters')
 $('notice').textContent='';$('prompt').focus()
}
function dialog(id){$(id).querySelector('.bad')?.remove();$(id).showModal();$(id).scrollTop=0}
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
function health(h){
 $('health').textContent=!h.online?'Local server offline':!h.installed?'Local model unavailable':h.pressure!=='1'?'Memory pressure elevated':h.loaded.includes(h.model)?'Model loaded':'Model unloaded'
 $('unload').disabled=busy||!h.loaded.includes(h.model)
}
const prefIds=['modeSelect','theme','size','style','reply','keep','temperature','instructions','wrap','enter','historySave']
$('settings').onclick=async()=>{
 if(!settings)return
 for(const id of prefIds){
  let v=settings[id==='historySave'?'history':id==='modeSelect'?'mode':id]
  $(id)[$(id).type==='checkbox'?'checked':'value']=v
 }
 $('tv').textContent=settings.temperature
 $('apply').disabled=busy;window.machineRefresh?.(true).catch(error)
 showPrefs();dialog('prefs');health(await rpc('health'))
}
$('temperature').oninput=()=>$('tv').textContent=$('temperature').value
$('unload').onclick=async()=>health(await rpc('unload'))
$('apply').onclick=async()=>{
 if(busy)return
 const changed={}
 for(const id of prefIds){
  const e=$(id)
  changed[id==='historySave'?'history':id==='modeSelect'?'mode':id]=e.type==='checkbox'?e.checked:['size','reply','keep','temperature'].includes(id)?Number(e.value):e.value
 }
 window.applyMode?.(changed)
 const reset=settings.history!==changed.history
 settings=await rpc('prefs',{value:changed});theme();$('prefs').close()
 if(reset){const savedDraft=$('prompt').value;select(project);$('prompt').value=savedDraft}
}
$('menu').onclick=()=>{
 $('title').value=db.sessions.find(s=>s.id===sid)?.title||''
 for(const id of ['titleLabel','rename','archive','pinLabel','groupLabel'])$(id).hidden=!sid
 const entry=db.sessions.find(s=>s.id===sid);$('groupName').value=(entry?.folders||[]).join(', ');$('pin').checked=!!entry?.pin
 $('knownFolders').replaceChildren()
 for(const f of folderNames()){
  const b=el('button',f);b.type='button';b.onclick=e=>{e.preventDefault();const names=$('groupName').value.split(',').map(x=>x.trim()).filter(Boolean);$('groupName').value=(names.includes(f)?names.filter(x=>x!==f):[...names,f]).join(', ')}
  $('knownFolders').append(b)
 }
 dialog('options')
}
$('rename').onclick=async()=>{await rpc('rename',{...data(),title:$('title').value});await rpc('organize',{...data(),folders:$('groupName').value.split(','),pin:$('pin').checked});$('options').close();await refresh();activeFolders=db.sessions.find(x=>x.id===sid)?.folders||[];$('crumb').textContent=$('title').value.trim()}
$('archive').onclick=async()=>{await rpc('archive',data());$('options').close();await refresh();select(project)}
$('export').onclick=()=>rpc('export',{value:messages.map(([role,text])=>'## '+(role==='user'?'You':'kstudio')+'\n\n'+text).join('\n\n')})
$('edit').onclick=()=>{
 $('filename').textContent=opened;$('source').value=src;$('source').hidden=false;$('patch').hidden=true
 $('review').textContent='Review changes';$('save').hidden=true
 $('suggest').disabled=!messages.some(m=>m[0]==='assistant'&&m[1].includes('```'))
 dialog('editor')
}
$('suggest').onclick=()=>{
 const blocks=messages.filter(m=>m[0]==='assistant').flatMap(m=>Array.from(m[1].matchAll(/```[^\n]*\n([\s\S]*?)```/g)))
 if(!blocks.length||$('source').hidden)return
 $('source').value=blocks.at(-1)[1]
}
const editData=()=>({...data(),file:opened,original:src,value:$('source').value})
$('review').onclick=async()=>{
 const review=!$('source').hidden
 if(review)$('patch').textContent=await rpc('review',editData())
 $('patch').hidden=!review;$('source').hidden=review;$('review').textContent=review?'Back to edit':'Review changes'
 $('save').hidden=!review||$('patch').textContent==='No changes'
}
$('save').onclick=async()=>{
 await rpc('save',{...editData(),confirmed:true});$('editor').close();attach()
 $('notice').textContent='Saved locally. Previous version backed up.';await preview(opened)
}
document.addEventListener('keydown',e=>{
 if(e.metaKey&&e.key===','){e.preventDefault();if(!document.querySelector('dialog[open]'))$('settings').click()}
})
controls();refresh().then(()=>$('chat').click())

// Keep the same controls and keyboard shortcuts in compact and wide layouts.
const pages=[...document.querySelectorAll('[data-page]')]
function showPrefs(index=0){
 if(index===4||index===3)window.loadProviders?.().catch(error)
 $('findPref').value=''
 pages.forEach((page,i)=>{
  page.hidden=i!==index
  $('pref'+i).setAttribute('aria-pressed',String(i===index))
  $('pref'+i).hidden=false
 })
 $('noMatch').hidden=true
 $('prefs').querySelector('.body').scrollTop=0
}
pages.forEach((page,i)=>{
 const b=el('button',page.dataset.page,'left')
 b.id='pref'+i;b.onclick=()=>showPrefs(i)
 $('prefs').querySelector('nav').append(b)
})
$('findPref').oninput=()=>{
 const q=$('findPref').value.toLowerCase().trim()
 if(!q)return showPrefs()
 window.loadProviders?.().catch(error)
 pages.forEach((p,i)=>{
  p.hidden=$('pref'+i).hidden=!(p.dataset.page+' '+p.textContent).toLowerCase().includes(q)
  $('pref'+i).setAttribute('aria-pressed',String(!p.hidden))
 })
 $('noMatch').hidden=pages.some(p=>!p.hidden)
 $('prefs').querySelector('.body').scrollTop=0
}
const quick=$('quick')
function positionTools(){
 const a=$('more').getBoundingClientRect()
 quick.style.left=Math.max(8,Math.min(a.left,innerWidth-230))+'px'
 quick.style.bottom=(innerHeight-a.top+6)+'px'
 quick.style.maxHeight=Math.max(80,a.top-18)+'px'
}
quick.onbeforetoggle=e=>{if(e.newState==='open')positionTools()}
window.addEventListener('resize',()=>{if(quick.matches(':popover-open'))positionTools()})
quick.addEventListener('click',e=>{if(e.target.closest('button'))quick.hidePopover()},true)
function chips(){
 const skill=$('skill').dataset.name
 $('activeSkill').hidden=!skill;$('activeSkill').textContent=skill||''
}
$('activeSkill').onclick=()=>$('skill').click()
$('buildOpen').onclick=()=>window.openTool('agent')
const watch=new MutationObserver(chips)
watch.observe($('skill'),{attributes:true,attributeFilter:['class','data-name']})
const icons={
 agents:'M14 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 1 0 0 7M16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 5 5v2',
 build:'M4 5h16v10H4zM8 19h8M12 15v4M7 8l2 2-2 2m4 0h4',
 schedule:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18M8 2v4M16 2v4M12 12v3l2 1',
 chat:'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M17 4l3 3M9 12l10-10 3 3-10 10-4 1z',
 images:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M3 17l5-5 4 4 4-5 5 6M14 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 studio:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 settings:'M3 7h3m6 0h9M3 17h9m6 0h3M6 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 toggle:'M3 4h18v16H3zM9 4v16',more:'M4 12h16M12 4v16',
 mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4',
}
for(const [id,path] of Object.entries(icons)){
 const b=$(id);if(!b)continue
 const target=b.querySelector('.glyph')||b
 if(b.title)b.setAttribute('aria-label',b.title)
 target.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>'

}
document.querySelectorAll('[data-close]').forEach(b=>{if(b.textContent==='×')b.setAttribute('aria-label','Close')})
