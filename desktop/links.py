"""One approved request at a time. No ambient proxies or HTTP redirects."""
import base64,email.message,http.client,json,re,subprocess,time,urllib.parse as url
import studio,connectors
from studio import require,short

def api(host,path,key,method='GET',body=None,headers=None,raw=False):
 require(key,'Add an access token first.')
 h={'Authorization':'Bearer '+key,'Accept':'application/json','User-Agent':'kstudio/9'}
 if isinstance(body,dict):
  body=json.dumps(body).encode();h['Content-Type']='application/json'
 h.update(headers or {})
 c=http.client.HTTPSConnection(host,timeout=28)
 try:
  c.request(method,path,body,h)
  r=c.getresponse()
  require(200<=r.status<300,'Check token and permissions.' if r.status in [401,403] else 'Service returned HTTP '+str(r.status)+'. Check before retrying.')
  if raw:return r.read(25000).decode('utf8','replace')
  data=r.read(2000000)
  return json.loads(data) if data else 'Done'
 finally:c.close()
def ident(v):
 require(isinstance(v,str) and re.fullmatch('[a-zA-Z0-9_-]{1,180}',v),'Check the ID.')
 return v
def repo(v):
 require(re.fullmatch(r'[\w-][\w.-]*/[\w-][\w.-]*',v,re.ASCII),'Use owner/repository.')
 return v
def drivefile(k,i,mime):
 path='/drive/v3/files/'+ident(i)
 if mime.startswith('application/vnd.google-apps.'):
  target={'document':'text/plain','spreadsheet':'text/csv','presentation':'text/plain'}.get(mime.split('.')[-1])
  require(target,'Choose a text file or Google document.')
  path+='/export?'+url.urlencode({'mimeType':target})
 else:
  require(mime.startswith('text/') or mime=='application/json','Choose a text file.')
  path+='?alt=media'
 return api('www.googleapis.com',path,k,raw=True)
def drive(k,action,d):
 base='/drive/v3/files';host='www.googleapis.com'
 if action in ('folder','snapshot'):
  folder=ident(d['folder'])
  files=api(host,base+'?'+url.urlencode(dict(q="'"+folder+"' in parents and trashed = false",fields='files(id,name,mimeType,size)',pageSize=40,orderBy='modifiedTime desc')),k)['files']
  if action=='folder':return files
  blocks=[]
  for f in files:
   if not re.search('(?i)secret|token|credential|password|^\\.|private.?key',f['name']) and (f['mimeType'].startswith('text/') or f['mimeType'] in ('application/json','application/vnd.google-apps.document','application/vnd.google-apps.spreadsheet','application/vnd.google-apps.presentation')):
    blocks.append(short(f['name']+'\n'+drivefile(k,f['id'],f['mimeType']),4800))
   if len(blocks)==10:break
  require(blocks,'No supported documents in this folder.')
  return dict(drive=folder,text='\n---\n'.join(blocks))
 if action=='file':
  i=ident(d['id']);mime=api(host,base+'/'+i+'?fields=mimeType',k)['mimeType']
  return drivefile(k,i,mime)
 if action=='create':
  meta=json.dumps(dict(name=d['name'],parents=[ident(d['folder'])]))
  body=('--ks9\r\nContent-Type: application/json\r\n\r\n'+meta+'\r\n--ks9\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n'+d['text']+'\r\n--ks9--').encode()
  return api(host,'/upload'+base+'?uploadType=multipart',k,'POST',body,{'Content-Type':'multipart/related; boundary=ks9'})
 if action=='rename':return api(host,base+'/'+ident(d['id']),k,'PATCH',{'name':d['name']})
 raise ValueError('Unknown Drive action.')
