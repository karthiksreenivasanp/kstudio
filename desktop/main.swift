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

 @MainActor lazy var control:Control = {
  let value=Control(pet:pet,media:media)
  value.hud.onShow={ [weak self] in self?.front() }
  value.hud.onControl={ [weak self] in self?.relay("mac") }
  value.update={ [weak self] title,detail,on in
   self?.web?.callAsyncJavaScript("window.macProgress?.(title,detail,on)",arguments:["title":title,"detail":detail,"on":on],in:nil,in:.page,completionHandler:nil)
  }
  value.shortcut={ [weak self] text,target in
   let command=ActionGate.normalize(text)
   if ["new chat","open settings","open apps","open kstudio","read screen"].contains(command) || command.hasPrefix("search ") {
    self?.interpret(text,target);return true
   }
   return false
  }
  return value
 }()
 lazy var pet:Companion = {
  let c=Companion()
  c.onAction={ [weak self] cmd in self?.act(cmd,NSWorkspace.shared.frontmostApplication) }
  return c
 }()
 func front(){
  if window.isMiniaturized{window.deminiaturize(nil)}
  window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
 }
 func relay(_ action:String,_ text:String=""){
  front()
  web.callAsyncJavaScript("window.fromPet(action,text)",arguments:["action":action,"text":text],in:nil,in:.page,completionHandler:nil)
 }
 func interpret(_ value:String,_ target:NSRunningApplication?){
  let spoken=value.trimmingCharacters(in:CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:".!?")))
  let cmd=spoken.lowercased()
  if ["new chat","open settings","open apps","open kstudio","read screen","open safari"].contains(cmd){
   let mapping=["new chat":"new","open settings":"prefs","open apps":"apps","open kstudio":"show","read screen":"screen","open safari":"safari"]
   act(mapping[cmd]!,target)
  }else if cmd.hasPrefix("click ") || cmd.hasPrefix("find button "){
   pet.find(String(spoken.dropFirst(cmd.hasPrefix("click ") ? 6:12)),app:target)
  }else if cmd.hasPrefix("search "){
   relay("safari",String(spoken.dropFirst(7)))
  }else{relay("draft",value)}
 }
 func act(_ cmd:String,_ target:NSRunningApplication?){
  switch cmd{
  case "talk":control.talk(target)
  case "mac":relay("mac")
  case "cancel":control.cancel()
  case "screen":
   pet.capture{[weak self] text,err in
    if let t=text{self?.relay("selection",t)}
    else{self?.pet.react("Screen help",err ?? "Cancelled")}
   }
  case "find":
   if let t=pet.ask("Find a button",placeholder:"Enter the exact button label in the active app. You can cancel before pressing."){pet.find(t,app:target)}
  case "type":
   if let t=pet.ask("Mac task",placeholder:"Ask about the front app, open another app or describe a short task. Use Mac Control for preview mode."){
    if control.shortcut?(t,target)==true{return}
    target?.activate(options:[])
    DispatchQueue.main.asyncAfter(deadline:.now()+0.35){self.control.start(t,target)}
   }
  case "show":front()
  default:relay(cmd)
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
     if let d=try? JSONSerialization.jsonObject(with:line) as? [String:Any],let id=d["id"] as? Int{self.reply(id,d)}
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
  _ = control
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
 func reply(_ id:Int,_ obj:Any){
  DispatchQueue.main.async{self.web.callAsyncJavaScript("window.receive(id, response)",arguments:["id":id,"response":obj],in:nil,in:.page,completionHandler:nil)}
 }
 func userContentController(_ c:WKUserContentController,didReceive message:WKScriptMessage){
  guard message.frameInfo.isMainFrame,var req=message.body as? [String:Any],let id=req["id"] as? Int,let op=req["op"] as? String else{return}
  if op.hasPrefix("mac"){
   let name=req["name"] as? String ?? ""
   if op=="macTalk" || op=="macRun"{
    let target=req["pid"] as? String ?? ""
    let input=req["text"] as? String ?? ""
    control.fromPanel(target,op=="macRun" ? input:nil)
   }
   if op=="macRequest"{control.request(name)}
   if op=="macStop"{control.cancel()}
   if op=="macPref",["dryRun","readPixels","controlSpeak"].contains(name),let v=req["value"] as? Bool{UserDefaults.standard.set(v,forKey:name)}
   reply(id,["ok":true,"result":control.info()]);return
  }
  if op=="companion"{
   pet.setPet(req["name"] as? String ?? "Off",show:req["show"] as? Bool == true)
   reply(id,["ok":true,"result":true]);return
  }
  if op=="activity" && control.active {reply(id,["ok":true,"result":true]);return}
  if op=="activity" {
   pet.react(req["title"] as? String ?? "kstudio",req["detail"] as? String ?? "",req["state"] as? String ?? "idle")
   reply(id,["ok":true,"result":true]);return
  }
  if media.handle(op,req,{value,err in
   if let e=err {self.reply(id,["ok":false,"error":e])}else{self.reply(id,["ok":true,"result":value ?? ""])}
  }){return}
  if op=="add" {
   let panel=NSOpenPanel(); panel.canChooseFiles=false;panel.canChooseDirectories=true;panel.canCreateDirectories=true;panel.prompt="Open project"
   panel.directoryURL=home.appendingPathComponent("Documents/kstudio/Workspace")
   guard panel.runModal() == .OK,let path=panel.url?.path else{reply(id,["ok":true,"result":""]);return}
   req["path"]=path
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
  if op=="export" {
   let panel=NSSavePanel();panel.message="Choose a local, unsynced folder to keep your export on this Mac.";panel.nameFieldStringValue="Conversation.md"
   if panel.runModal() == .OK,let dest=panel.url,let text=req["value"] as? String {
    do{try text.write(to:dest,atomically:true,encoding:.utf8)}catch{reply(id,["ok":false,"error":"Could not export"]);return}
   }
   reply(id,["ok":true,"result":true]);return
  }
  if op=="copy" {
   NSPasteboard.general.prepareForNewContents(with:.currentHostOnly);NSPasteboard.general.setString(req["value"] as? String ?? "",forType:.string)
   reply(id,["ok":true,"result":true]);return
  }
  guard let p=worker,p.isRunning,let pipe=input, var data=try? JSONSerialization.data(withJSONObject:req) else{reply(id,["ok":false,"error":"Local worker unavailable. Restart kstudio."]);return}
  data.append(10);let bytes=data
  queue.async{do{try pipe.fileHandleForWriting.write(contentsOf:bytes)}catch{self.reply(id,["ok":false,"error":"Restart kstudio."])}}
 }
}
let delegate=Desk();let app=NSApplication.shared;app.delegate=delegate;app.setActivationPolicy(.regular);app.run()
