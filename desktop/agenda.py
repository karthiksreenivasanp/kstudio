"""Private session queue. Only an opaque identifier and UTC deadline go to the alarm service."""
import datetime as dt
import http.client
import json
import re
import threading
import time
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import flow
from studio import require

changed=threading.Event()

def init(c):
    c.execute("""create table if not exists sessions(
        id text primary key, spec text not null, due integer not null, state text not null,
        result text default '', detail text default '', updated real not null)""")

def clock(setting, action, token, due):
    pieces=setting.split('#')
    require(len(pieces)==2 and re.fullmatch(r'kstudio-clock\.[a-z0-9-]{1,63}\.workers\.dev',pieces[0])
            and re.fullmatch(r'[a-f0-9]{64}',pieces[1]),'Connect a Cloudflare clock in Settings → Cloud.')
    c=http.client.HTTPSConnection(pieces[0],timeout=10)
    try:
        c.request({'arm':'PUT','check':'GET','cancel':'DELETE'}[action],'/alarm/'+token,
                  json.dumps({'due':due}) if action=='arm' else None,
                  {'Authorization':'Bearer '+pieces[1],'Content-Type':'application/json'})
        r=c.getresponse()
        if r.status!=200:raise ValueError()
        result=json.loads(r.read(1024))
        if action!='cancel' and result.get('due')!=due:raise ValueError()
        return result.get('ready') is True
    except Exception:
        raise ValueError('Clock unavailable. Check the connection in Settings → Cloud.') from None
    finally:c.close()

