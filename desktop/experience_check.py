"""Offline UI regression using only sample data. Run after build.sh."""
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import sync_playwright,expect
import tempfile,backend as b,json,time,links,spaces,connectors
with tempfile.TemporaryDirectory() as tmp:
 base=Path(tmp).resolve();b.store=base/'data';b.home=base
 b.vault=base/'Vault'
 sample=base/'notes';sample.mkdir();(sample/'guide.md').write_text('Use orange')
 (sample/'.env').write_text('EXCLUDED');(sample/'link.md').symlink_to(sample/'.env')
 cfg=dict(op='saveProject',name='Sketch',instructions='Plain language',sources=[{'file':str(sample)},{'drive':'folder23','text':'Drive snapshot'}])
 path=b.work(cfg);root=Path(path)
 with b.db() as c:
  for i,p in enumerate([b.chat,b.chat,root,root]):
   c.execute('insert into chats values(?,?,?,?,?,0)',(str(i),str(p),'Title '+str(i),json.dumps([['user','Word'+str(i)],['assistant','Short reply']]),time.time()))
 for i in [0,2,3]:spaces.assign(b,str(i),['Red','Blue'],False)
 r=dict(text='color',folders=['Blue']);ins,refs=spaces.augment(b,root,r,'3')
 assert ins=='Plain language' and 'Word2' in refs and 'Word0' not in refs and 'Word3' not in refs
 assert 'EXCLUDED' not in refs and 'orange' in refs and 'Drive snapshot' in refs
 assert spaces.augment(b,root,r|{'temporary':True},'3')==('','')
 assert 'Word2' not in spaces.memory(b,root,'3',['Green'])
 for bad in ['https://example.com','http://127.0.0.1:3333/mcp?key=x','http://user@127.0.0.1:4444/mcp']:
  try:connectors.endpoint(bad)
  except ValueError:pass
  else:raise AssertionError('MCP guard')
 for svc in ['gmail','github','drive','figma','canva','huggingface','mcp']:
  try:links.run(b,dict(service=svc,action='call'))
  except ValueError:pass
  else:raise AssertionError('Approval')
 with patch.object(links,'api',return_value={'id':'synthetic'}) as mock:
  assert links.gmail('key','draft',dict(to='demo@example.com',subject='Demo',body='Hello'))['id']=='synthetic'
  assert mock.call_args.args[1].endswith('/drafts')
  links.drive('key','create',dict(folder='1234',name='test',text='hello'))
  assert mock.call_args.args[3]=='POST'
  links.github('key','put',dict(repo='a/b',path='test.txt',text='Hi',message='test',branch='main'))
  assert mock.call_args.args[3]=='PUT'
 print('Memory isolation, mixed sources, consent, mock writes passed',flush=True)
 for name in ['alpha','beta']:b.work(dict(op='createSkill',name=name,value='Do '+name))
 errors=[];calls=[];empty=True;requests=[]
 def bridge(req):
  try:
   requests.append((req['op'],req.get('action',''),req.get('temporary'),req.get('image','')[:30] if isinstance(req.get('image'),str) else ''))
   if req['op']=='list' and empty:res=dict(projects=[dict(path=str(b.chat),name='Chat',chat=True)],sessions=[],prefs=b.preferences())
   elif req['op']=='thermal':res='Normal'
   elif req['op']=='keyStatus':res=[]
   elif req['op']=='illustrate':
    import base64
    res=base64.b64encode(Path('mark.png').read_bytes()).decode()
   elif req['op']=='link' and req['action'] not in ['save','saved','forget']:calls.append(req);res='OK'
   elif req['op']=='send':
    calls.append(req);res=dict(messages=[['user','test'],['assistant','OK']],sid='',truncated=False)
   else:res=b.work(req)
   return dict(ok=True,result=res)
  except Exception as e:
   errors.append(str(e));return dict(ok=False,error=str(e))
 with sync_playwright() as pw:
  br=pw.chromium.launch(channel='chrome',headless=True)
  p=br.new_page(viewport=dict(width=1120,height=740),offline=True)
  p.set_default_timeout(4000)
  p.on('pageerror',lambda e:errors.append(str(e)+' '+e.stack))
  p.expose_function('bridge',bridge)
  p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage:async x=>window.receive(x.id,await window.bridge(x))}}}')
  p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  try:
   p.click('#add');expect(p.locator('#projectTitle')).to_have_text('New project')
   p.click('#projectForm [data-close]');empty=False;p.click('#refresh')
   expect(p.locator('#projects')).to_contain_text('Sketch')
   p.click('#chat');p.click('#studio')
   expect(p.locator('#cards button')).to_have_count(7)
   p.click('#cardGmail');p.select_option('#connector','2')
   p.fill('[data-field=to]','demo@example.com');p.fill('[data-field=subject]','Demo');p.fill('[data-field=body]','Draft')
   p.click('#readMCP');p.click('#deny');assert not calls
   p.click('#readMCP');p.click('#accept');expect(p.locator('#result')).to_have_text('OK')
   assert calls[-1]['action']=='draft'
   p.click('#cardCustomMCP');p.fill('#serverName','Test');p.fill('#endpoint','http://127.0.0.1:8081/mcp');p.click('#saveServer')
   expect(p.locator('#savedServers')).to_have_value('Test')
   p.click('#cardCanva');p.screenshot(path='out/apps9.png')
   p.click('#tools [data-close]');p.click('#add');p.fill('#projectName','New space');p.fill('#directions','Be brief');p.click('#saveProject')
   expect(p.locator('#crumb')).to_have_text('New space')
   p.click('#projectPrefs');expect(p.locator('#directions')).to_have_value('Be brief');p.click('#projectForm [data-close]')
   p.get_by_title('Title 1',exact=True).first.click();p.click('#menu');p.fill('#title','Update');p.fill('#groupName','Ideas, Themes');p.click('#rename')
   expect(p.locator('#history [title=Update]')).to_have_count(2)
   p.get_by_title('New chat in Ideas',exact=True).click()
   p.click('#more');p.click('#skill')
   for n in ['alpha','beta']:p.locator('#skillList label').filter(has_text=n).first.locator('input').check()
   p.click('#useSkill');p.fill('#prompt','hello');p.click('#send');expect(p.locator('.assistant')).to_have_text('OK')
   assert calls[-1]['skills']==['alpha','beta'] and calls[-1]['folders']==['Ideas']
   p.click('#chat');p.click('#more');expect(p.locator('#quick')).to_be_visible()
   expect(p.locator('#quick button')).to_have_count(6)
   assert not p.locator('#quick').inner_text().lower().count('project context')
   p.fill('#prompt','Create an image of a bright little star');p.click('#send')
   expect(p.locator('.image img')).to_be_visible();expect(p.locator('#prompt')).to_have_value('')
   p.click('#images');expect(p.locator('#gallery img')).to_have_count(1);p.click('#gallery img');p.click('#discussArt');expect(p.locator('#attached')).to_be_visible()
   p.click('#detach');p.click('#chat');p.set_viewport_size(dict(width=800,height=550));p.screenshot(path='out/small9.png')
   p.click('#settings');p.click('#pref2');expect(p.locator('#device')).to_contain_text('Memory')
   p.select_option('#modeSelect','High');p.click('#pref5');expect(p.locator('#reply')).to_have_value('1024')
   p.click('#pref3');expect(p.locator('#installed')).to_contain_text('gemma');p.click('#useOllama');expect(p.locator('#installed')).to_contain_text('gemma')
   p.screenshot(path='out/settings9.png');p.click('#apply')
   assert not errors,errors
   print('Apps, drafts, server setup, projects, folders, skill composition, gallery, model settings passed')
  finally:
   if errors:print(errors[:10],requests[-24:])
   p.screenshot(path='out/end9.png');br.close()
