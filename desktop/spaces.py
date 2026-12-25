"""Local project context, folder recall and image storage."""
import base64,json,re,time,uuid,os
from pathlib import Path
from studio import require,short

def config(b,root):
 with b.db() as c:
  c.execute('create table if not exists profiles(path text primary key, data text)')
  row=c.execute('select data from profiles where path=?',(str(root),)).fetchone()
 return json.loads(row[0]) if row else dict(name='',instructions='',sources=[])
def readable(b,p):
 if not p.is_absolute() or p.resolve()!=p or not b.safe(p):return False
 if any(p.is_relative_to(root) for root in (b.vault,b.store)):return False
 return not p.is_relative_to(b.home/'Library') or p.is_relative_to(b.home/'Library/CloudStorage')
def profile(b,r):
 root=Path(r['path']).resolve() if r.get('path') else None
 if r['op']=='profile':
  require(root in b.projects() and root!=b.chat,'Project unavailable.')
  return config(b,root)
 name=r['name'].strip()
 require(0<len(name)<=64 and name not in ('.','..') and not re.search(r'[/\\\x00-\x1f]',name),'Choose a project name.')
 require(len(r['instructions'])<=1600 and len(r['sources'])<=24,'Use up to 24 sources.')
 for item in r['sources']:
  if item.get('drive'):
   require(re.fullmatch(r'[\w-]{6,140}',item['drive']) and len(item.get('text','').encode())<=60000,'Check Drive source.')
  else:
   p=Path(item['file'])
   require(readable(b,p) and p.exists() and p!=b.home and p!=Path('/') and (p.is_dir() or p.is_file()),'Unavailable or protected source. Remove it and retry.')
 if not root:
  root=b.home/'Documents'/'kstudio Projects'/name
  require(root.resolve()==root and not name.startswith('.'),'Check project location.')
  try:root.mkdir(mode=0o700,parents=True,exist_ok=False)
  except FileExistsError:raise ValueError('Choose a new name or select the existing folder.')
 elif not r.get('editing'):
  require(root not in b.projects(),'Already added. Use the project menu to edit.')
 else:require(root in b.projects(),'Project unavailable.')
 require(root!=b.chat and root.is_dir() and b.valid(root),'Select a project folder.')
 config(b,root)
 b.add(root)
 with b.db() as c:
  c.execute('insert or replace into profiles values (?,?)',(str(root),json.dumps(dict(name=name,instructions=r['instructions'],sources=r['sources']))))
 return str(root)
def folders(b,sid):
 with b.db() as c:
  c.execute('create table if not exists memberships(id text, folder text,primary key(id,folder))')
  many=[x[0] for x in c.execute('select folder from memberships where id=? order by rowid',(sid,))]
  old=c.execute('select folder from labels where id=?',(sid,)).fetchone()
 return many or ([old[0]] if old and old[0] else [])
def assign(b,sid,names,pin):
 names=list(dict.fromkeys(x.strip()[:36] for x in names if x.strip()))
 require(len(names)<=12,'Choose up to 12 folders.')
 folders(b,sid)
 with b.db() as c:
  c.execute('insert or replace into labels values (?,?,?)',(sid,names[0] if names else '',int(bool(pin))))
  c.execute('delete from memberships where id=?',(sid,))
  c.executemany('insert into memberships values (?,?)',[(sid,x) for x in names])
def memory(b,root,sid,names):
 if not names:return ''
 marks=','.join('?' for _ in names)
 sql=f'''select title,body from chats left join labels using(id) where path=? and id!=? and archived=0
 and (folder in ({marks}) or id in (select id from memberships where folder in ({marks}))) order by updated desc limit 5'''
 with b.db() as c:
  rows=c.execute(sql,(str(root),sid,*names,*names)).fetchall()
 return '\n'.join(t+' '+short(' '.join(x[1] for x in json.loads(body)[-2:] if x[0] in ('user','assistant')),350) for t,body in rows)
def excerpt(b,file,limit=6000):
 p=Path(file)
 require(readable(b,p) and p.is_file() and p.stat().st_nlink==1 and p.stat().st_size<=2000000,'Choose a text file up to 2 MB.')
 with p.open('rb') as f:data=f.read(limit)
 require(b'\0' not in data,'Use a text file.')
 try:return p.name+'\n'+data.decode('utf8',errors='strict' if len(data)<limit else 'ignore')
 except UnicodeError:raise ValueError('Choose a UTF-8 file.')