def next_time(spec, now):
    """Keep the original wall time, including across daylight saving changes. Coalesce missed dates."""
    if spec['repeat']=='once':return None
    zone=ZoneInfo(spec['zone'])
    first=dt.datetime.fromtimestamp(spec['start'],zone)
    days=7 if spec['repeat']=='weekly' else 1
    elapsed=(dt.datetime.fromtimestamp(now,zone).date()-first.date()).days
    target=first+dt.timedelta(days=max(0,elapsed//days)*days)
    while target.timestamp()<=now:target+=dt.timedelta(days=days)
    return int(target.timestamp())

def action(b,r):
    kind=r['action']
    if kind=='run':return execute(b,r)
    with b.db() as c:
        init(c)
        if kind=='list':
            rows=c.execute("select * from sessions order by state='done', due, updated desc")
            return [dict(id=i,name=s['nodes'][-1]['name'],agent=s['nodes'][-1]['id'],text=s['text'],
                         repeat=s['repeat'],zone=s['zone'],clock=s['clock'],cloud=s['cloud'],
                         due=due,state=state,sid=sid,detail=detail)
                    for i,raw,due,state,sid,detail,_ in rows for s in [json.loads(raw)]]
        if kind=='save':
            require(r.get('approved') is True,'Review the session first.')
            require(b.preferences()['history'],'Turn on Save chat history to schedule a session.')
            text=r['text'].strip()
            require(0<len(text.encode())<=3200,'Enter a task up to 3.2 KB.')
            due=r['due']
            require(type(due)==int and time.time()<due<time.time()+366*86400,'Choose a future time within one year.')
            require(r['repeat'] in ('once','daily','weekly') and r['clock'] in ('mac','cloud'),'Select a valid schedule.')
            try:ZoneInfo(r['zone'])
            except (ValueError,ZoneInfoNotFoundError):raise ValueError('Select a valid time zone.')
            nodes=flow.snapshot(b,r['agent'])
            plan=flow.authorize(nodes,text,r)
            require(all(p['model']=='openrouter/free' for p in plan['public']),
                    'For schedules use local agents or OpenRouter Free.')
            spec=dict(start=due,text=text,clock=r['clock'],zone=r['zone'],repeat=r['repeat'],
                      nodes=nodes,revision=plan['revision'],cloud=bool(plan['public']))
            i=uuid.uuid4().hex
            if spec['clock']=='cloud':clock(r.get('_clock',''),'arm',i,due)
            c.execute("insert into sessions(id,spec,due,state,updated) values(?,?,?,'pending',?)",
                      (i,json.dumps(spec),due,time.time()))
        else:
            i=r['session']
            c.execute('begin immediate')
            row=c.execute('select spec,due,state from sessions where id=?',(i,)).fetchone()
            require(row and row[2]!='running','Session is running or no longer exists.')
            spec,due,state=json.loads(row[0]),row[1],row[2]
            if kind=='remove':
                c.execute('delete from sessions where id=?',(i,))
            elif kind=='pause' and state=='pending':
                c.execute("update sessions set state='paused' where id=?",(i,))
            elif kind=='resume' and state in ('paused','failed'):
                require(r.get('approved') is True,'Review the session first.')
                if state=='paused' and due<time.time():due=next_time(spec,time.time()) or due
                c.execute("update sessions set state='arming', due=?,detail='' where id=?",(due,i))
            else:raise ValueError('Refresh the schedule and try again.')
    changed.set()
    if kind in ('remove','pause') and spec['clock']=='cloud' and state in ('pending','failed'):
        try:clock(r.get('_clock',''),'cancel',i,due)
        except ValueError:
            return 'Stopped on this Mac. The unlinked cloud alarm will expire automatically.'
    return ''

def next_job(b):
    with b.db() as c:
        init(c)
        row=c.execute("""select id,due,spec,state from sessions where state in ('pending','arming')
                    order by state='arming' desc, due limit 1""").fetchone()
    if not row:return None
    i,due,raw,state=row
    s=json.loads(raw)
    return dict(session=i,due=due,state=state,clock=s['clock'],cloud=s['cloud'])

def execute(b,r):
    i=r['session']
    with b.db() as c:
        c.execute('begin immediate')
        row=c.execute("select spec,due,state from sessions where id=? and state in ('pending','arming')",(i,)).fetchone()
        if not row or row[1]!=r['due'] or b.lock.locked():return
        spec,due,state=json.loads(row[0]),row[1],row[2]
        if state!='arming' and due>time.time():return
        c.execute("update sessions set state='running',updated=? where id=?",(time.time(),i))
    sid=detail=''
    new_state='pending'
    try:
        remote=spec['clock']=='cloud'
        setting=r.get('_clock','')
        if state=='arming':
            if remote:clock(setting,'arm',i,due)
            return
        if remote and not clock(setting,'check',i,due):return
        if b.lock.locked():return
        # A frozen plan prevents edits to a team from expanding its scheduled permissions.
        req=dict(id=-2,text=spec['text'],approved=True,revision=spec['revision'],
                 _keys=r.get('_keys',{}),_scheduled=True)
        reply=b.generate(b.chat,req,nodes=spec['nodes'])
        require(reply and reply['sid'],'Session interrupted.')
        sid=reply['sid']
        if reply['truncated']:detail='Reply reached its limit.'
        upcoming=next_time(spec,time.time())
        new_state='done' if not upcoming else 'arming'
        if upcoming:due=upcoming
    except Exception as e:
        new_state='failed'
        detail=str(e)[:180] if type(e)==ValueError else 'Session interrupted. Check your model.'
    finally:
        with b.db() as c:
            c.execute("""update sessions set due=?, state=?, result=coalesce(nullif(?,''),result),
                       detail=?,updated=? where id=? and state='running'""",(due,new_state,sid,detail,time.time(),i))
        if sid or detail:b.emit(dict(id=-2,changed=True))
        changed.set()

def start(b):
    # One native process owns the queue. Never replay an interrupted provider request silently.
    owner=(b.store/'sessions.lock').open('a')
    try:b.fcntl.flock(owner,b.fcntl.LOCK_EX|b.fcntl.LOCK_NB)
    except BlockingIOError:
        owner.close()
        return
    with b.db() as c:
        init(c)
        c.execute("update sessions set state='failed',detail='Interrupted. Check Chats before retrying.' where state='running'")
    def watch(lease):
        while True:
            changed.clear()
            try:
                job=next_job(b)
                if not job:changed.wait();continue
                wait=0 if job['state']=='arming' else job['due']-time.time()
                if wait>0:changed.wait(min(30,wait));continue
                if not b.lock.locked():
                    # Only the native host can supply the selected Keychain items.
                    b.emit(dict(id=-1,**job))
                changed.wait(10)
                if not changed.is_set() or job==next_job(b):changed.wait(5)
            except Exception:changed.wait(30)
    threading.Thread(target=watch,args=(owner,),daemon=True).start()