def gmail(k,action,d):
 base='/gmail/v1/users/me/';host='gmail.googleapis.com'
 if action=='search':
  hits=api(host,base+'messages?'+url.urlencode(dict(q=d['query'],maxResults=5)),k)
  return [api(host,base+'messages/'+ident(x['id'])+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From',k) for x in hits.get('messages',[])]
 if action=='read':
  msg=api(host,base+'messages/'+ident(d['id'])+'?format=full',k)
  def texts(node):
   if node.get('mimeType')=='text/plain' and not node.get('filename'):
    yield base64.urlsafe_b64decode(node['body'].get('data','')+'===').decode('utf8','replace')
   for child in node.get('parts',[]):yield from texts(child)
  return '\n'.join(texts(msg['payload'])) or msg.get('snippet','No text.')
 if action in ('draft','send'):
  msg=email.message.EmailMessage()
  msg['To']=d['to'];msg['Subject']=d['subject'];msg.set_content(d['body'])
  body=dict(raw=base64.urlsafe_b64encode(msg.as_bytes()).decode())
  return api(host,base+('drafts' if action=='draft' else 'messages/send'),k,'POST',{'message':body} if action=='draft' else body)
 raise ValueError('Unknown Gmail action.')
def github(k,action,d):
 path='user';body=None
 if action!='account':
  path='repos/'+repo(d['repo'])
  if action=='commits':path+='/commits?per_page=5'
  elif action=='issue':path+='/issues';body=dict(title=d['title'],body=d['body'])
  elif action=='comment':
   require(d['number'].isdigit(),'Check issue number.')
   path+='/issues/'+d['number']+'/comments';body={'body':d['body']}
  elif action in ('read','put'):
   require(all(x and x not in ('.','..') for x in d['path'].split('/')),'Check file path.')
   path+='/contents/'+url.quote(d['path'])
   if action=='put':
    body=dict(message=d['message'],content=base64.b64encode(d['text'].encode()).decode(),branch=d['branch'])
    if d.get('sha'):body['sha']=d['sha']
  else:raise ValueError('Unknown action.')
 method='PUT' if action=='put' else 'POST' if body else 'GET'
 if k:res=api('api.github.com','/'+path,k,method,body)
 else:
  args=[studio.cli.parent/'gh','api','--hostname','github.com','--method',method,path]
  if body:args+=['--input','-']
  result=subprocess.run(args,input=json.dumps(body) if body else '',env=studio.env,cwd=studio.home,capture_output=True,text=True,timeout=40)
  require(not result.returncode,'Check GitHub sign-in, resource and scopes.')
  res=json.loads(result.stdout)
 if action=='read':return res['sha']+'\n'+base64.b64decode(res['content']).decode('utf8','replace')
 if action=='account':return res['login']
 if action=='commits':return [[x['sha'],x['commit']['message']] for x in res]
 return res.get('html_url') or res.get('content',{}).get('html_url') or 'Done'
def canva(k,png):
 require(len(png)<14000000,'Image too large.')
 data=base64.b64decode(png,validate=True)
 require(data.startswith(b'\x89PNG\r\n\x1a\n'),'Choose a PNG.')
 host='api.canva.com'
 job=api(host,'/rest/v1/asset-uploads',k,'POST',data,{'Asset-Upload-Metadata':json.dumps({'name_base64':base64.b64encode(b'kstudio.png').decode()}),'Content-Type':'application/octet-stream'})['job']
 for _ in range(20):
  if job['status']!='in_progress':break
  time.sleep(1);job=api(host,'/rest/v1/asset-uploads/'+ident(job['id']),k)['job']
 require(job['status']=='success','Check Canva uploads before retrying.')
 design=api(host,'/rest/v1/designs',k,'POST',dict(type='type_and_asset',design_type=dict(type='custom',width=1024,height=1024),asset_id=job['asset']['id'],title='kstudio'))['design']
 link=design['urls']['edit_url']
 require(url.urlsplit(link).hostname in ('www.canva.com','canva.com'),'Open the design in Canva.')
 return link
def run(b,r):
 svc,a=r['service'],r['action'];d=r.get('fields',{});k=r.get('_key','')
 if svc=='mcp' and a in ('saved','save','forget'):
  with b.db() as c:
   c.execute('create table if not exists endpoints(name text primary key,url text)')
   if a=='save':
    require(d['name'].strip() and len(d['name'])<=40,'Name the connection.')
    connectors.endpoint(d['url'])
    c.execute('insert or replace into endpoints values (?,?)',(d['name'],d['url']))
   if a=='forget':c.execute('delete from endpoints where name=?',(d['name'],))
   return dict(c.execute('select name,url from endpoints'))
 require(r.get('approved') is True,'Review first.')
 if svc=='drive':res=drive(k,a,d)
 elif svc=='gmail':res=gmail(k,a,d)
 elif svc=='github':res=github(k,a,d)
 elif svc=='huggingface':
  host='huggingface.co';path='/api/models/'
  if a=='search':res=[x['id'] for x in api(host,path+'?'+url.urlencode(dict(search=d['query'],limit=12)),k)]
  elif a=='model':res=api(host,path+repo(d['repo']),k)
  elif a=='discussion':res=api(host,path+repo(d['repo'])+'/discussions',k,'POST',dict(title=d['title'],description=d['text'],pullRequest=False))
  else:raise ValueError('Unknown Hub action.')
 elif svc=='canva' and a=='upload':return canva(k,r['png'])
 elif svc in ('canva','figma') and a in ('catalog','call'):
  name='catalog' if a=='catalog' else r['tool']
  require(name.startswith(svc+'_') or a=='catalog','Check app selection.')
  return connectors.call(svc+'_catalog' if a=='catalog' else name,d,studio.cli,studio.env,True)
 elif svc=='figma':
  path='/v1/files/'+ident(d['file'])
  if a=='comment':res=api('api.figma.com',path+'/comments',k,'POST',dict(message=d['message']),{'X-Figma-Token':k,'Authorization':''})
  elif a=='frame':res=api('api.figma.com',path+'/nodes?'+url.urlencode(dict(ids=d['node'],depth=2)),k,headers={'X-Figma-Token':k,'Authorization':''})
  else:raise ValueError('Unknown Figma action.')
 elif svc=='mcp':return connectors.loopback(d['url'],d.get('tool',''),d.get('args','{}'))
 else:raise ValueError('Choose a supported action.')
 if a=='snapshot':return res
 return short(res if isinstance(res,str) else json.dumps(res,ensure_ascii=False,indent=2),18000)
