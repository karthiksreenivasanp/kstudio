from pathlib import Path
import tempfile,backend as b, time
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as t:
 b.store=Path(t).resolve()
 with b.db() as c:c.execute("insert into chats values (?,?,?,?,?,0)",('demo',str(b.chat),'Demo','[["user","Synthetic"],["assistant","Reply"]]',time.time()))
 errors=[];calls=[]
 def bridge(req):
  calls.append(req['op'])
  if req['op']=='macInfo':return dict(ok=True,result=dict(targets=[],trace=[],stage='Ready',detail='Choose a task',keys=True,device=True,planner=True,active=False))
  if req['op'] in ('macTalk','macStop'):return dict(ok=True,result=True)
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
  for width,height in [(800,518),(1200,780)]:
   p.set_viewport_size(dict(width=width,height=height))
   p.click('#toggle');expect(p.locator('#new')).to_be_visible();p.click('#toggle')
   p.click('#more');expect(p.locator('#quick')).to_be_visible()
   assert p.locator('#quick').bounding_box()['y']>=0
   p.click('#smart');expect(p.locator('#activeContext')).to_be_visible()
   p.click('#activeContext');expect(p.locator('#activeContext')).to_be_hidden()
   for action,pane in [('quickBuild','agent'),('quickHybrid','hybrid'),('safariOpen','online')]:
    p.click('#more');p.click('#'+action);expect(p.locator('#'+pane)).to_be_visible()
    p.keyboard.press('Escape')
   p.click('#studio')
   for tab in p.locator('#toolNav button').all():
    tab.click();expect(p.locator('#'+tab.get_attribute('data-pane'))).to_be_visible()
   p.keyboard.press('Escape')
   p.click('#hero');expect(p.locator('#pet')).to_be_visible()
   p.fill('#findPref','creativity');expect(p.locator('#temperature')).to_be_visible()
   p.fill('#findPref','');p.wait_for_timeout(200)
   assert p.locator('#prefs').evaluate('n=>n.scrollWidth<=n.clientWidth')
   p.screenshot(path='out/preferences'+str(width)+'.png')
   p.select_option('#theme','light' if width==800 else 'dark');p.click('#apply')
  p.locator('#history button').first.click();p.click('#menu')
  p.fill('#title','Design review');p.fill('#groupName','Studio');p.check('#pin')
  p.wait_for_timeout(210);p.screenshot(path='out/organize.png')
  p.click('#rename');expect(p.locator('#crumb')).to_have_text('Design review')
  p.click('#more');p.click('#retry');expect(p.locator('#prompt')).to_have_value('Synthetic')
  p.click('#more');p.keyboard.press('Escape');expect(p.locator('#quick')).to_be_hidden()
  p.click('#more');p.click('#skill');expect(p.locator('#skills')).to_be_visible();p.keyboard.press('Escape')
  p.click('#chat')
  print('Compact and wide menus, all tool tabs, settings search, chat organization, reuse and skills passed')
  p.click('#startVoice')
  expect(p.locator('#macPermissions button')).to_have_count(4)
  assert 'macTalk' in calls
  p.evaluate("window.macProgress('Listening','Speak',true)")
  p.click('#talkNow');assert 'macStop' in calls
  p.keyboard.press('Escape')
  frame=p.locator('#hero img')
  assert frame.evaluate('x=>x.naturalWidth')==48
  frame.hover();p.wait_for_timeout(180)
  assert any(str(i)+'.png' in frame.get_attribute('src') for i in range(6,10))
  p.evaluate("window.fromPet('new','')")
  p.evaluate("window.fromPet('draft','Test command')")
  expect(p.locator('#prompt')).to_have_value('Test command')
  p.evaluate("window.fromPet('selection','Synthetic screen text')")
  expect(p.locator('#attached')).to_be_visible()
  assert 'send' not in calls and 'studio' not in calls
  p.evaluate("window.fromPet('safari','green tea')")
  expect(p.locator('#url')).to_have_value('green tea')
  p.click('#tools [data-close]')
  p.evaluate("window.fromPet('hide','')")
  assert b.preferences()['floating']==False
  p.click('#settings');p.click('#pref2');p.check('#floating');p.select_option('#pet','Pip');p.click('#apply')
  expect(frame).to_have_attribute('src',__import__('re').compile('sprites/Pip'))
  assert b.preferences()['floating'] and not errors,errors
  print('Animation, draft, selection, no automatic send, Safari preview, hide and show passed')
  browser.close()
