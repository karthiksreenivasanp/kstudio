"""Offline chat rendering and native clipboard bridge regression."""
import tempfile,time,json
from pathlib import Path
import backend as b
from playwright.sync_api import sync_playwright,expect
html='<h2>My List</h2>\n<ol>\n  <li>First Item</li>\n</ol>\n'
python='# keep this comment\r\nprint("C#")\r\n'
sample='\x60\x60\x60html\n'+html+'\x60\x60\x60\n\n### Explanation:\n*   **\x60<ol>\x60**: Defines an **Ordered List**.\n* **\x60<li>\x60**: List item.\n\n~~~python\n'+python+'~~~\n\n# One\n## Two\n###### Six\n#tag <img src=x onerror=alert(1)>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 b.store=Path(tmp)
 with b.db() as c:c.execute('insert into chats values(?,?,?,?,?,0)',('test',str(b.chat),'Markdown',json.dumps([['user','Example'],['assistant',sample]]),time.time()))
 copied=[];errors=[]
 def rpc(req):
  if req['op']=='copy':
   copied.append(req['value']);return dict(ok=True,result=len(copied)<=2)
  return dict(ok=True,result=b.work(req))
 browser=pw.chromium.launch(channel='chrome',headless=True)
 page=browser.new_page(viewport=dict(width=940,height=760),offline=True)
 page.set_default_timeout(4000)
 page.expose_function('bridge',rpc)
 page.add_init_script('window.webkit={messageHandlers:{desk:{postMessage:async x=>window.receive(x.id,await window.bridge(x))}}}')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
 page.get_by_title('Markdown',exact=True).click()
 expect(page.locator('.assistant h3')).to_have_text('Explanation:')
 expect(page.locator('.assistant li strong code')).to_have_text(['<ol>','<li>'])
 expect(page.locator('.assistant img')).to_have_count(0)
 expect(page.locator('.assistant h6')).to_have_text('Six')
 expect(page.locator('.assistant p')).to_contain_text('#tag')
 assert page.locator('.snippetBar').first.bounding_box()['y']==page.locator('#thread').bounding_box()['y']
 page.screenshot(path='out/markdown.png')
 buttons=page.locator('.snippet button')
 expect(buttons).to_have_count(2)
 for button in [buttons.first,buttons.last]:
  button.click();expect(button).to_have_text('Copied ✓')
 assert copied==[html,python],copied
 buttons.first.click();expect(buttons.first).to_have_text('Press ⌘C')
 assert page.evaluate('getSelection().toString()').strip()==html.strip()
 page.evaluate("renderReply(document.querySelector('.assistant'), '### Example\\n~~~js\\nlet n=1',true)")
 expect(page.locator('.snippet button')).to_be_disabled()
 page.evaluate("renderReply(document.querySelector('.assistant'), '### Example\\n~~~js\\nlet n=12\\n~~~',true)")
 expect(page.locator('.snippet button')).to_be_enabled()
 expect(page.locator('.snippet code')).to_have_text('let n=12')
 assert not errors,errors
 print('Headings, lists, inline code, literal HTML, independent copy, CRLF, clipboard fallback and streamed code passed')
 browser.close()
