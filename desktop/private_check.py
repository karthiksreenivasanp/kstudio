import tempfile,subprocess as sp,os,time,json
from pathlib import Path
from unittest.mock import patch
import backend as b
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as tmp:
 base=Path(tmp).resolve()
 b.store=base/'prefs'
 project=base/'Demo';project.mkdir()
 (project/'example.md').write_text('Before\n')
 (project/'.env').write_text('synthetic')
 (project/'alias').symlink_to(project/'.env')
 def rpc(req):
  if req['op'] in ('companion','activity','thermal'):return dict(ok=True,result=True)
  if req['op']=='add':req['path']=str(project)
  try:return dict(ok=True,result=b.work(req))
  except Exception as e:print(type(e).__name__,str(e)[:120]);return dict(ok=False,error='Check failed')
 def reject(req):
  try:b.work(req)
  except ValueError:return
  raise AssertionError(req['op'])
 b.add(project)
 for f in ['../prefs/settings.json','alias','.env','/etc/hosts']:
  reject(dict(op='read',path=str(project),file=f))
 reject(dict(op='save',path=str(project),file='example.md',value='unsafe',original='Before\n'))
 reject(dict(op='save',path=str(project),file='example.md',value='unsafe',confirmed=True,original='old'))
 assert (project/'example.md').read_text()=='Before\n'
 with patch.object(b,'health',return_value={'online':True,'installed':True,'loaded':[],'pressure':'2'}),patch.object(b,'local') as network:
  reject(dict(id=1,op='send',path=str(project),text='test'))
  assert not network.called
 print('path, edit and pressure guard passed')
 with sync_playwright() as pw:
  br=pw.chromium.launch(channel='chrome',headless=True)
  page=br.new_page(viewport=dict(width=1310,height=830))
  page.set_default_timeout(5500)
  page.expose_function('bridge',rpc)
  page.add_init_script('window.webkit={messageHandlers:{desk:{postMessage: async x=>window.receive(x.id,await window.bridge(x))}}}')
  page.on('pageerror',lambda e:print(str(e)[:90]))
  page.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  expect(page.locator('#greet')).to_have_text('What’s on your mind?')
  page.click('#settings');page.select_option('#size','18');page.select_option('#theme','light')
  page.click('#pref1');page.fill('#instructions','Give short explanations.')
  page.click('#apply');expect(page.locator('#prefs')).not_to_be_visible()
  page.reload();page.click('#settings')
  expect(page.locator('#size')).to_have_value('18');expect(page.locator('#theme')).to_have_value('light')
  page.select_option('#theme','dark');page.select_option('#size','15');page.click('#apply')
  page.get_by_title('Demo',exact=True).first.click();page.get_by_title('example.md').click()
  expect(page.locator('#preview')).to_contain_text('Before')
  page.click('#attach');expect(page.locator('#attached')).to_be_visible()
  page.click('#edit');page.fill('#source','After\n');page.click('#review');expect(page.locator('#patch')).to_contain_text('+After')
  page.click('#save');expect(page.locator('#preview')).to_contain_text('After')
  assert (project/'example.md').read_text()=='After\n'
  assert next((b.store/'revisions').glob('*/example.md')).read_text()=='Before\n'
  page.click('#settings');page.wait_for_timeout(220);page.screenshot(path='settings.png')
  print('settings persistence, context, edit, backup passed')
  br.close()
