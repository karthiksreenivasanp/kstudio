"""Python starts isolated (-I -S) in a disposable folder. Seal before importing project code."""
import ctypes,os,sys,resource,unittest,socket
top=os.getcwd()
assert top.startswith('/private/var/folders/') or top.startswith('/private/tmp/')
profile='''(version 1)
(deny default)
(allow file-read* (subpath "/System/Library") (subpath "/usr/lib") (subpath "/Library/Frameworks/Python.framework") (literal "/dev/urandom") (literal "/dev/null") (subpath "%s"))
(allow file-write* (subpath "%s"))
(allow sysctl-read)
'''%(top,top)
lib=ctypes.CDLL('/usr/lib/libsandbox.dylib')
init=lib.sandbox_init
init.argtypes=[ctypes.c_char_p,ctypes.c_uint64,ctypes.POINTER(ctypes.c_char_p)]
resource.setrlimit(resource.RLIMIT_CPU,(8,9))
resource.setrlimit(resource.RLIMIT_FSIZE,(1024*1024,1024*1024))
if init(profile.encode(),0,None)!=0:sys.exit('Isolation unavailable.')
try:open('/etc/hosts').read()
except PermissionError:pass
else:sys.exit('Isolation check failed.')
sys.path.insert(0,top)
suite=unittest.defaultTestLoader.discover(sys.argv[1])
result=unittest.TextTestRunner().run(suite)
sys.exit(0 if result.wasSuccessful() and result.testsRun else 1)
