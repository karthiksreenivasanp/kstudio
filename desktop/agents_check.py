"""Disposable tests. Real LangChain pipelines with local/cloud transports replaced."""
import datetime as dt
import json
from pathlib import Path
import tempfile, time
from unittest.mock import patch, MagicMock
from zoneinfo import ZoneInfo
import backend as b, agenda, flow
from playwright.sync_api import sync_playwright,expect

def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('Expected rejection')

def save(name,model='local',children=None,i='',guide=''):
    return b.work(dict(op='agents',action='save',name=name,agent=i,model=model,guide=guide,children=children or []))

def local(route,body,stream):
    assert route=='chat' and stream
    local_calls.append(body['messages'])
    return MagicMock(),[json.dumps({'message':{'content':'local answer'},'done':True})]

def send(**values):
    return b.work(dict(op='send',id=42,path=str(b.chat),text='Help plan a picnic')|values)

calls=[];local_calls=[]
def remote(b,req):
    calls.append(req)
    return 'public suggestion'

def run():
    def answer(packet):
        flow.apple_result(dict(ref=packet['ref'],error='',value='native '+packet['value']))
    with patch.object(b,'emit',answer):
        assert b.work(dict(op='intelligence',value='hello'))=='native hello'
    x=save('Writer',guide='Propose headings')
    y=save('Editor',children=[x])
    z=save('Cloud','free',guide='Draft a checklist')
    save('Main',children=[x,y,z],i='main')
    reject(lambda:save('Writer',children=['main'],i=x))
    reject(lambda:save('writer'))
    reject(lambda:flow.edit(b,dict(action='delete',agent='main')))
    reject(lambda:flow.edit(b,dict(action='delete',agent=x)))
    assert len(flow.snapshot(b,'main'))==4
    plan=flow.preview(flow.snapshot(b,'main'),'Help plan a picnic')
    reject(lambda:send())
    reject(lambda:send(approved=True,revision='stale'))
    reject(lambda:flow.preview(flow.snapshot(b,'main'),'my password'))
    sample=dict(approved=True,revision=plan['revision'],_keys={'openrouter':'fake'})
    reject(lambda:send(**sample,text='changed'))
    assert not calls
    r=send(**sample,context='NEVER_TRANSMIT')
    assert len(calls)==1 and 'NEVER_TRANSMIT' not in str(calls) and 'Propose headings' not in str(calls)
    assert len(local_calls)==3 and 'public suggestion' in str(local_calls[-1])
    assert 'NEVER_TRANSMIT' in str(local_calls[-1])
    assert 'local answer' in str(local_calls[1])
    assert send(**sample,agent='main',temporary=True)['sid']==''
    assert b.history([b.chat])[0]['agent']=='main'
    one=flow.preview(flow.snapshot(b,z),'Help plan a picnic')
    assert send(agent=z,**(sample|dict(revision=one['revision'])))['messages'][-1][1]=='public suggestion'
    assert 'local answer' not in str(calls)
    due=int(time.time())+120
    spec=dict(action='save',clock='cloud',zone='America/New_York',repeat='weekly',text='Help plan a picnic',agent='main',due=due,**sample)
    reject(lambda:agenda.action(b,spec|dict(approved=False)))
    reject(lambda:agenda.action(b,spec|dict(due=0)))
    with patch.object(agenda,'clock',return_value=True) as worker:
        agenda.action(b,spec)
        token=agenda.next_job(b)
        assert 'picnic' not in str(worker.call_args)
        assert token['cloud']
        save('Updated',i='main')
        job=token|dict(_keys=sample['_keys'])
        agenda.execute(b,job)
        assert len(calls)==3
        with patch('agenda.time.time',return_value=due+86400*18):
            agenda.execute(b,job)
            agenda.execute(b,job)
            assert len(calls)==4
            updated=agenda.next_job(b)
            assert updated['state']=='arming' and updated['due']>due+86400*18
            agenda.execute(b,updated)
            assert agenda.next_job(b)['state']=='pending'
        for action in ['pause','resume','remove']:
            agenda.action(b,dict(action=action,session=job['session'],approved=True))
            if action=='pause':assert agenda.next_job(b) is None
        assert not agenda.next_job(b)
    z=ZoneInfo('America/New_York')
    start=dt.datetime(2026,3,7,9,tzinfo=z).timestamp()
    nxt=agenda.next_time(dict(zone=z.key,start=start,repeat='daily'),start+1)
    assert nxt-start==23*3600 and dt.datetime.fromtimestamp(nxt,z).hour==9
    print('Nested agents, cycle checks, consent, isolation, snapshot, catch-up, deduplication and DST passed')

