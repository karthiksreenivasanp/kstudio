'use strict'
;(()=>{
const val=id=>$(id).value.trim(),addButton=(name,fn)=>{const b=el('button',name);b.onclick=fn;return b}
const link=(service,action,fields={},extra={})=>rpc('link',{service,action,fields,approved:true,...extra})
const pick=(folder=false,multiple=true)=>rpc('pickSources',{folder,multiple})
const clip=(s,n)=>new TextDecoder().decode(new TextEncoder().encode(s).slice(0,n))
function includeText(items){
 const parts=[...context?[context]:[],...items]
 attach(parts.map(t=>clip(t,Math.floor(5100/parts.length))).join('\n'),'Attached · '+items.map(x=>x.split('\n')[0].slice(0,25)).join(', '))
}
$('paper').onclick=async()=>{
 const files=await pick()
 if(files.length>12)throw Error('Choose up to 12 files.')
 if(files.length)includeText(await rpc('excerpts',{files}))
}
$('photo').onclick=async()=>{
 const image=await rpc('localImage')
 if(image){attachedImage=image;$('attachedName').textContent=context?'Image and text':'Image';$('attached').hidden=false}
}
bindTool('attachPage','Safari',async()=>{
 if(!await confirmOnce('Read Safari?','Attach text from the front HTTPS tab to this chat.'))return
 includeText([await rpc('page',{approved:true})]);$('tools').close()
})
let editing=false,root='',sources=[]
function listSources(){
 $('sources').replaceChildren()
 for(const s of sources){
  const row=el('div','','row'),label=el('span',s.drive?'Drive · '+s.drive:s.file.split('/').pop(),'grow truncate')
  label.title=s.file||s.drive;row.append(label)
  if(s.drive)row.append(addButton('Refresh',()=>snapshot(s.drive)))
  row.append(addButton('Remove',()=>{sources=sources.filter(x=>x!==s);listSources()}))
  $('sources').append(row)
 }
 $('driveInfo').hidden=$('driveRow').hidden&&!sources.some(s=>s.drive)
 $('projectRoot').textContent=root||'New folder in Documents'
 $('projectRoot').title=root
}
window.editProject=async p=>{
 if(busy)return
 $('projectForm').dataset.session=String(Date.now());editing=!!p;root=p?.path||''
 const profile=p?await rpc('profile',{path:root}):{instructions:'',sources:[]}
 $('projectTitle').textContent=p?'Edit project':'New project'
 $('saveProject').textContent=p?'Save':'Create'
 $('setRoot').hidden=editing;$('projectName').value=p?.name||''
 $('directions').value=profile.instructions;sources=profile.sources
 $('driveRow').hidden=true;$('driveId').value=''
 listSources();dialog('projectForm')
}
$('add').onclick=()=>editProject()
$('projectPrefs').onclick=()=>editProject(project)
$('setRoot').onclick=async()=>{
 const [path]=await pick(true,false);if(!path)return
 root=path;if(!val('projectName'))$('projectName').value=root.split('/').pop()
 listSources()
}
for(const id of ['addFiles','addFolder'])$(id).onclick=async()=>{
 for(const file of await pick(id==='addFolder'))if(!sources.some(x=>x.file===file))sources.push({file})
 listSources()
}
$('addDrive').onclick=()=>{$('driveRow').hidden=!$('driveRow').hidden;listSources();$('driveId').focus()}
async function snapshot(folder){
 if(!folder)throw Error('Enter a folder ID or link.')
 if(!(await rpc('keyStatus')).includes('google'))await rpc('keyEdit',{provider:'google'})
 if(!await confirmOnce('Import from Drive?',folder+'\nSave excerpts from up to 10 documents on this Mac.'))return
 const nonce=$('projectForm').dataset.session; $('importDrive').disabled=$('saveProject').disabled=true;$('driveInfo').textContent='Importing…'
 try{
  const ref=await link('drive','snapshot',{folder})
  if(!$('projectForm').open||nonce!==$('projectForm').dataset.session)return
  sources=sources.filter(x=>x.drive!==folder);sources.push(ref);$('driveId').value='';listSources()
 }finally{$('importDrive').disabled=$('saveProject').disabled=false;$('driveInfo').textContent='Snapshot · Refresh to update.'}
}
$('importDrive').onclick=()=>snapshot(val('driveId').match(/folders\/([\w-]+)/)?.[1]||val('driveId'))
$('saveProject').onclick=async()=>{
 $('saveProject').disabled=true
 try{
  const path=await rpc('saveProject',{path:root,editing,name:val('projectName'),instructions:val('directions'),sources})
  await refresh();$('projectForm').close()
  const p=db.projects.find(x=>x.path===path)
  if(!editing)await select(p)
  else if(project.path===path){project=p;if(!sid){$('crumb').textContent=p.name;$('greet').textContent='Work on '+p.name}}
 }finally{$('saveProject').disabled=false}
}
$('designOpen').onclick=()=>openTool('design');$('brainOpen').onclick=()=>openTool('brain')
let hardware,runtime='',working=false
function modeHint(){
 const mode=val('modeSelect')
 $('modeHint').textContent=mode==='Recommended'?'Suggested · '+(hardware?.recommend||'Balanced'):mode==='Balanced'?'512 tokens · 2 minutes':mode==='High'?'1,024 tokens · 5 minutes':'Adjust in Advanced'
}
window.applyMode=changes=>{
 const mode=changes.mode==='Recommended'?hardware?.recommend||'Balanced':changes.mode
 if(mode!=='Custom'){changes.keep=mode==='High'?300:120;changes.reply=mode==='High'?1024:512}
}
$('modeSelect').onchange=()=>{
 modeHint();const v={mode:val('modeSelect')};applyMode(v)
 if(v.keep){$('keep').value=v.keep;$('reply').value=v.reply}
}
for(const id of ['keep','reply'])$(id).onchange=()=>{$('modeSelect').value='Custom';modeHint()}
window.machineRefresh=async(reset=false)=>{
 const [info,thermal]=await Promise.all([rpc('machine',{action:'info'}),rpc('thermal')])
 hardware=info;runtime=reset===true?info.engine:runtime||info.engine
 if(['Hot','Critical'].includes(thermal))info.recommend='Balanced'
 $('device').replaceChildren()
 for(const [k,v] of [['Chip',info.chip],['Memory',info.used+' / '+info.ram+' GB'],['Thermal state',thermal],['Free storage',info.disk+' GB']]){
  const row=el('div','','row fact');row.append(el('span',k,'grow'),el('span',v,'dim'));$('device').append(row)
 }
 modeHint();modelRows()
}
function modelRows(){
 if(!hardware)return
 const h=hardware
 $('installed').replaceChildren();$('downloads').replaceChildren()
 for(const [id,e] of [['useMLX','mlx'],['useOllama','ollama']]){
  $(id).classList.toggle('selected',runtime===e)
  $(id).setAttribute('aria-pressed',String(runtime===e))
 }
 const items=h.options.filter(x=>x.engine===runtime)
 if(runtime==='ollama'&&!h.online.ollama)$('installed').append(addButton('Start Ollama ↗',async()=>{
  if(!await confirmOnce('Start Ollama?','Opens the installed Mac app.'))return
  await rpc('launch',{value:'Ollama',approved:true});setTimeout(()=>machineRefresh().catch(error),1800)
 }))
 if(!items.length)$('installed').append(el('small','No models found'))
 function rowFor(key,meta,installed,ok=true){
  const row=el('div','','row fact'),b=addButton(installed?'Load':'Download',async()=>{
   if(working)return
   const e=runtime
   if(!installed&&!await confirmOnce('Download model?',key+' · '+meta+'\nUses your network and disk space.'))return
   working=true;$('modelNotice').textContent=installed?'Loading…':'Downloading…'
   try{
    modelRows()
    await rpc('machine',{action:installed?'select':'download',engine:e,key,approved:!installed,load:installed})
    await Promise.all([machineRefresh(),loadProviders(),rpc('health').then(health)])
    $('modelNotice').textContent=installed?'Loaded':'Download complete'
   }catch(err){$('modelNotice').textContent=err.message}
   finally{working=false;modelRows()}
  })
  b.disabled=working||!ok||(runtime==='ollama'&&!h.online.ollama)
  const name=el('span',key,'truncate grow');name.title=key
  row.append(name,el('small',meta),b);$(installed?'installed':'downloads').append(row)
 }
 for(const m of items)rowFor(m.key,(m.key===h.model&&runtime===h.engine?'✓ ':'')+(m.fits?m.gb+' GB':'Too large'),true,m.fits)
 for(const m of h.downloads)if(!items.some(x=>x.key===m[runtime]))rowFor(m[runtime],'~'+m.gb+' GB',false)
}
$('checkMachine').onclick=machineRefresh
$('useMLX').onclick=()=>{runtime='mlx';modelRows()}
$('useOllama').onclick=()=>{runtime='ollama';modelRows()}
$('unload').onclick=async()=>{health(await rpc('unload'));$('modelNotice').textContent='';await loadProviders()}
const registry={
 Gmail:['google',[['search','Search mail','query'],['read','Read message','id'],['draft','Create draft','to subject body'],['send','Send email','to subject body']]],
 GitHub:['github',[['account','Check account'],['commits','Recent commits','repo'],['read','Read file','repo path'],['put','Commit file','repo path branch message sha text'],['issue','Create issue','repo title body'],['comment','Comment on issue','repo number body']]],
 'Hugging Face':['huggingface',[['search','Search models','query'],['model','Model details','repo'],['discussion','Start discussion','repo title text']]],
 Figma:['figma',[['call','Check account','','figma_whoami'],['call','Frame metadata','fileKey nodeId','figma_get_metadata'],['frame','Read frame with token','file node'],['comment','Post comment with token','file message']]],
 Canva:['canva',[['call','Find designs','query','canva_search-designs'],['call','Read design','design_id','canva_read-design'],['call','Create design','brief','canva_create-design'],['call','Generate image','prompt','canva_generate-image'],['call','Edit design','json','canva_edit-design']]],
 Drive:['google',[['folder','Browse folder','folder'],['file','Read file','id'],['create','Create text file','folder name text'],['rename','Rename file','id name']]],
 'Custom MCP':['mcp',[]]
}
const logos=[
 'gmail','github','huggingface','figma','canva','drive','mcp'
]
let app,svc,provider,actions=[],schemas={}
const picker=$('connector')
for(const [index,name] of Object.keys(registry).entries()){
 const logo=logos[index]
 const b=addButton(name,async()=>{
  app=name;svc=name.toLowerCase().replaceAll(' ','');provider=registry[name][0]
  actions=registry[name][1].slice();schemas={}
  $('resultBox').hidden=true;$('tools').querySelector('.bad')?.remove()
  for(const card of $('cards').children)card.classList.toggle('selected',card===b)
  $('accountPanel').hidden=provider==='mcp';$('mcpPanel').hidden=provider!=='mcp'
  if(provider==='mcp')return servers()
  $('serviceName').textContent=app;$('discover').hidden=!['Canva','Figma'].includes(app)
  picker.replaceChildren(...actions.map((a,i)=>new Option(a[1],i)));picker.onchange()
  await keyLabel()
 })
 b.className='appCard';b.id='card'+name.replaceAll(' ','')
 const tile=document.createElement('span');tile.className='appLogo';const img=document.createElement('img');img.src='logos/'+logo+'.png';img.alt='';img.loading='lazy';tile.append(img);b.prepend(tile)
 $('cards').append(b)
}
async function keyLabel(){
 const keys=await rpc('keyStatus')
 $('appKey').textContent=keys.includes(provider)?'Manage token':['github','figma','canva'].includes(provider)?'Optional token':'Add token'
}
$('appKey').onclick=async()=>{await rpc('keyEdit',{provider});await keyLabel()}
const hints={file:'File key',fileKey:'File key',node:'Node ID',nodeId:'Node ID',design_id:'Design ID',repo:'Owner/repository',folder:'Folder ID',sha:'Current SHA · blank for new file',id:'ID',json:'Arguments (JSON)'}
picker.onchange=()=>{
 $('params').replaceChildren()
 const [,label,fields,tool]=actions[picker.selectedIndex]
 if(schemas[tool]){
  const box=el('details','');box.append(el('summary','Parameters'),el('pre',JSON.stringify(schemas[tool],null,2)));$('params').append(box)
 }
 for(const field of (fields||'').split(' ').filter(Boolean)){
  const input=el(['body','text','json','brief','prompt'].includes(field)?'textarea':'input','')
  input.placeholder=hints[field]||field.charAt(0).toUpperCase()+field.slice(1);input.setAttribute('aria-label',input.placeholder)
  input.rows=field==='json'?5:3;input.dataset.field=field
  if(field==='json')input.value=JSON.stringify(Object.fromEntries((schemas[tool]?.required||['transaction_id']).map(k=>[k,''])),null,2)
  $('params').append(input)
 }
}
bindTool('discover','Actions',async()=>{
 if(!await confirmOnce('List '+app+' tools?','Use your existing sign-in.'))return
 schemas=await link(svc,'catalog')
 actions=registry[app][1].slice()
 for(const tool of Object.keys(schemas).sort())actions.push(['call',tool.slice(svc.length+1).replaceAll('-',' ').replaceAll('_',' '),'json',tool])
 picker.replaceChildren(...actions.map((a,i)=>new Option(a[1],i)));picker.selectedIndex=registry[app][1].length;picker.onchange()
})
bindTool('readMCP','Result',async()=>{
 const [action,label,,tool]=actions[picker.selectedIndex]
 let fields={}
 for(const x of $('params').querySelectorAll('[data-field]')){
  if(!x.value.trim()&&x.dataset.field!=='sha')throw Error('Enter '+x.placeholder+'.')
  fields[x.dataset.field]=x.value
 }
 if(fields.json)fields=JSON.parse(fields.json)
 if(!fields||Array.isArray(fields)||typeof fields!=='object')throw Error('Use a JSON object.')
 if(app==='Canva'&&tool&& !fields.user_intent)fields.user_intent=label
 if(!await confirmOnce(app+' · '+label+'?',(tool||action)+'\n'+JSON.stringify(fields,null,2)+'\nThis uses your account and may change data or use credits.'))return
 return link(svc,action,fields,{tool:tool||''})
})
let saved={}
async function servers(action='saved'){
 saved=await link('mcp',action,{name:action==='forget'?val('savedServers'):val('serverName'),url:val('endpoint')})
 $('savedServers').replaceChildren(new Option('New connection',''),...Object.keys(saved).map(n=>new Option(n,n)))
 if(action==='save')$('savedServers').value=val('serverName')
 $('savedServers').onchange()
}
$('savedServers').onchange=()=>{
 const name=val('savedServers');$('serverName').value=name;$('endpoint').value=saved[name]||'';$('forgetServer').disabled=!name
 $('toolName').value='';$('toolArgs').value='{}';$('mcpNames').replaceChildren()
}
$('saveServer').onclick=()=>servers('save')
$('forgetServer').onclick=()=>servers('forget')
for(const id of ['listTools','callTool'])bindTool(id,'MCP',async()=>{
 const url=val('endpoint'),tool=id==='listTools'?'':val('toolName'),args=tool?val('toolArgs'):'{}'
 if(id==='callTool'&&!tool)throw Error('Choose a tool.')
 JSON.parse(args)
 if(!await confirmOnce(tool?'Run tool?':'List tools?',url+'\n'+tool+'\n'+args+'\nThis server may change or share data.'))return
 const result=await link('mcp','run',{url,tool,args})
 if(!tool){try{$('mcpNames').replaceChildren(...JSON.parse(result).map(t=>new Option(t.name,t.name)))}catch{}}
 return result
})
let artId='',artTitle='',offset=0
function imagePage(create){
 $('iconOptions').hidden=true;$('maker').hidden=!create;$('gallery').hidden=create
 $('picture').hidden=$('artActions').hidden=true
 $('createTab').classList.toggle('selected',create)
 $('galleryTab').classList.toggle('selected',!create)
 $('resultBox').hidden=true
}
async function gallery(start=0){
 imagePage(false);offset=start
 const grid=$('gallery');grid.replaceChildren(el('small','Loading…'))
 const rows=await rpc('image',{action:'list',offset})
 grid.replaceChildren()
 if(!rows.length)grid.append(el('small','No images yet'))
 for(const item of rows){
  const pic=el('img','');pic.src=item.thumb;pic.alt=item.title;pic.loading='lazy'
  const b=addButton('',async()=>viewArt('data:image/png;base64,'+await rpc('image',{action:'get',image:item.id}),item.id,item.title))
  b.append(pic);b.title=item.title;grid.append(b)
 }
 if(offset)grid.append(addButton('Previous',()=>gallery(offset-40)))
 if(rows.length===40)grid.append(addButton('Next',()=>gallery(offset+40)))
}
window.viewArt=(url,id,title='Image')=>{
 if(!$('tools').open)openTool('art')
 imagePage(false);$('gallery').hidden=true;$('galleryTab').classList.remove('selected')
 artId=id.startsWith('data:')?'':id;artTitle=title
 $('picture').src=url;$('picture').hidden=$('artActions').hidden=false
 $('deleteArt').hidden=!artId;$('iconOptions').hidden=true
}
async function scaled(url,n,crop=false){
 const img=new Image();img.src=url;await img.decode()
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 const scale=crop?n/Math.max(img.width,img.height):Math.min(1,n/Math.max(img.width,img.height))
 const w=Math.round(img.width*scale),h=Math.round(img.height*scale)
 canvas.width=crop?n:w;canvas.height=crop?n:h;ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
 return canvas.toDataURL('image/png')
}
window.presentArt=async(url,title)=>{
 const id=temporary?'':await rpc('image',{action:'save',title,thumb:await scaled(url,180),png:url.split(',')[1]})
 viewArt(url,id,title)
}
window.addImageToChat=async(url,title)=>{
 if(!$('tools').open)openTool('art')
 await window.presentArt(url,title)
 const res=await rpc('postImage',{...data(),temporary,prior:temporary?messages:[],folders:activeFolders,image:temporary?url:artId,title})
 sid=res.sid;messages=res.messages;$('tools').close();await refresh();draw();controls()
 $('crumb').textContent=db.sessions.find(s=>s.id===sid)?.title||project.name
}
$('createTab').onclick=()=>imagePage(true)
$('galleryTab').onclick=()=>gallery()
document.addEventListener('click',e=>{if(e.target.closest('#images')&&!busy){openTool('art');gallery()}})
bindTool('importImage','Import',async()=>{
 const png=await rpc('localImage');if(png)await presentArt('data:image/png;base64,'+png,'Imported image')
})
$('postArt').onclick=async()=>{
 const res=await rpc('postImage',{...data(),temporary,prior:temporary?messages:[],folders:activeFolders,image:temporary?$('picture').src:artId,title:artTitle})
 if(artTitle===val('prompt'))$('prompt').value=''
 sid=res.sid;messages=res.messages;$('tools').close();await refresh();draw();controls()
 $('crumb').textContent=db.sessions.find(s=>s.id===sid)?.title||project.name
}
$('discussArt').onclick=async()=>{
 attachedImage=(await scaled($('picture').src,840)).split(',')[1]
 $('attachedName').textContent=context?'Image and text':'Image';$('attached').hidden=false;$('tools').close();$('prompt').focus()
}
$('iconArt').onclick=()=>$('iconOptions').hidden=!$('iconOptions').hidden
$('exportIcon').onclick=async()=>{
 const size=Number(val('iconSize'))
 await rpc('saveImage',{value:(await scaled($('picture').src,size,true)).split(',')[1],size})
}
$('deleteArt').onclick=async()=>{
 if(!await confirmOnce('Remove this image?','Also removes it from saved chats.'))return
 await rpc('image',{action:'remove',image:artId});draw();await gallery()
}
bindTool('canvaArt','Canva',async()=>{
 if(!(await rpc('keyStatus')).includes('canva'))await rpc('keyEdit',{provider:'canva'})
 if(!await confirmOnce('Create a Canva design?','Upload this PNG to Canva and open a new 1024 × 1024 design.'))return
 const url=await link('canva','upload',{}, {png:$('picture').src.split(',')[1]})
 await rpc('launch',{approved:true,value:url})
 return 'Opened in Canva'
})
})()
