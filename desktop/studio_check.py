import backend as b, studio as s, tempfile, json, pathlib, time
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as tmp:
 base=Path(tmp).resolve();b.store=base/'settings';b.vault=base/'Vault'
 root=base/'Sample';root.mkdir();b.add(root)
 if '--mlx' in __import__('sys').argv:b.work(dict(op='team',action='runtime',value='mlx'))
 (root/'code.py').write_text('def total(x): return sum(x[:-1])\n')
 (root/'test_code.py').write_text('import unittest\nfrom code import total\nclass T(unittest.TestCase):\n def test_one(self):self.assertEqual(total([7,2]),9)\n')
 (root/'.env').write_text('EXCLUDED_PRIVATE');(root/'link.py').symlink_to(root/'.env')
 assert 'EXCLUDED_PRIVATE' not in s.snapshot(b,root,'link.py')
 for name in ('../x.py','link.py','/etc/hosts','.env','credentials.py','a/../b.py'):
  try:s.destination(b,root,name)
  except ValueError:pass
  else:raise AssertionError(name)
 for op in ('cloud','readweb','webhook','mcp','start'):
  try:b.work(dict(op='studio',path=str(root),action=op,value='test'))
  except ValueError:pass
  else:raise AssertionError(op)
 print('Path and external consent guards passed',flush=True)
 with tempfile.TemporaryDirectory() as folder:
  f=Path(folder).resolve()
  (f/'test_isolation.py').write_text('''import unittest,socket
class Test(unittest.TestCase):
 def test_read(self):
  with self.assertRaises(PermissionError):open('/etc/hosts')
 def test_net(self):
  with self.assertRaises(PermissionError):socket.create_connection(('127.0.0.1',11434))
''')
  ok,report=s.check(b,f,{});print(report,flush=True);assert ok
 calls=[]
 def rpc(req):
  if req['op'] in ('companion','activity'):return dict(ok=True,result=True)
  if req['op']=='keyStatus':return dict(ok=True,result=['groq'])
  if req['op']=='add':req['path']=str(root)
  calls.append(req.get('action'))
  try:return dict(ok=True,result=b.work(req))
  except Exception as e:print('error',str(e)[:220],flush=True);return dict(ok=False,error=str(e))
 with sync_playwright() as pw:
  br=pw.chromium.launch(channel='chrome',headless=True)
  p=br.new_page(viewport=dict(width=1280,height=820));p.set_default_timeout(9000)
  p.expose_function('bridge',rpc);p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage: async x=>window.receive(x.id,await window.bridge(x))}}}')
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  p.get_by_title('Sample',exact=True).first.click();expect(p.locator('#crumb')).to_have_text('Sample')
  p.evaluate("window.openTool('hybrid')");p.click('#access summary');p.locator('#providers input').first.check();p.click('#manual summary');p.fill('#outgoing','only this');p.click('#cloudAI')
  expect(p.locator('#detailsText')).to_contain_text('only this');p.click('#deny')
  assert 'ask' not in calls
  p.click('#tools [data-close]');p.click('#brainOpen');p.fill('#memo','Sample only');p.click('#remember');p.click('#recall')
  expect(p.locator('#result')).to_contain_text('Sample only')
  assert s.recall(b,b.chat)==''
  p.click('#tools [data-close]');p.click('#studio');expect(p.locator('#advanced')).to_have_count(0);expect(p.locator('#cards button')).to_have_count(7)
  p.click('#tools [data-close]');p.click('#buildOpen');p.fill('#task','Fix the total function in code.py to sum every element.');p.click('#map')
  expect(p.locator('#result')).to_contain_text('code.py')
  p.click('#buildCode');expect(p.locator('#applyCode')).to_be_visible(timeout=145000)
  print('Generated patch',p.inner_text('#result')[:390],flush=True)
  p.click('#applyCode');expect(p.locator('#result')).to_contain_text('code.py')
  assert s.check(b,root,{})[0]
  p.click('#tools [data-close]');p.click('#images');p.click('#createTab');p.fill('#concept','Simple orange sun above blue mountains');p.click('#vector')
  expect(p.locator('#picture')).to_be_visible(timeout=140000)
  assert p.locator('#picture').get_attribute('src').startswith('data:image/png')
  p.locator('#picture').screenshot(path='out/sample-art.png')
  assert not errors,errors
  print('Review cancellation, memory separation, app cards, project scan, real model patch, save, sandbox tests and PNG passed',flush=True)
  br.close()
