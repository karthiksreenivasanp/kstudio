import studio as s,tempfile,backend as b
from pathlib import Path
with tempfile.TemporaryDirectory() as t:
 s.env['N8N_USER_FOLDER']=t
 assert not s.ready()
 try:
  print(s.nstart(b),flush=True)
  print(s.automation(),flush=True)
 finally:print(s.stopservice())
