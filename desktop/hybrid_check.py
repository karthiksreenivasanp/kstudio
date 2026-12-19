import backend as b,studio as s, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as t:
 b.store=Path(t)
 q='A train covers 120 km in two hours. Give only the number of km per hour.'
 d=s.infer(b,'Answer concisely.',q)
 print('Gemma draft',d[:100],flush=True)
 assert '60' in d
 c=s.cloud(b,'Independently check this task and suggested answer. Return only the numeric answer. '+q+' Draft: '+d,'auto')
 print('Copilot',c[:100],flush=True)
 f=s.infer(b,'Independently check this solution, answer only with a number.',q+' Suggested answer: '+c)
 print('Gemma final',f[:100],flush=True)
 assert '60' in f and '60' in c
 print(b.work(dict(op='unload')))
 print(s.readweb('https://example.com/')[:80])
