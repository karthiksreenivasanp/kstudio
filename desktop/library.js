'use strict'
;(()=>{
 const list=$('skillList')
 let selected=new Set()
 window.selectedSkills=()=>[...selected]
 window.resetSkills=()=>{selected.clear();$('skill').dataset.name=''}
 async function load(extra){
  const names=await rpc('skills')
  const draft=new Set(selected)
  if(extra)draft.add(extra)
  list.replaceChildren();$('skillPreview').textContent=''
  for(const name of names){
   const row=el('label','','row'),check=el('input',''),see=el('button','View')
   check.type='checkbox';check.checked=draft.has(name)
   check.onchange=()=>{if(check.checked)draft.add(name);else draft.delete(name)}
   see.onclick=async e=>{e.preventDefault();$('skillPreview').textContent=await rpc('viewSkill',{name})}
   row.append(check,el('span',name,'grow'),see);list.append(row)
  }
  $('useSkill').onclick=()=>{
   if(draft.size>8)return error(Error('Choose up to 8 skills.'))
   selected=draft;$('skill').dataset.name=selected.size>1?selected.size+' skills':[...selected][0]||''
   $('skills').close()
  }
 }
 $('skill').onclick=async()=>{if(!busy){dialog('skills');await load()}}
 $('createSkill').onclick=async()=>{
  const name=await rpc('createSkill',{name:$('skillName').value,value:$('skillBody').value})
  $('skillName').value=$('skillBody').value='';$('skills').querySelector('details').open=false
  selected=new Set([...list.querySelectorAll('input:checked')].map(x=>x.nextSibling.textContent))
  await load(name)
 }
})()
