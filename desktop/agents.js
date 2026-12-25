'use strict'
;(()=>{
const agents=(action,fields={})=>rpc('agents',{action,...fields})
const sessions=(action,fields={})=>rpc('sessions',{action,...fields})
const providers={groq:'Groq',openrouter:'OpenRouter',cloudflare:'Cloudflare'}
const store=()=>db.agents||{items:[{id:'main',name:'Main',children:[],model:'local'}],models:{}}
const items=()=>store().items
const get=id=>items().find(a=>a.id===id)
const model=m=>m==='local'?'This Mac · '+store().local:m==='free'?'OpenRouter Free':providers[store().models[m][0]]+' · '+store().models[m][1]
function reaches(id,target,seen=new Set()){
 if(id===target)return true
 if(seen.has(id))return false
 seen.add(id)
 return get(id)?.children.some(k=>reaches(k,target,seen))
}
function fill(id,selected){
 const box=$(id)
 box.replaceChildren(...items().map(a=>new Option(a.name,a.id)))
 box.value=get(selected)?selected:'main'
}
window.fillLeads=(id=$('lead').value)=>{fill('lead',id);$('lead').onchange()}
$('lead').onchange=()=>{
 const a=get($('lead').value)
 if(!a)return
 $('lead').title=a.name+' · '+model(a.model)+(a.children.length?' · '+a.children.length+' helpers':'')
 $('lead').classList.toggle('remote',items().some(x=>x.model!=='local'&&reaches(a.id,x.id)))
}
window.reviewAgent=async(agent,text,schedule=null)=>{
 const plan=await agents('preview',{agent,text})
 const list=[...new Set(plan.public.map(p=>p.provider))]
 if(schedule&&plan.public.some(p=>p.model!=='openrouter/free'))throw Error('Schedules support this Mac and OpenRouter Free.')
 if(!list.length&&!schedule)return {revision:plan.revision}
 const shown=plan.public.map(p=>p.name+' → '+providers[p.provider]+' · '+p.model+'\n'+p.value)
 if(list.length){
  const keys=await rpc('keyStatus')
  for(const key of list)if(!keys.includes(key)||key==='cloudflare'&&!keys.includes('account'))throw Error('Add '+providers[key]+' in Settings → Cloud.')
  shown.unshift('Only the text below is shared. Check your free plan and privacy settings.')
 }
 if(schedule){
  const note=schedule.clock==='cloud'?'Cloudflare gets a random ID and time.':'This Mac keeps time.'
  shown.unshift(get(agent).name+' · '+when(schedule.due)+' · '+schedule.repeat+'\n'+note+' Each run saves a new chat using this team as configured now.'+(list.length?'\nApprove the cloud text below for each run.':'\n\n'+text))
 }
 if(!await confirmOnce(schedule?'Schedule this session?':'Share this question?',shown.join('\n\n'),schedule?'Schedule':'Allow once'))return null
 return {revision:plan.revision,approved:true,providers:list}
}
function entry(parent,name,sub,fn,on=false){
 const b=el('button','','entry'+(on?' selected':''))
 b.append(el('span',name,'truncate'),el('small',sub,'truncate'))
 b.title=name+' · '+sub;b.onclick=fn;b.setAttribute('aria-pressed',String(on))
 $(parent).append(b)
}
function clear(id){$(id).querySelector('.bad')?.remove()}
let editing=''
function person(id){
 clear('people')
 const a=get(id)||{id:'',name:'',guide:'',model:'local',children:[]}
 editing=a.id
 $('rosterList').replaceChildren();$('helpers').replaceChildren()
 for(const x of items()){
  const desc=[x.id==='main'?'Default':'',x.model==='local'?'Mac':providers[store().models[x.model][0]],x.children.length?x.children.length+' helpers':'']
  entry('rosterList',x.name,desc.filter(Boolean).join(' · '),()=>person(x.id),x.id===editing)
  if(reaches(x.id,editing))continue
  const label=el('label','','row'),box=el('input','')
  box.type='checkbox';box.value=x.id;box.checked=a.children.includes(x.id)
  label.append(box,el('span',x.name,'truncate grow'),el('small',x.model==='local'?'Mac':'Cloud'))
  $('helpers').append(label)
 }
 if(!$('helpers').childElementCount)$('helpers').append(el('small','Create another agent to add a helper.'))
 $('personName').value=a.name;$('personGuide').value=a.guide
 $('personModel').replaceChildren(...['local',...Object.keys(store().models)].map(m=>new Option(model(m),m)))
 $('personModel').value=a.model
 $('personModel').onchange()
 $('removePerson').hidden=!id||id==='main'
 $('usePerson').textContent=id?'Use in chat':'Create & use'
 $('people').querySelector('.body').scrollTop=0
 if(!id)$('personName').focus()
}
$('personModel').onchange=()=>{
 $('personHint').textContent=$('personModel').value==='local'?'The lead checks helper replies on your Mac.':'Cloud sees only instructions and the new question. Teams combine replies on your Mac.'
}
$('agents').onclick=()=>{person($('lead').value);dialog('people')}
$('newPerson').onclick=()=>person('')
async function save(use){
 clear('people')
 const children=[...$('helpers').querySelectorAll('input:checked')].map(x=>x.value)
 const agent=await agents('save',{agent:editing,name:$('personName').value,guide:$('personGuide').value,model:$('personModel').value,children})
 await refresh()
 if(use){fillLeads(agent);$('people').close();$('prompt').focus()}
 else {person(agent);$('personHint').textContent='Saved on this Mac.'}
}
$('savePerson').onclick=()=>save(false)
$('usePerson').onclick=()=>save(true)
$('removePerson').onclick=async()=>{
 if(!await confirmOnce('Delete '+get(editing).name+'?','Existing chats and saved sessions stay unchanged.','Delete'))return
 await agents('delete',{agent:editing});await refresh();person('main')
}
const when=t=>new Date(t*1000).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const label={pending:'Scheduled',running:'Running',done:'Completed',failed:'Needs attention',paused:'Paused',arming:'Scheduling'}
let dates=[],selected='',hasClock=false
function list(){
 $('dateList').replaceChildren()
 for(const d of dates)entry('dateList',d.text,label[d.state]+' · '+when(d.due),()=>detail(d),selected===d.id)
 if(!dates.length)$('dateList').append(el('small','No sessions yet'))
}
function detail(d){
 clear('calendar');selected=d.id;list()
 $('dateEditor').hidden=true;$('dateDetail').hidden=false
 $('dateState').textContent=label[d.state]+' · '+when(d.due)
 $('dateTitle').textContent=d.name
 $('datePrompt').textContent=d.text
 $('dateInfo').textContent=[d.repeat,d.zone,d.clock==='cloud'?'Cloudflare clock':'Mac clock',d.cloud?'Cloud AI':'Local AI'].join(' · ')
 $('dateError').textContent=d.detail
 $('toggleDate').hidden=!['paused','pending','failed'].includes(d.state)
 $('toggleDate').textContent=d.state==='pending'?'Pause':d.state==='failed'?'Retry':'Resume'
 $('openReply').hidden=!d.sid
 $('removeDate').disabled=d.state==='running'
 $('toggleDate').onclick=()=>change(d,d.state==='pending'?'pause':'resume')
 $('removeDate').onclick=()=>change(d,'remove')
 $('copyDate').onclick=()=>compose(d)
 $('openReply').onclick=async()=>{
  await refresh()
  $('calendar').close()
  await select(db.projects.find(x=>x.chat),d.sid)
 }
}
async function load(id=selected){
 dates=await sessions('list')
 const d=dates.find(x=>x.id===id)
 if(d)detail(d)
 else if(id||$('dateEditor').hidden)compose()
 else list()
}
async function change(d,action){
 if(action!=='pause'){
  const details=action==='remove'?'Saved chats will stay.':'Missed one-time sessions run now. Recurring sessions resume at their next time.'+(d.cloud?' This uses the saved cloud approval.':'')
  if(!await confirmOnce(action==='remove'?'Remove session?':'Resume session?',details,action==='remove'?'Remove':'Continue'))return
 }
 const note=await sessions(action,{session:d.id,approved:true,clock:d.clock})
 await load()
 if(note)error(Error(note))
}
window.clockState=keys=>{
 hasClock=keys.includes('clock')
 $('clockStatus').textContent=hasClock?'Saved':''
 $('clockEdit').textContent=hasClock?'Manage':'Enter code'
 $('clockSetup').hidden=hasClock
 $('clockConnect').hidden=hasClock
 $('saveDate').disabled=!hasClock&&$('dateSource').value==='cloud'
}
$('clockSetup').onclick=async()=>{
 $('clockSetup').disabled=true;$('clockSetup').textContent='Connecting…'
 try {clockState(await rpc('clockSetup'))}
 finally{$('clockSetup').disabled=false;$('clockSetup').textContent='Set up'}
}
$('clockEdit').onclick=async()=>clockState(await rpc('keyEdit',{provider:'clock'}))
$('clockConnect').onclick=()=>{$('calendar').close();$('settings').click();showPrefs(4)}
$('dateSource').onchange=()=>{
 const cloud=$('dateSource').value==='cloud'
 $('clockHint').hidden=!cloud
 $('saveDate').disabled=cloud&&!hasClock
}
function compose(d={}){
 clear('calendar');selected='';list()
 $('dateEditor').hidden=false;$('dateDetail').hidden=true
 fill('dateAgent',d.agent||$('lead').value)
 $('dateText').value=d.text||''
 const soon=new Date(Date.now()+3600000)
 $('dateTime').value=new Date(+soon-soon.getTimezoneOffset()*60000).toISOString().slice(0,16)
 $('dateRepeat').value=d.repeat||'once'
 $('dateSource').value=d.clock||(hasClock?'cloud':'mac')
 $('dateSource').onchange()
 $('dateHint').textContent='Runs while kstudio is open. Missed sessions catch up once. Replies appear in Chats.'
}
$('schedule').onclick=async()=>{
 $('sessionDot').hidden=true
 clockState(await rpc('keyStatus'))
 dates=await sessions('list')
 compose()
 if(dates.length)detail(dates[0])
 dialog('calendar')
}
$('newDate').onclick=()=>compose()
$('refreshDates').onclick=()=>load()
$('saveDate').onclick=async()=>{
 clear('calendar')
 const agent=$('dateAgent').value,text=$('dateText').value.trim(),due=Math.floor(Date.parse($('dateTime').value)/1000)
 if(!text)throw Error('Enter a task.')
 if(!due||due<=Date.now()/1000)throw Error('Choose a future time.')
 if(!settings.history)throw Error('Enable Save chat history in Settings.')
 const data={agent,text,due,clock:$('dateSource').value,repeat:$('dateRepeat').value,zone:Intl.DateTimeFormat().resolvedOptions().timeZone}
 $('saveDate').disabled=true
 try{
  const approved=await reviewAgent(agent,text,data)
  if(!approved)return
  await sessions('save',{...data,...approved})
  const prev=dates;dates=await sessions('list')
  const created=dates.find(x=>!prev.some(y=>x.id===y.id))
  if(created)detail(created);else list()
 }finally{$('dateSource').onchange()}
}
window.sessionUpdate=async()=>{
 $('sessionDot').hidden=$('calendar').open
 await refresh()
 if($('calendar').open)await load()
}
})()
