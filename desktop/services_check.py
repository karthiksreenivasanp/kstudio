"""The retired automation bridge cannot start a workflow or a server."""
import backend as b
for op in ('start','stop','status','webhook'):
    try:b.work(dict(op='studio',action=op,approved=True,path=str(b.chat),value='{}'))
    except ValueError:pass
    else:raise AssertionError(op)
print('Retired automation actions unavailable')
