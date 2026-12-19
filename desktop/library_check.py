from pathlib import Path
import tempfile,backend as b, time
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as t:
 b.store=Path(t).resolve()
 with b.db() as c:c.execute("insert into chats values (?,?,?,?,?,0)",('demo',str(b.chat),'Demo','[["user","Synthetic"],["assistant","Reply"]]',time.time()))
 errors=[]
 def bridge(req):
  if req['op'] in ('companion','activity'):return dict(ok=True,result=True)
  try:return dict(ok=True,result=b.work(req))
  except Exception as e:errors.append(str(e));return dict(ok=False,error=str(e))
 with sync_playwright() as w:
  browser=w.chromium.launch(channel='chrome',headless=True)
  p=browser.new_page(viewport={'width':1140,'height':720})
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.expose_function('bridge',bridge);p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage: async x=>window.receive(x.id,await window.bridge(x))}}}')
  p.set_default_timeout(7000)
  p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
  expect(p.locator('#hero img')).to_be_visible()
  p.screenshot(path='out/home.png')
  p.click('#studio');p.screenshot(path='out/cards.png')
  for name in ['GitHub','Canva','Figma']:
   p.click('#card'+name);p.click('#verifyAccount');p.click('#accept')
   expect(p.locator('#card'+name+' small')).to_contain_text('Connected',timeout=65000)
   print(name,'verified',flush=True)
  p.click('#tools [data-close]');p.click('#history button');p.click('#menu')
  p.fill('#title','Renamed');p.fill('#groupName','Group 1');p.check('#pin');p.click('#rename')
  expect(p.locator('#history')).to_contain_text('Pinned');p.reload()
  expect(p.locator('#history')).to_contain_text('Renamed');assert b.history([b.chat])[0]['folder']=='Group 1'
  p.click('#more');p.click('#skill');expect(p.locator('#skillList option[value="code-change"]')).to_have_count(1)
  p.click('#skills summary');p.fill('#skillName','test-guide');p.fill('#skillBody','Explain carefully.');p.click('#createSkill')
  expect(p.locator('#skillPreview')).to_contain_text('Explain carefully.');p.click('#useSkill');expect(p.locator('#skill')).to_have_text('test-guide')
  p.click('#settings');p.click('#pref2');p.select_option('#pet','Orbit');p.click('#apply')
  expect(p.locator('#hero')).to_have_attribute('aria-label','Orbit · change companion')
  p.click('#more');p.click('#safariOpen');p.fill('#url','sample');p.click('#visit');p.click('#deny')
  assert not errors,errors
  print('organization, skill addition, companion selection, Safari cancel passed')
  browser.close()
