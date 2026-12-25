"""Verify wake-up after relaunch through the packaged JSON pipe. Uses an isolated home and LM Studio."""
import json, os, subprocess, tempfile, time, sys, select
from pathlib import Path
worker=Path('out/staging.noindex/kstudio.app/Contents/Resources/backend.py').resolve()
assert worker.exists()
# The isolated home deliberately has no lms binary. Load only the selected
# local model through the user's existing server, respecting memory guards.
import backend as b, engines
h=b.health()
assert b.engine()=='mlx' and h['installed'] and h['pressure']=='1' and not b.other_engine()
if not h['loaded']:engines.load(120)
assert engines.inventory()[1]==[engines.ID]
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp).resolve()
    store=base/'Library/Application Support/kstudio'
    store.mkdir(parents=True)
    (store/'engine').write_text('mlx')
    def start():
        return subprocess.Popen([sys.executable,'-I','-B','-u',worker],cwd=base,stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE,bufsize=0,env={'HOME':str(base),'PATH':'/usr/bin:/bin','LANG':'en_US.UTF-8'})
    def write(**req):
        p.stdin.write(json.dumps(req).encode()+b'\n')
        p.stdin.flush()
    def read():
        assert select.select([p.stdout],[],[],150)[0],'Timeout'
        return json.loads(p.stdout.readline())
    def call(**req):
        write(id=1,**req)
        result=read()
        assert result['ok'],result
        return result['result']
    p=start()
    try:
        home=call(op='list')['projects'][0]['path']
        call(op='agents',action='save',agent='main',name='Math tutor',guide='Answer with a single number.',model='local',children=[])
        call(op='sessions',action='save',approved=True,agent='main',text='How much is 20 plus 13?',due=int(time.time())+2,repeat='once',zone='UTC',clock='mac')
        p.stdin.close();p.wait(3)
        time.sleep(2.5)
        p=start()
        job=read()
        assert job['id']==-1 and job['cloud']==False
        write(id=-2,op='sessions',action='run',session=job['session'],due=job['due'])
        assert read().get('changed')
        result=read()
        assert result['ok'],result
        entry=call(op='sessions',action='list')[0]
        assert entry['state']=='done',entry
        assert '33' in call(op='messages',path=home,sid=entry['sid'])[-1][1]
        assert len(call(op='list')['sessions'])==1
        print('Relaunch, overdue session, real model, saved chat and bundled LangChain passed')
    finally:
        if p.poll() is None:p.terminate()