def references(b,sources,q):
 words=set(re.findall(r'\w{3,}',q.lower()))
 blocks=[]
 for item in sources:
  if item.get('drive'):
   blocks.extend(item['text'].split('\n---\n'));continue
  p=Path(item['file'])
  if not readable(b,p):continue
  if p.is_dir():
   files=[]
   for count,(folder,dirs,names) in enumerate(os.walk(p)):
    if count>=50:break
    dirs[:]=sorted(x for x in dirs if b.safe(Path(x)) and not (Path(folder)/x).is_symlink())[:20] if len(Path(folder).relative_to(p).parts)<3 else []
    files.extend(Path(folder)/n for n in names if b.safe(Path(n)) and Path(n).suffix.lower() in ('.md','.txt','.csv','.py','.js','.ts','.swift','.html','.css','.json','.dart','.tsx','.jsx','.kt'))
    if len(files)>=100:break
   files=sorted(files[:500],key=lambda f:(-sum(w in f.name.lower() for w in words),f.name))[:8]
  else:files=[p]
  for f in files:
   try:blocks.append(excerpt(b,f,3000))
   except (ValueError,OSError):pass
  if len(blocks)>60:break
 blocks.sort(key=lambda t:-sum(w in t.lower() for w in words))
 return '\n'.join(short(x,2800//min(5,len(blocks))) for x in blocks[:5])
def augment(b,root,r,sid):
 if r.get('temporary') or not b.preferences()['history']:return '',''
 profile=config(b,root)
 names=folders(b,sid) if sid else r.get('folders',[])
 chat=memory(b,root,sid,names)
 sources=references(b,profile['sources'],r['text'])
 return profile['instructions'], ('Folder history:\n'+chat if chat else '')+('\nProject files:\n'+sources if sources else '')
def image(b,r):
 kind=r['action']
 with b.db() as c:
  c.execute('create table if not exists gallery(id text primary key,title text,thumbnail text,png blob,created real)')
  if kind=='list':return [dict(id=i,title=t,thumb=h) for i,t,h in c.execute('select id,title,thumbnail from gallery order by created desc limit 40 offset ?',(max(0,int(r.get('offset',0))),))]
  if kind=='save':
   data=base64.b64decode(r['png'],validate=True);thumb=r['thumb']
   require(len(data)<10000000 and data.startswith(b'\x89PNG\r\n\x1a\n') and len(thumb)<350000 and thumb.startswith('data:image/'),'Invalid PNG.')
   i=uuid.uuid4().hex
   c.execute('insert into gallery values (?,?,?,?,?)',(i,r['title'][:150],thumb,data,time.time()))
   return i
  row=c.execute('select png from gallery where id=?',(r['image'],)).fetchone()
  require(row,'Image unavailable.')
  if kind=='get':return base64.b64encode(row[0]).decode()
  if kind=='remove':
   c.execute('delete from gallery where id=?',(r['image'],))
   return True
  raise ValueError('Unknown action.')
def postimage(b,r):
 root=Path(r['path'])
 require(root in b.projects(),'Choose a project.')
 sid=r['sid'];title=r['title'][:80] or 'Image'
 messages=r.get('prior',[])
 keep=b.preferences()['history'] and not r.get('temporary')
 with b.db() as c:
  if sid:
   row=c.execute('select title,body from chats where path=? and id=?',(str(root),sid)).fetchone()
   require(row,'Chat unavailable.');title=row[0];messages=json.loads(row[1])
  if keep:require(c.execute('select 1 from gallery where id=?',(r['image'],)).fetchone(),'Save the image first.')
  messages=messages+[['user',r['title']],['image',r['image']]]
  if keep:
   sid=sid or uuid.uuid4().hex
   c.execute('insert or replace into chats values (?,?,?,?,?,0)',(sid,str(root),title,json.dumps(messages),time.time()))
 if keep and not r['sid']:assign(b,sid,r.get('folders',[]),False)
 return dict(sid=sid if keep else '',messages=messages)
