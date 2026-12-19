import backend as b, time, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
 b.store=Path(tmp);h=b.health()
 assert not h['loaded'] and h['pressure']=='1' and h['installed'],h
 events=[]
 b.emit=lambda e:events.append((time.monotonic(),e['delta']))
 first=time.monotonic()
 try:
  r=b.work(dict(op='send',id=1,path=str(b.chat),temporary=True,text='Reply with only the number 17 plus 25.'))
  assert r and not r['sid'] and not b.history(b.projects()) and events
  print('Temporary',r['messages'][-1],len(events),'TTFT',round(events[0][0]-first,2),b.health(),flush=True)
  r=b.work(dict(op='send',id=2,path=str(b.chat),temporary=False,text='Which is longer, 3 times 12 minutes or 5 times 9 minutes? Answer with just the two totals.'))
  assert r and r['sid'] and b.history(b.projects())
  print('Saved',r['messages'][-1],flush=True)
  r=b.work(dict(op='send',id=3,path=str(b.chat),sid=r['sid'],text='How many minutes is the difference? Answer with only the number.'))
  print('Followup',r['messages'][-1],flush=True)
  assert len(r['messages'])==4
 finally:
  if b.MODEL in b.health()['loaded']:print('After unloading:',b.work(dict(op='unload')))
