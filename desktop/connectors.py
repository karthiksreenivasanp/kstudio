"""A single reviewed MCP call routed through the existing local CLI."""
import http.server as http,json,subprocess as sp,threading,tempfile,os,sys,uuid,re
from pathlib import Path
def call(tool,value,cli,env,custom=False):
 service=tool.split('_')[0]
 if custom:
  if service not in ('figma','canva') or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',tool):raise ValueError('Invalid tool')
  args=value
 elif tool=='figma_get_metadata':
  key,_,node=value.partition(' ')
  if not re.fullmatch('[a-zA-Z0-9_-]+',key) or not re.fullmatch('[0-9]+:[0-9]+',node):raise ValueError('Enter file key, space, node ID such as 10:3.')
  args=dict(fileKey=key,nodeId=node)
 elif tool=='figma_whoami':args={}
 elif tool=='canva_search-designs':args=dict(query=value)
 elif tool=='canva_get-design-pages':args=dict(design_id=value,offset=1,limit=2,user_intent='Read first two presentation pages')
 elif tool=='github_list_commits':
  if not re.fullmatch(r'[\w.-]+/[\w.-]+',value):raise ValueError('Enter owner/repository')
  owner,repo=value.split('/');args=dict(owner=owner,repo=repo,perPage=5)
 elif tool=='playwright_browser_tabs':args=dict(action='list')
 else:raise ValueError('Unsupported tool')
 service=tool.split('_')[0];token=uuid.uuid4().hex;results=[];sent=[];found={}
 class Test(http.BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def do_POST(self):
   if not self.path.startswith('/'+token+'/') or int(self.headers['Content-Length'])>4000000:return self.send_error(403)
   data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
   names=[t.get('function',{}).get('name','') for t in data.get('tools',[])]
   tools=[n for n in names if n.startswith(service+'_')]
   for t in data.get('tools',[]):
    f=t.get('function',{})
    if f.get('name') in tools:found[f['name']]=f.get('parameters',{})
   responses=[x for x in data['messages'] if x['role']=='tool']
   name=next((n for n in tools if n.replace('-','_') ==tool.replace('-','_')),None)
   if responses:
    results.append(str(responses[-1]['content']))
   call=bool(name and not responses and not sent and tool!=service+'_catalog')
   if call:
    sent.append(name)
    delta=dict(role='assistant',tool_calls=[dict(index=0,id='call_check',type='function',function=dict(name=name,arguments=json.dumps(args)))])
   else:delta=dict(role='assistant',content='End of local protocol test.')
   self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
   for part,finish in [(delta,None),({},'tool_calls' if call else 'stop')]:
    obj=dict(id='chatcmpl-check',object='chat.completion.chunk',created=1797618226,model='check',choices=[dict(index=0,delta=part,finish_reason=finish)])
    self.wfile.write(('data: '+json.dumps(obj)+'\n\n').encode())
   self.wfile.write(b'data: [DONE]\n\n')
 with http.HTTPServer(('127.0.0.1',0),Test) as srv,tempfile.TemporaryDirectory() as tmp:
  threading.Thread(target=srv.serve_forever,daemon=True).start()
  names=[tool,tool.replace('-','_')]
  if tool==service+'_catalog':
   names=[service+'_*'] if service!='figma' else ['figma_'+name for name in ('create_session','whoami','get_metadata','get_screenshot','get_design_context','get_variable_defs','get_figjam','generate_diagram','generate_figma_design','use_figma','get_code_connect_map','add_code_connect_map','create_design_system_rules')]
  rules=[dict(action='*',resource='*',effect='deny')]+[dict(action=n,resource='*',effect='allow') for n in names]
  cfg=dict(providers={'localcheck':dict(name='Local tool verifier',package='@opencode/ai/providers/openai-compatible',settings=dict(baseURL=f'http://127.0.0.1:{srv.server_port}/{token}/v1',encoding='none'),models={'check':dict(name='check',limit=dict(context=32768,output=1024))})},agents={'connectioncheck':dict(mode='primary',description='Local verifier',model='localcheck/check',permissions=rules,steps=3)},mcp=dict(servers={service:dict(type='remote',url=f'https://mcp.{service}.com/mcp',codemode=False)}))
  cfg['mcp']['servers']={k:dict(disabled=True) for k in json.loads((Path.home()/'.config/opencode/opencode.json').read_text())['mcp']['servers'] if k!=service}
  if service in ('figma','canva'):cfg['mcp']['servers'][service]=dict(type='remote',url=f'https://mcp.{service}.com/mcp',codemode=False)
  (Path(tmp)/'opencode.json').write_text(json.dumps(cfg))
  try:p=sp.run(['opencode','run','--standalone','--archived','--title','Local connection check','--format','json','--agent','connectioncheck','--model','localcheck/check','Check connection'],cwd=tmp,env=env,capture_output=True,timeout=55)
  finally:srv.shutdown()
  if tool==service+'_catalog' and found:return found
  if not results or p.returncode:raise ValueError('No result. Check sign-in and verify changes before retrying.')
  return results[-1][:12000]

def endpoint(address):
 """Streamable HTTP, IPv4 loopback only. No ambient credentials, redirects, or shell."""
 import http.client,urllib.parse
 u=urllib.parse.urlsplit(address)
 if u.scheme!='http' or u.hostname!='127.0.0.1' or u.username or u.password or not u.port or u.port<1024 or not u.path.startswith('/mcp') or u.query or u.fragment:
  raise ValueError('Use http://127.0.0.1:PORT/mcp with no credentials or query.')
 return u
def loopback(address,tool,payload):
 import http.client
 u=endpoint(address)
 headers={'Accept':'application/json, text/event-stream','Content-Type':'application/json'}
 def post(method,params,seq):
  msg=dict(jsonrpc='2.0',method=method,params=params)
  if seq:msg['id']=seq
  conn=http.client.HTTPConnection('127.0.0.1',u.port,timeout=15)
  try:
   conn.request('POST',u.path,json.dumps(msg),headers)
   r=conn.getresponse()
   if not 200<=r.status<300:raise ValueError('Local MCP returned HTTP '+str(r.status))
   if r.getheader('Mcp-Session-Id'):headers['Mcp-Session-Id']=r.getheader('Mcp-Session-Id')
   if not seq:return
   if 'text/event-stream' in r.getheader('Content-Type',''):
    for _ in range(100):
     line=r.readline(512000)
     if not line:break
     if line.startswith(b'data:'):
      response=json.loads(line[5:])
      if response.get('id')==seq:break
    else:raise ValueError('No MCP response.')
   else:response=json.loads(r.read(512000))
   if response.get('id')!=seq or 'result' not in response:raise ValueError('MCP rejected the request.')
   return response['result']
  finally:conn.close()
 init=post('initialize',dict(protocolVersion='2025-06-18',capabilities={},clientInfo=dict(name='kstudio',version='2')),1)
 headers['MCP-Protocol-Version']=init['protocolVersion']
 post('notifications/initialized',{},None)
 tools=post('tools/list',{},2)['tools']
 if not tool:return json.dumps(tools,ensure_ascii=False,indent=2)[:18000]
 if tool not in [v['name'] for v in tools]:raise ValueError('Select a listed MCP tool.')
 args=json.loads(payload)
 if not isinstance(args,dict):raise ValueError('Enter a JSON object.')
 return json.dumps(post('tools/call',dict(name=tool,arguments=args),3),ensure_ascii=False,indent=2)[:18000]
