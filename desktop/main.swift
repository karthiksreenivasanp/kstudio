import ImageIO
import AppKit
import WebKit
import UniformTypeIdentifiers
let home = FileManager.default.homeDirectoryForCurrentUser
let root = Bundle.main.resourceURL!
let python = URL(fileURLWithPath:"/Library/Frameworks/Python.framework/Versions/3.14/bin/python3")
func process(_ args:[String])->Process {
 let p=Process(); p.executableURL=python;p.arguments=["-I","-B","-u"]+args
 p.currentDirectoryURL=home
 p.environment=["HOME":home.path,"PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8"]
 p.standardError=FileHandle.nullDevice
 return p
}
class Desk:NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
 var window:NSWindow!
 var web:WKWebView!
 let media=Media()
 lazy var preview=ProjectPreview()

 func front(){
  if window.isMiniaturized{window.deminiaturize(nil)}
  window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
 }
 var connectingClock=false
 func connectClock(_ id:Int){
  guard !connectingClock else{reply(id,["ok":false,"error":"Setup is in progress."]);return}
  let prompt=NSAlert()
  prompt.messageText="Set up a Cloudflare clock?"
  prompt.informativeText="Use a Workers Free account. Sign in through your browser to let Wrangler create or replace the kstudio-clock Worker and its key. Only random IDs and times go to the clock."
  prompt.addButton(withTitle:"Cancel")
  prompt.addButton(withTitle:"Set up")
  guard prompt.runModal() == .alertSecondButtonReturn else{reply(id,["ok":true,"result":Secrets.configured()]);return}
  connectingClock=true
  DispatchQueue.global(qos:.userInitiated).async{
   let setup=Process(),pipe=Pipe()
   setup.executableURL=URL(fileURLWithPath:"/bin/sh")
   setup.arguments=[root.appendingPathComponent("clock/setup.sh").path,"--native"]
   setup.currentDirectoryURL=home
   setup.environment=["HOME":home.path,"PATH":home.path+"/.nodejs/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8","TMPDIR":NSTemporaryDirectory()]
   setup.standardInput=FileHandle.nullDevice;setup.standardOutput=pipe;setup.standardError=FileHandle.nullDevice
   var ok=false
   do {
    try setup.run()
    let data=pipe.fileHandleForReading.readDataToEndOfFile()
    setup.waitUntilExit()
    if setup.terminationStatus==0,let value=String(data:data,encoding:.utf8){
     ok=Secrets.save("clock",value)
    }
   } catch {}
   let saved=ok
   DispatchQueue.main.async{
    self.connectingClock=false
    if saved {self.reply(id,["ok":true,"result":Secrets.configured()])}
    else{self.reply(id,["ok":false,"error":"Setup incomplete. Check Node.js, Cloudflare sign-in and workers.dev. You can also use the setup script."])}
   }
  }
 }
 var worker:Process?
 var input:Pipe?
 func startWorker(){
  let p=process([root.appendingPathComponent("backend.py").path])
  let writer=Pipe(),reader=Pipe();p.standardInput=writer;p.standardOutput=reader
  do{try p.run()}catch{return}
  worker=p;input=writer
  DispatchQueue.global(qos:.userInitiated).async{
   var buffer=Data()
   while true {
    let chunk=reader.fileHandleForReading.availableData
    if chunk.isEmpty{break}
    buffer.append(chunk)
    while let end=buffer.firstIndex(of:10){
     let line=buffer.prefix(upTo:end)
     if let d=try? JSONSerialization.jsonObject(with:line) as? [String:Any],let id=d["id"] as? Int{
      if id == -1 { self.runSession(d) }
      else if id == -3,let ref=d["ref"] as? String,let text=d["value"] as? String {
       DispatchQueue.main.async {
        _ = self.media.handle("intelligence",["value":text]){value,error in
         self.sendToWorker(["id":-3,"op":"appleResult","ref":ref,"value":value ?? "","error":error ?? ""],-3)
        }
       }
      }
      else { self.reply(id,d) }
     }
     buffer.removeSubrange(...end)
    }
   }
  }
 }
 let queue=DispatchQueue(label:"desk")
 func applicationDidFinishLaunching(_ note:Notification){
  let menu=NSMenu();let appMenu=NSMenu();let edit=NSMenu(title:"Edit")
  menu.addItem(withTitle:"kstudio",action:nil,keyEquivalent:"").submenu=appMenu
  appMenu.addItem(withTitle:"Quit kstudio",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
  menu.addItem(withTitle:"Edit",action:nil,keyEquivalent:"").submenu=edit
  for (label,action,key) in [("Undo","undo:","z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")] {edit.addItem(withTitle:label,action:Selector(action),keyEquivalent:key)}
  NSApp.mainMenu=menu
  startWorker()
  let conf=WKWebViewConfiguration();conf.websiteDataStore = .nonPersistent()
  conf.userContentController.add(self,name:"desk")
  web=WKWebView(frame:.zero,configuration:conf);web.navigationDelegate=self
  let frame=NSScreen.main!.visibleFrame
  window=NSWindow(contentRect:NSRect(x:0,y:0,width:min(1460,frame.width-34),height:min(940,frame.height-46)),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
  window.isReleasedWhenClosed=false;window.title="kstudio";window.appearance=NSAppearance(named:.darkAqua);window.minSize=NSSize(width:800,height:550)
  window.contentView=web;window.center();window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
  let file=root.appendingPathComponent("index.html");web.loadFileURL(file,allowingReadAccessTo:root)
 }
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {false}
 func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{front();return true}
 func applicationWillTerminate(_ n:Notification){if let g=worker,g.isRunning {g.terminate()}}
 func webView(_ webView:WKWebView,decidePolicyFor navigationAction:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
  decisionHandler(navigationAction.request.url?.isFileURL == true && navigationAction.request.url?.standardizedFileURL.path == root.appendingPathComponent("index.html").standardizedFileURL.path ? .allow:.cancel)
 }
 // A due alarm originates in the private worker, never in the web page.
 func runSession(_ alarm:[String:Any]){
  guard let session=alarm["session"] as? String, let due=alarm["due"] as? Int else{return}
  var req:[String:Any]=["id":-2,"op":"sessions","action":"run","session":session,"due":due]
  if alarm["clock"] as? String=="cloud"{req["_clock"]=Secrets.read("clock") ?? ""}
  if alarm["cloud"] as? Bool==true { req["_keys"]=["openrouter":Secrets.read("openrouter") ?? ""] }
  sendToWorker(req,-2)
 }
 func reply(_ id:Int,_ obj:Any){
  DispatchQueue.main.async{self.web.callAsyncJavaScript("window.receive(id, response)",arguments:["id":id,"response":obj],in:nil,in:.page,completionHandler:nil)}
 }
 func userContentController(_ c:WKUserContentController,didReceive message:WKScriptMessage){
  guard message.frameInfo.isMainFrame,var req=message.body as? [String:Any],let id=req["id"] as? Int,let op=req["op"] as? String else{return}
  guard id>0,op != "appleResult",!req.keys.contains(where:{$0.hasPrefix("_")}),
        !(op=="sessions" && req["action"] as? String=="run") else{return}
  if op=="sessions" && req["clock"] as? String=="cloud" && req["approved"] as? Bool==true {
   req["_clock"]=Secrets.read("clock") ?? ""
  }
  if (op=="send" || op=="sessions"), req["approved"] as? Bool==true, let names=req["providers"] as? [String] {
   var keys=[String:String]()
   for key in Set(names) where ["groq","openrouter","cloudflare"].contains(key) {
    keys[key]=Secrets.read(key)
    if key=="cloudflare"{keys["account"]=Secrets.read("account")}
   }
   req["_keys"]=keys
  }
  if op=="clockSetup"{connectClock(id);return}
  if op=="keyStatus" || op=="keyEdit" {
   if op=="keyEdit" && !Secrets.edit(req["provider"] as? String ?? "") {
    reply(id,["ok":false,"error":"Check the key format or unlock Keychain."]);return
   }
   reply(id,["ok":true,"result":Secrets.configured()]);return
  }
  if op=="thermal" {
   let labels = ["Normal","Warm","Hot","Critical"]
   let state = ProcessInfo.processInfo.thermalState.rawValue
   reply(id,["ok":true,"result":labels.indices.contains(state) ? labels[state] : "Unavailable"]);return
  }
  if op=="pickSources" {
   let panel=NSOpenPanel()
   let folder=req["folder"] as? Bool == true
   panel.canChooseFiles = !folder;panel.canChooseDirectories=folder;panel.canCreateDirectories=folder
   panel.allowsMultipleSelection = req["multiple"] as? Bool == true
   panel.prompt=folder ? "Choose folder":"Attach"
   if !folder {panel.allowedContentTypes=[.text,.sourceCode,.json,.plainText,.commaSeparatedText]}
   let paths=panel.runModal() == .OK ? panel.urls.map{$0.resolvingSymlinksInPath().path} : []
   reply(id,["ok":true,"result":paths]);return
  }
  if op=="link",req["approved"] as? Bool == true,let svc=req["service"] as? String,
     let name=["drive":"google","gmail":"google","github":"github","canva":"canva","figma":"figma","huggingface":"huggingface"][svc],
     !["call","catalog"].contains(req["action"] as? String ?? "") {
   req["_key"]=Secrets.read(name) ?? ""
  }
  if op=="team",req["action"] as? String=="ask" {
   guard let provider=req["provider"] as? String,["groq","openrouter","cloudflare"].contains(provider),req["approved"] as? Bool==true,let key=Secrets.read(provider) else{reply(id,["ok":false,"error":"Check Keychain access in Settings."]);return}
   req["_key"]=key
   if provider=="cloudflare"{req["_account"]=Secrets.read("account") ?? ""}
  }
  if op != "intelligence" && media.handle(op,req,{value,err in
   if let e=err {self.reply(id,["ok":false,"error":e])}else{self.reply(id,["ok":true,"result":value ?? ""])}
  }){return}
  if op=="add" {
   let panel=NSOpenPanel(); panel.canChooseFiles=false;panel.canChooseDirectories=true;panel.canCreateDirectories=true;panel.prompt="Open project"
   panel.directoryURL=home.appendingPathComponent("Documents/kstudio/Workspace")
   guard panel.runModal() == .OK,let path=panel.url?.path else{reply(id,["ok":true,"result":""]);return}
   req["path"]=path
  }
  if op=="projectPreview" {
   let panel=NSOpenPanel();panel.allowedContentTypes=[.html];panel.prompt="Preview"
   panel.directoryURL=URL(fileURLWithPath:req["path"] as? String ?? home.path)
   panel.message="Preview local HTML and CSS. Scripts are off."
   if panel.runModal() == .OK,let file=panel.url {preview.show(file,false)}
   reply(id,["ok":true,"result":true]);return
  }
  if op=="terminalFolder" {
   let path=req["path"] as? String ?? ""
   let folder=URL(fileURLWithPath:path,isDirectory:true)
   guard folder.hasDirectoryPath,FileManager.default.fileExists(atPath:path),let terminal=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.apple.Terminal") else{reply(id,["ok":false,"error":"Folder unavailable."]);return}
   NSWorkspace.shared.open([folder],withApplicationAt:terminal,configuration:NSWorkspace.OpenConfiguration()){_,err in
    if err != nil {self.reply(id,["ok":false,"error":"Could not open Terminal."])}
    else{self.reply(id,["ok":true,"result":true])}
   };return
  }
  if op=="localImage" {
   let panel=NSOpenPanel();panel.allowedContentTypes=[.png,.jpeg];panel.prompt="Review locally"
   guard panel.runModal() == .OK,let url=panel.url else{reply(id,["ok":true,"result":""]);return}
   guard let src=CGImageSourceCreateWithURL(url as CFURL,nil),
    let image=CGImageSourceCreateThumbnailAtIndex(src,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceThumbnailMaxPixelSize:1100,kCGImageSourceCreateThumbnailWithTransform:true] as CFDictionary),
    let bytes=NSBitmapImageRep(cgImage:image).representation(using:.png,properties:[:]),bytes.count<2200000 else{
    reply(id,["ok":false,"error":"Choose a smaller screenshot."]);return
   }
   reply(id,["ok":true,"result":bytes.base64EncodedString()]);return
  }
  if op=="attachment" {
   let panel=NSOpenPanel();panel.prompt="Attach text";panel.allowedContentTypes=[.text,.sourceCode,.json,.plainText]
   panel.message="Attach a UTF-8 text file up to 6 KB for the next local reply."
   guard panel.runModal() == .OK,let u=panel.url else{reply(id,["ok":true,"result":false]);return}
   let file=u.resolvingSymlinksInPath()
   let info=try? file.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey])
   guard info?.isRegularFile==true,(info?.fileSize ?? 99999)<=6000,!file.pathComponents.contains(where:{$0.hasPrefix(".")}),file.lastPathComponent.lowercased().range(of:"secret|credential|token|password|auth.json|private.key|[.]pem$|[.]key$",options:.regularExpression)==nil,let value=try? String(contentsOf:file,encoding:.utf8),!value.contains("\0") else{reply(id,["ok":false,"error":"Choose a small UTF-8 text file without credentials."]);return}
   reply(id,["ok":true,"result":["text":value,"name":file.lastPathComponent]]);return
  }
  if op=="export" || op=="exportSVG" {
   let panel=NSSavePanel();panel.message="Choose a local, unsynced folder to keep your export on this Mac.";panel.nameFieldStringValue=op=="exportSVG" ? "Design.svg":"Conversation.md"
   if panel.runModal() == .OK,let dest=panel.url,let text=req["value"] as? String {
    do{try text.write(to:dest,atomically:true,encoding:.utf8)}catch{reply(id,["ok":false,"error":"Could not export"]);return}
   }
   reply(id,["ok":true,"result":true]);return
  }
  if op=="copy" {
   let board=NSPasteboard.general
   board.prepareForNewContents(with:.currentHostOnly)
   let copied=board.setString(req["value"] as? String ?? "",forType:.string)
   reply(id,["ok":true,"result":copied]);return
  }
  sendToWorker(req,id)
 }
 func sendToWorker(_ req:[String:Any],_ id:Int){
  guard let p=worker,p.isRunning,let pipe=input, var data=try? JSONSerialization.data(withJSONObject:req) else{reply(id,["ok":false,"error":"Local worker unavailable. Restart kstudio."]);return}
  data.append(10);let bytes=data
  queue.async{do{try pipe.fileHandleForWriting.write(contentsOf:bytes)}catch{self.reply(id,["ok":false,"error":"Restart kstudio."])}}
 }
}
let delegate=Desk();let app=NSApplication.shared;app.delegate=delegate;app.setActivationPolicy(.regular);app.run()
