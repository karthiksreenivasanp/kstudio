"""Local LM Studio adapter. No remote endpoints or model downloads."""
import http.client,json,subprocess as sp,threading
from pathlib import Path
CLI=Path.home()/'.lmstudio/bin/lms'
MODEL='google/gemma-4-12b'
ID='kstudio-gemma'
def lms(*args):
 p=sp.run([CLI,*args],stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL,timeout=100)
 if p.returncode:raise ValueError('LM Studio could not complete the request. Check its local server and model.')
def models():
 c=http.client.HTTPConnection('127.0.0.1',1234,timeout=3)
 try:
  c.request('GET','/api/v1/models')
  r=c.getresponse()
  if r.status!=200:raise ValueError('Check LM Studio server access.')
  return json.load(r)['models']
 finally:c.close()
def inventory():
 data=models()
 available=any(m['key']==MODEL and m['type']=='llm' for m in data)
 loaded=[(i['id'] if m['key']==MODEL and i['config'].get('context_length')==4096 and i['config'].get('parallel')==1 else 'another model') for m in data for i in m.get('loaded_instances',[])]
 return available,loaded
def load(ttl):
 lms('load',MODEL,'-c','4096','--parallel','1','--ttl',str(ttl),'--identifier',ID,'-y')
def start():
 try:return inventory()
 except ConnectionRefusedError:
  if not CLI.is_file():raise ValueError('Install LM Studio and its lms CLI first.')
  lms('server','start','--bind','127.0.0.1','--port','1234')
  return inventory()
def stream(response):
 for line in response:
  if not line.startswith(b'data: '):continue
  if line.strip()==b'data: [DONE]':break
  d=json.loads(line[6:])['choices'][0]
  yield json.dumps(dict(message=dict(content=d['delta'].get('content') or ''),done=bool(d.get('finish_reason')),done_reason=d.get('finish_reason')))
def chat(body):
 ready,loaded=inventory()
 if not ready or set(loaded)-{ID}:raise ValueError('Unload other LM Studio models.')
 if not loaded:load(body['keep_alive'] or 60)
 if inventory()[1]!=[ID]:raise ValueError('Could not verify the local session.')
 payload=dict(model=ID,messages=body['messages'],stream=True,max_tokens=body['options']['num_predict'],temperature=body['options']['temperature'])
 if MODEL=='google/gemma-4-12b':payload['reasoning_effort']='none'
 if 'format' in body:payload['response_format']=dict(type='json_schema',json_schema=dict(name='result',schema=body['format'],strict=True))
 c=http.client.HTTPConnection('127.0.0.1',1234,timeout=150)
 try:
  c.request('POST','/v1/chat/completions',json.dumps(payload),{'Content-Type':'application/json'})
  r=c.getresponse()
  if r.status!=200:raise ValueError('LM Studio rejected this request. Try a shorter prompt.')
  return c,stream(r)
 except Exception:c.close();raise