def ui():
    errors=[]
    def bridge(r):
        try:
            if r['op']=='keyStatus':res=['openrouter']
            elif r['op']=='thermal':res='Normal'
            else:
                if r.get('providers'):r['_keys']={'openrouter':'fake'}
                res=b.work(r)
            return dict(ok=True,result=res)
        except Exception as e:
            errors.append((r['op'],str(e)));return dict(ok=False,error=str(e))
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        p=browser.new_page(viewport=dict(width=1080,height=740),offline=True)
        p.set_default_timeout(3800)
        p.expose_function('bridge',bridge)
        p.add_init_script('window.webkit={messageHandlers:{desk:{postMessage:async r=>window.receive(r.id,await window.bridge(r))}}}')
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(Path('out/staging.noindex/kstudio.app/Contents/Resources/index.html').resolve().as_uri())
        try:
            p.click('#studio');expect(p.locator('#advanced')).to_have_count(0)
            expect(p.locator('#cards button')).to_have_count(7)
            p.click('#tools [data-close]');p.click('#agents')
            p.click('#newPerson');p.fill('#personName','Researcher');p.select_option('#personModel','free')
            p.fill('#personGuide','Suggest topics for the workshop.');p.click('#savePerson')
            p.locator('#rosterList button').filter(has_text='Main').click()
            p.fill('#personName','Workshop lead')
            p.fill('#personGuide','Write a short agenda with time for questions.')
            p.locator('#helpers input').check()
            p.screenshot(animations="disabled",path='out/agents-ui.png')
            p.click('#usePerson')
            expect(p.locator('#lead option:checked')).to_have_text('Workshop lead')
            p.fill('#prompt','Plan a workshop');p.click('#send')
            expect(p.locator('#detailsText')).to_contain_text('Suggest topics')
            p.click('#deny')
            expect(p.locator('#prompt')).to_have_value('Plan a workshop')
            p.click('#send');p.click('#accept')
            expect(p.locator('.assistant')).to_have_text('local answer')
            p.click('#schedule')
            p.fill('#dateText','Prepare a weekly plan');p.select_option('#dateRepeat','weekly')
            p.set_viewport_size(dict(width=800,height=550))
            p.screenshot(animations="disabled",path='out/schedule-ui.png')
            p.click('#saveDate');p.click('#accept')
            expect(p.locator('#dateState')).to_contain_text('Scheduled')
            p.click('#toggleDate');expect(p.locator('#dateState')).to_contain_text('Paused')
            p.click('#toggleDate');p.click('#accept')
            p.click('#removeDate');p.click('#accept')
            expect(p.locator('#dateList')).to_have_text('No sessions yet')
            p.select_option('#dateSource','cloud');expect(p.locator('#saveDate')).to_be_disabled()
            p.click('#clockConnect');expect(p.locator('#clockEdit')).to_be_visible()
            p.click('#prefs [data-close]');p.click('#chat');p.click('#agents')
            p.locator('#rosterList button').first.click()
            p.locator('#helpers input').uncheck()
            p.click('#savePerson');expect(p.locator('#personHint')).to_contain_text('Saved')
            p.locator('#rosterList button').last.click();p.click('#removePerson');p.click('#accept')
            expect(p.locator('#rosterList button')).to_have_count(1)
            assert not errors,errors
            print('UI create/edit, nested use, cloud cancellation, schedule, pause, resume, remove, connection setup passed')
        finally:
            p.screenshot(animations="disabled",path='out/agents-last.png')
            if errors:print(errors)
            browser.close()

if __name__=='__main__':
    with patch.object(b,'ready',return_value=dict(online=True,installed=True,loaded=[],pressure='1')),patch.object(b,'other_engine',return_value=False),patch.object(b,'local',local),patch.object(b.team,'send',remote),patch.object(b,'emit'),patch.object(flow,'apple',side_effect=lambda b,text:'native hello' if text=='hello' else ''):
        for test in (run,ui):
            with tempfile.TemporaryDirectory() as tmp:
                b.store=Path(tmp)
                test()
