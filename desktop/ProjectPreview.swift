import AppKit
import WebKit
import UniformTypeIdentifiers

final class LocalSite:NSObject, WKURLSchemeHandler {
 let base:URL
 let allowJS:Bool
 init(_ url:URL,_ js:Bool){base=url.deletingLastPathComponent().resolvingSymlinksInPath();allowJS=js}
 func webView(_ webView: WKWebView, start task: WKURLSchemeTask){
  do {
   guard let u=task.request.url,u.scheme=="studio",u.host=="local",task.request.httpMethod=="GET" else {throw CocoaError(.fileReadNoPermission)}
   let dest=base.appendingPathComponent(u.path).standardizedFileURL
   let parts=dest.pathComponents.dropFirst(base.pathComponents.count)
   let ext=dest.pathExtension.lowercased()
   let allowed=["htm","html","css","js","mjs","json","svg","png","jpg","jpeg","avif","webp","ico","gif","woff","woff2","ttf","otf","mp4","webm"]
   guard dest.path.hasPrefix(base.path+"/"),dest.resolvingSymlinksInPath().path==dest.path,allowed.contains(ext),!parts.contains(where:{$0.hasPrefix(".") || $0.lowercased().range(of:"secret|credential|token|password|auth.json|private.key",options:.regularExpression) != nil}) else{throw CocoaError(.fileReadNoPermission)}
   let attr=try dest.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey])
   guard attr.isRegularFile==true,let size=attr.fileSize,size<=16*1024*1024 else{throw CocoaError(.fileReadTooLarge)}
   var data=try Data(contentsOf:dest,options:.mappedIfSafe)
   let mime=["mjs":"text/javascript","js":"text/javascript","html":"text/html","htm":"text/html","css":"text/css"][ext] ?? UTType(filenameExtension:ext)?.preferredMIMEType ?? "application/octet-stream"
   let js=allowJS ? "'self' 'unsafe-inline'" : "'none'"
   let policy="default-src 'none'; script-src \(js); connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' blob:; base-uri 'none'; frame-src 'none'; form-action 'none'; object-src 'none'; worker-src 'none'"
   if mime=="text/html" {
    let head="<!doctype html><meta charset=utf-8><meta http-equiv=\"Content-Security-Policy\" content=\"\(policy)\"><meta http-equiv=\"x-dns-prefetch-control\" content=\"off\">"
    data=Data(head.utf8)+data
   }
   let response=HTTPURLResponse(url:u,statusCode:200,httpVersion:"HTTP/1.1",headerFields:["Content-Type":mime,"Content-Security-Policy":policy,"X-Content-Type-Options":"nosniff","X-DNS-Prefetch-Control":"off"])!
   task.didReceive(response);task.didReceive(data);task.didFinish()
  }catch{task.didFailWithError(error)}
 }
 func webView(_ webView:WKWebView,stop task:WKURLSchemeTask){}
}
final class ProjectPreview:NSObject,WKNavigationDelegate,NSWindowDelegate {
 let win=NSWindow(contentRect:NSRect(x:0,y:0,width:1080,height:750),styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
 let address=NSTextField()
 let status=NSTextField(labelWithString:"Offline")
 var page:WKWebView!
 var rootURL:URL!
 var holder=NSView()
 var width:NSLayoutConstraint?
 var phone=false
 override init(){
  super.init()
  win.delegate=self;win.isReleasedWhenClosed=false;win.title="kstudio · Project preview";win.appearance=NSAppearance(named:.darkAqua);win.center();win.minSize=NSSize(width:700,height:470)
  let bar=NSStackView();bar.orientation = .horizontal;bar.spacing=7
  func button(_ title:String,_ act:Selector){let b=NSButton(title:title,target:self,action:act);b.bezelStyle = .rounded;bar.addArrangedSubview(b)}
  button("‹",#selector(back));button("›",#selector(forward));button("Reload",#selector(reloadPage))
  address.target=self;address.action=#selector(go);address.placeholderString="Local path, e.g. /index.html";bar.addArrangedSubview(address)
  address.setContentHuggingPriority(.defaultLow,for:.horizontal)
  button("Mobile / desktop",#selector(toggle));button("Save PNG",#selector(snapshot));bar.addArrangedSubview(status)
  let view=win.contentView!
  for v in [bar,holder]{v.translatesAutoresizingMaskIntoConstraints=false;view.addSubview(v)}
  NSLayoutConstraint.activate([bar.leadingAnchor.constraint(equalTo:view.leadingAnchor,constant:12),bar.trailingAnchor.constraint(equalTo:view.trailingAnchor,constant:-12),bar.topAnchor.constraint(equalTo:view.topAnchor,constant:10),holder.topAnchor.constraint(equalTo:bar.bottomAnchor,constant:10),holder.leadingAnchor.constraint(equalTo:view.leadingAnchor),holder.trailingAnchor.constraint(equalTo:view.trailingAnchor),holder.bottomAnchor.constraint(equalTo:view.bottomAnchor)])
 }
 @objc func snapshot(){
  guard let current=page else{return}
  current.takeSnapshot(with:nil){ image,_ in
   guard let data=image?.tiffRepresentation,let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]) else{return}
   let panel=NSSavePanel();panel.allowedContentTypes=[.png];panel.nameFieldStringValue="Preview.png"
   if panel.runModal() == .OK,let url=panel.url {
    do{try png.write(to:url,options:.atomic)}catch{self.status.stringValue="Save failed"}
   }
  }
 }
 func show(_ url:URL,_ js:Bool){
  let c=WKWebViewConfiguration();c.websiteDataStore = .nonPersistent();c.preferences.javaScriptCanOpenWindowsAutomatically=false;c.defaultWebpagePreferences.allowsContentJavaScript=js
  c.setURLSchemeHandler(LocalSite(url,js),forURLScheme:"studio")
  c.userContentController.addUserScript(WKUserScript(source:"for(const k of ['RTCPeerConnection','webkitRTCPeerConnection','WebTransport','WebSocket','Worker','SharedWorker']){try{Object.defineProperty(window,k,{value:undefined,configurable:false})}catch{}}",injectionTime:.atDocumentStart,forMainFrameOnly:false))
  let rules=#"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^studio://local/"},"action":{"type":"ignore-previous-rules"}},{"trigger":{"url-filter":"^data:"},"action":{"type":"ignore-previous-rules"}}]"#
  win.makeKeyAndOrderFront(nil);status.stringValue="Loading…"
  WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"kstudioLocal",encodedContentRuleList:rules){[weak self] list,_ in
   guard let self=self else{return}
   guard let list=list else{self.status.stringValue="Blocked · rules unavailable";return}
   c.userContentController.add(list)
   self.page?.stopLoading();self.page?.removeFromSuperview()
   self.page=WKWebView(frame:.zero,configuration:c);self.page.navigationDelegate=self
   self.page.translatesAutoresizingMaskIntoConstraints=false;self.holder.addSubview(self.page)
   NSLayoutConstraint.activate([self.page.centerXAnchor.constraint(equalTo:self.holder.centerXAnchor),self.page.topAnchor.constraint(equalTo:self.holder.topAnchor),self.page.bottomAnchor.constraint(equalTo:self.holder.bottomAnchor)])
   self.resize();self.rootURL=URL(string:"studio://local/")!
   self.page.load(URLRequest(url:self.rootURL.appendingPathComponent(url.lastPathComponent)))
  }
 }
 func resize(){width?.isActive=false;guard page != nil else{return};width=phone ? page.widthAnchor.constraint(equalToConstant:390):page.widthAnchor.constraint(equalTo:holder.widthAnchor);width?.isActive=true}
 @objc func toggle(){phone.toggle();resize()}
 @objc func back(){page?.goBack()}
 @objc func forward(){page?.goForward()}
 @objc func reloadPage(){page?.reload()}
 @objc func go(){
  let s=address.stringValue
  guard page != nil,!s.contains(":"),!s.contains(".."),!s.hasPrefix("//") else{status.stringValue="Local paths only";return}
  page.load(URLRequest(url:rootURL.appendingPathComponent(s)))
 }
 func webView(_ webView:WKWebView,decidePolicyFor a:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
  let ok=a.request.url?.scheme=="studio" && a.request.url?.host=="local"
  if !ok{status.stringValue="External URL blocked"}
  decisionHandler(ok ? .allow:.cancel)
 }
 func webView(_ webView:WKWebView,didFinish nav:WKNavigation!){status.stringValue="Local only";address.stringValue=webView.url?.path ?? ""}
 func webView(_ webView:WKWebView,didFailProvisionalNavigation nav:WKNavigation!,withError error:Error){status.stringValue="Unavailable locally"}
 func windowWillClose(_ notification:Notification){page?.stopLoading();page?.removeFromSuperview();page=nil}
}
