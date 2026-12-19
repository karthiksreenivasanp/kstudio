'use strict'
;(()=>{
 const prefs=['dryRun','readPixels','controlSpeak']
 const permissions={access:'Accessibility',mic:'Microphone',speech:'Speech recognition',screen:'Screen recording · optional'}
 window.macProgress=(title,detail,on)=>{
  $('macLive').classList.toggle('active',on)
  $('macStage').textContent=title;$('macDetail').textContent=detail
  $('talkNow').textContent=on?'Stop task':'Start talking'
  $('talkNow').dataset.active=on?'yes':'no'
  $('runNow').disabled=on
 }
 const update=async()=>{
  const state=await rpc('macInfo')
  const picker=$('macTarget'),pid=picker.value
  picker.replaceChildren(new Option('Open an app by name',''),...state.targets.map(t=>new Option(t.name,t.pid)))
  if(state.targets.some(t=>t.pid===pid))picker.value=pid
  window.macProgress(state.stage,state.detail,state.active)
  $('macState').textContent=(state.active?'Working':'Ready')+' · '+(state.planner?'Apple Intelligence available':'Apple Intelligence unavailable')+' · '+(state.device?'On-device speech supported':'On-device speech unavailable')
  $('macKeys').textContent=state.keys?'⌃⌥Space to talk  ·  ⌃⌥Esc to stop':'Shortcut unavailable. Use the companion controls.'
  $('macPermissions').replaceChildren()
  for(const [key,title] of Object.entries(permissions)){
   const row=el('div','','row'),name=el('span',title,'grow'),b=el('button',state[key]?'Allowed ✓':'Enable…')
   b.disabled=state[key];b.onclick=async()=>{await rpc('macRequest',{name:key});await update()}
   row.append(name,b);$('macPermissions').append(row)
  }
  for(const id of prefs)$(id).checked=state[id]
  $('macReport').textContent=[...state.trace,state.result].filter(Boolean).join('\n')||'No tasks yet. Activity stays in memory.'
 }
 $('macButton').onclick=()=>{dialog('mac');update()}
 $('startVoice').onclick=async()=>{if(!$('mac').open)dialog('mac');await update();$('talkNow').click()}
 $('talkNow').onclick=()=>$('talkNow').dataset.active==='yes'?rpc('macStop'):rpc('macTalk',{pid:$('macTarget').value})
 $('runNow').onclick=()=>{
  const text=$('macInput').value.trim()
  if(text)rpc('macRun',{text,pid:$('macTarget').value})
  else $('macInput').focus()
 }
 $('macInput').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('runNow').click()}
 $('macRefresh').onclick=update
 for(const name of prefs)$(name).onchange=async()=>{await rpc('macPref',{name,value:$(name).checked});await update()}
 window.addEventListener('focus',()=>{if($('mac').open)update()})
})()
