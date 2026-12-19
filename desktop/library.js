'use strict'
;(()=>{
 const picker=$('skillList')
 async function load(name){
  const names=await rpc('skills')
  picker.replaceChildren(new Option('No skill',''),...names.map(n=>new Option(n,n)))
  picker.value=name||''
  await picker.onchange()
 }
 picker.onchange=async()=>{
  const name=picker.value,content=name?await rpc('viewSkill',{name}):'Use standard Gemma chat.'
  if(name===picker.value)$('skillPreview').textContent=content
 }
 $('skill').onclick=async()=>{
  if(busy)return
  dialog('skills');await load($('skill').dataset.name)
 }
 $('useSkill').onclick=()=>{
  $('skill').dataset.name=picker.value;$('skill').textContent=picker.value||'Skills';$('skills').close()
 }
 $('createSkill').onclick=async()=>{
  const name=await rpc('createSkill',{name:$('skillName').value,value:$('skillBody').value})
  $('skillName').value=$('skillBody').value='';$('skills').querySelector('details').open=false
  await load(name)
 }
 let current='',frame=0,animation
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const hero=$('hero'),sprite=el('img','')
 sprite.alt='';hero.replaceChildren(sprite)
 function update(){
  clearTimeout(animation)
  if(!current||current==='Off'||document.hidden||$('landing').hidden)return
  const index=reduced.matches?0:frame%14===9?4:frame%4
  sprite.src='sprites/'+current+index+'.png'
  frame++
  if(!reduced.matches)animation=setTimeout(update,index===4?145:520)
 }
 function wave(){
  if(reduced.matches)return
  clearTimeout(animation)
  let step=6
  function next(){
   if(step===10)return update()
   sprite.src='sprites/'+current+(step++)+'.png'
   animation=setTimeout(next,130)
  }
  next()
 }
 hero.onmouseenter=wave
 hero.onclick=()=>{$('settings').click();showPrefs(2);$('pet').focus()}
 document.addEventListener('visibilitychange',update)
 new MutationObserver(update).observe($('landing'),{attributes:true,attributeFilter:['hidden']})
 reduced.onchange=update
 window.paintPet=name=>{
  current=name;hero.hidden=name==='Off';hero.setAttribute('aria-label',name+' · change companion')
  update()
  rpc('companion',{name,show:settings.floating}).catch(error)
 }
 window.activity=(title,detail,state='idle')=>{
  if(settings?.floating&&settings.pet!=='Off')rpc('activity',{title,detail,state}).catch(()=>{})
 }
 window.fromPet=async(action,text)=>{
  if(action==='hide'){
   settings=await rpc('prefs',{value:{...settings,floating:false}})
   theme();return
  }
  if(action==='mac'&&$('mac').open)return
  if($('mac').open)$('mac').close()
  if(!project||busy||document.querySelector('dialog[open]'))return activity('Action paused','Finish the current task first')
  if(action==='new'){
   if(temporary&&messages.length)return activity('Temporary chat','Use New chat in kstudio to switch')
   $('chat').click();activity('New chat','Ready for a message')
  }else if(action==='prefs')$('settings').click()
  else if(action==='mac')$('macButton').click()
  else if(action==='apps')$('studio').click()
  else if(action==='safari'){$('safariOpen').click();$('url').value=text}
  else if(action==='selection'){
   if(context)return activity('Attachment already present','Clear it before selecting again')
   attach(new TextDecoder().decode(new TextEncoder().encode(text).slice(0,5200)),'Screen text · Local excerpt')
   if(!$('prompt').value)$('prompt').value='Explain the text in this selection and suggest the next step.'
   $('prompt').focus();activity('Screen text ready','Review and send in kstudio')
  }else if(action==='draft'){
   $('prompt').value+=($('prompt').value?' ':'')+text
   $('prompt').focus();window.dictated=true
  }
 }
 if(settings)window.paintPet(settings.pet)
})()
