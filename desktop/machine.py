"""Model selection is restricted to local inventories. Downloads require a separate user action."""
import http.client,json,shutil,re,subprocess as sp
from pathlib import Path
import engines
from studio import require
def spec():
 ram=int(sp.check_output(['/usr/sbin/sysctl','-n','hw.memsize']))/2**30
 vm=sp.check_output(['/usr/bin/vm_stat'],text=True)
 page=int(re.search(r'page size of (\d+)',vm)[1])
 stats={k:int(n) for k,n in re.findall(r'^([^:\n]+):\s+(\d+)',vm,re.M)}
 used=sum(stats.get(k,0) for k in ('Anonymous pages','Pages wired down','Pages occupied by compressor'))*page/2**30
 return dict(ram=round(ram),used=round(used,1),chip=sp.check_output(['/usr/sbin/sysctl','-n','machdep.cpu.brand_string'],text=True).strip(),disk=round(shutil.disk_usage(Path.home()).free/2**30))
def models(b,engine,start=False):
 if engine=='mlx':
  if start:engines.start()
  try:return [(m['key'],m['size_bytes']) for m in engines.models() if m['type']=='llm' and m.get('max_context_length',4096)>=4096]
  except ConnectionRefusedError:
   if not engines.CLI.exists():return []
   items=json.loads(sp.check_output([engines.CLI,'ls','--json'],stderr=sp.DEVNULL,timeout=25))
   return [(m['modelKey'],m['sizeBytes']) for m in items if m['type']=='llm' and m.get('maxContextLength',4096)>=4096]
 try:return [(m['name'],m['size']) for m in b.local('tags')['models'] if allowed(m)]
 except ConnectionRefusedError:
  offline=[]
  root=Path.home()/'.ollama/models/manifests/registry.ollama.ai'
  for f in root.glob('*/*/*'):
   if not f.is_file() or f.is_symlink() or f.stat().st_size>2500000:continue
   try:
    size=sum(layer['size'] for layer in json.loads(f.read_text())['layers'])
    name=(f.parent.parent.name+'/' if f.parent.parent.name!='library' else '')+f.parent.name+':'+f.name
    if allowed(dict(name=name,size=size)):offline.append((name,size))
   except (OSError,ValueError,KeyError):continue
  return offline
def allowed(m):
 return not (m.get('remote_model') or m.get('remote_host') or 'cloud' in m['name'].lower() or 'embed' in m['name'].lower()) and m['size']>10000000
def selected(b):
 f=b.store/'models.json'
 d=json.loads(f.read_text()) if f.exists() else {}
 return dict(mlx=d.get('mlx','google/gemma-4-12b'),ollama=d.get('ollama','gemma4:12b'))
def init(b):
 d=selected(b);engines.MODEL=d['mlx'];b.MODEL=d[b.engine()]
def presets(b,level):
 info=spec()
 cap=info['ram']*.54
 catalog=[('qwen/qwen3-1.7b','qwen3:1.7b',1.5),('qwen/qwen3-4b','qwen3:4b',3),('qwen/qwen3-8b','qwen3:8b',5.5),('google/gemma-4-12b','gemma4:12b',8)]
 entries=[];online={}
 for e in ('mlx','ollama'):
  try:
   values=models(b,e);online[e]=True
   if e=='ollama':
    try:b.local('tags')
    except ConnectionRefusedError:online[e]=False
  except Exception:values=[];online[e]=False
  for k,size in values:
   entries.append(dict(engine=e,key=k,gb=round(size/1e9,2),fits=0<size<=cap*2**30))
 current=selected(b)[b.engine()]
 weight=next((x['gb'] for x in entries if x['key']==current and x['engine']==b.engine()),cap)
 mode='High' if level=='1' and weight<=info['ram']*.30 else 'Balanced'
 return info|dict(model=current,engine=b.engine(),options=entries,online=online,recommend=mode,downloads=[dict(mlx=a,ollama=o,gb=g) for a,o,g in catalog if g<=cap and info['disk']>g+4])
def run(b,r):
 action=r['action']
 if action=='info':return presets(b,b.health()['pressure'])
 require(b.lock.acquire(False),'Wait for the current task.')
 try:
  e,k=r['engine'],r['key']
  require(e in ('mlx','ollama'),'Choose a runtime.')
  if action=='download':
   require(r.get('approved') is True and any(x[e]==k for x in presets(b,'1')['downloads']),'Select a compatible model.')
   if e=='mlx':
    require(engines.CLI.exists(),'Install LM Studio first.')
    args=[engines.CLI,'get',k,'--mlx','-y']
   else:args=['/usr/local/bin/ollama','pull',k]
   p=sp.run(args,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL,timeout=1800)
   require(p.returncode==0,'Check network, model availability and local runtime.')
   return True
  require(action=='select','Unknown model action.')
  require(not b.health()['loaded'],'Unload the current model first.')
  try:sizes=dict(models(b,e,True))
  except ConnectionRefusedError:raise ValueError('Start '+('Ollama' if e=='ollama' else 'LM Studio')+' first.')
  require(k in sizes and 0<sizes[k]<=spec()['ram']*.54*2**30 and not k.startswith('-'),'Select an installed model that fits.')
  if e=='ollama':require(not b.local('ps')['models'],'Unload other Ollama models first.')
  else:require(not engines.inventory()[1],'Unload other LM Studio models first.')
  d=selected(b);d[e]=k
  for file,value in [('models.json',json.dumps(d)),('engine',e)]:
   tmp=b.store/(file+'.tmp');tmp.write_text(value);tmp.replace(b.store/file)
  init(b)
  if r.get('load'):
   h=b.ready()
   require(h['pressure']=='1' and h['installed'] and not h['loaded'] and not b.other_engine(),'Selected. Check memory and other running models.')
   if e=='mlx':engines.load(b.preferences()['keep'] or 60)
   else:b.local('generate',dict(model=k,keep_alive=b.preferences()['keep'] or 60,options={'num_ctx':4096},stream=False))
   require(k in b.health()['loaded'],'Could not verify model load.')
  return True
 finally:b.lock.release()
