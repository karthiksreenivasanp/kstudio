from pathlib import Path
import tempfile,backend as b,studio as s
with tempfile.TemporaryDirectory() as t:
 root=Path(t).resolve();b.store=root/'prefs';b.add(root)
 (root/'prices.py').write_text('def total(values):\n    return sum(values[:-1])\n')
 (root/'test_prices.py').write_text('import unittest\nfrom prices import total\nclass T(unittest.TestCase):\n def test_total(self): self.assertEqual(total([2,5,9]),16)\n')
 assert not s.check(b,root,{})[0]
 r=s.build(b,root,dict(team=True,text='Fix total in prices.py to sum all numbers, including the last one.'))
 print(r['summary'][:500],flush=True);assert r['key']
 s.commit(b,root,r['key']);assert s.check(b,root,{})[0]
 print('Verified local build and save')
