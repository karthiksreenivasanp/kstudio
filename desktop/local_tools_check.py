import http.server as http,threading,json,connectors,studio
class Echo(http.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_POST(self):
  msg=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  if self.path=='/webhook/kstudio-test':out=msg
  else:
   assert self.path=='/mcp'
   method=msg['method']
   if method=='initialize':res={'protocolVersion':'2025-06-18'}
   elif method=='notifications/initialized':
    self.send_response(202);self.end_headers();return
   elif method=='tools/list':res={'tools':[{'name':'echo'}]}
   elif method=='tools/call':res=msg['params']['arguments']
   else:raise ValueError(method)
   out=dict(id=msg['id'],result=res,jsonrpc='2.0')
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(out).encode())
for endpoint in ['https://example.com/mcp','http://192.168.0.1:5678/mcp','http://127.0.0.1:1234/private']:
 try:connectors.loopback(endpoint,'','')
 except ValueError:pass
 else:raise AssertionError
with http.HTTPServer(('127.0.0.1',5678),Echo) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 endpoint='http://127.0.0.1:5678/mcp'
 assert 'echo' in connectors.loopback(endpoint,'','')
 assert json.loads(connectors.loopback(endpoint,'echo','{"test":42}'))=={'test':42}
 assert json.loads(studio.automation('webhook/kstudio-test','{"ok":true}'))=={'ok':True}
 server.shutdown()
 print('Synthetic MCP discovery, call, webhook and address restrictions passed')
