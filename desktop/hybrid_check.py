"""No real provider calls. Exercise the fixed routes and request boundaries."""
import tempfile,json,threading
from pathlib import Path
from unittest.mock import patch
import backend as b,team
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as t:
 b.store=Path(t).resolve()
 project=b.store/'Sample';project.mkdir();b.add(project)
 assert [x['role'] for x in team.plan(b,'Design a dashboard',[])]==['UX','UI','Design review']
 assert all(not x['model'] for x in team.plan(b,'fix password for me@example.com',['groq','cloudflare']))
 with patch('team.http.client.HTTPSConnection') as h:
  response=h.return_value.getresponse.return_value
  response.status=200;response.read.return_value=b'{"choices":[{"message":{"content":"test reply"}}]}'
  def ask(model,**extra):
   req=dict(model=model,provider=team.MODELS[model][0],value='make a checklist',approved=True,freeOnly=True,_key='test-key',_account='1'*32)
   return team.send(b,req|extra)
  for invalid in [{'approved':False},{'freeOnly':False},{'value':'/Users/test/a'},{'value':'token: abcdefghijklmnopqrstuvwxyz1234567890'},{'provider':'other'},{'_key':''}]:
   try:ask('review',**invalid)
   except ValueError:pass
   else:raise AssertionError('unprotected')
  assert not h.called
  for model in team.MODELS:
   assert ask(model)=='test reply'
   args=h.return_value.request.call_args.args
   body=json.loads(args[2])
   assert body['messages']==[{'role':'user','content':'make a checklist'}]
   if model in ('review','engineering'):assert body['provider']==dict(zdr=True,data_collection='deny',allow_fallbacks=False) and body['model'].endswith(':free')
  response.status=429
  try:ask('code')
  except ValueError:pass
  assert not team.usage(b,'code')['ok']
  assert team.plan(b,'debug this',['groq','openrouter'])[1]['model']=='engineering'
  assert team.usage(b,'review')['calls']==3
  for _ in range(8):team.usage(b,'design',100)
  assert not team.usage(b,'reason')['ok']
 print('Seven mocked endpoints, consent, privacy filters, shared limits and 429 fallback passed')
 sent=[];errors=[]
 def bridge(req):
  try:
   if req['op']=='thermal':r='Normal'
   elif req['op']=='keyStatus':r=['groq']
   elif req['op'] in ('companion','activity'):r=True
   elif req['op']=='studio' and req['action']=='local':r='Verified locally'
   elif req.get('action')=='ask':sent.append(req);r='Public suggestion'
   else:r=b.work(req)
   return dict(ok=True,result=r)
  except Exception as e:errors.append(str(e));return dict(ok=False,error=str(e))
 with sync_playwright() as w:
  br=w.chromium.launch(channel='chrome',headless=True)
  p=br.new_page(viewport={'width':1220,'height':730},offline=True)
  p.set_default_timeout(5000)
  p.expose_function('bridge',bridge);p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage: async x=>window.receive(x.id,await window.bridge(x))}}}')
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  p.click('#settings');p.click('#pref4');expect(p.locator('#keyRows')).to_contain_text('Saved')
  p.click('#prefs [data-close]');p.get_by_title('Sample',exact=True).first.click();p.click('#designOpen')
  expect(p.locator('#component option')).to_have_count(3)
  p.fill('#copyText','A new day');p.click('#desktopView');p.click('#saveLayout')
  expect(p.locator('#designNote')).to_contain_text('Saved')
  assert b.work(dict(op='layout',path=str(b.chat))) is None
  p.click('#mobileView');p.click('#contrast');expect(p.locator('#designNote')).to_contain_text('No clipping')
  p.click('#attachLayout');expect(p.locator('#attached')).to_be_visible()
  p.evaluate("window.openTool('hybrid')");p.fill('#brief','Help me plan')
  p.click('#access summary');p.locator('#providers input').first.check()
  p.click('#runTeam');expect(p.locator('#detailsText')).to_contain_text('Help me plan');p.click('#deny')
  assert not sent
  p.click('#runTeam');p.click('#accept')
  expect(p.locator('#result')).to_have_text('Verified locally')
  assert len(sent)==1 and 'A new day' not in json.dumps(sent)
  p.fill('#brief','Private request');p.click('#runTeam')
  expect(p.locator('#roster')).to_contain_text('Local model ✓')
  assert len(sent)==1 and not errors,errors
  br.close()
 print('Design isolation, attach, provider selection, cancel, approval, local verification and private routing passed')
