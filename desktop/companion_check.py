"""Offline checks for the simplified Mac workspace navigation."""
from pathlib import Path
import tempfile
import backend as b
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as t:
 b.store=Path(t).resolve();errors=[]
 def bridge(req):
  try:
   if req['op']=='keyStatus':r=[]
   elif req['op']=='thermal':r='Normal'
   else:r=b.work(req)
   return dict(ok=True,result=r)
  except Exception as e:errors.append(str(e));return dict(ok=False,error=str(e))
 with sync_playwright() as w:
  browser=w.chromium.launch(channel='chrome',headless=True)
  p=browser.new_page(viewport=dict(width=1140,height=720),offline=True)
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.expose_function('bridge',bridge);p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage:async x=>window.receive(x.id,await window.bridge(x))}}}')
  p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  expect(p.locator('#greet')).to_be_visible()
  for width,height in [(800,518),(1200,780)]:
   p.set_viewport_size(dict(width=width,height=height))
   p.click('#toggle');expect(p.locator('#new')).to_be_visible();p.click('#toggle')
   p.click('#more');expect(p.locator('#quick')).to_be_visible()
   assert p.locator('#quick').bounding_box()['y']>=0
   assert not any(x in p.locator('#quick').inner_text().lower() for x in ('project context','create image','image gallery','apple intelligence'))
   p.click('#more');p.click('#studio');expect(p.locator('#cards button')).to_have_count(7);p.click('#tools [data-close]')
   p.click('#images');expect(p.locator('#gallery')).to_be_visible();p.click('#tools [data-close]')
   p.click('#settings');p.click('#pref2');expect(p.locator('#device')).to_contain_text('Memory');p.click('#prefs [data-close]')
  assert not errors,errors
  browser.close();print('Responsive navigation, composer, apps, images and settings passed')
