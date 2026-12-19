import AppKit
import Vision

final class SpriteView:NSView {
 var image:NSImage? {didSet {needsDisplay=true}}
 var tap:(()->Void)?
 var moved:(()->Void)?
 private var start=NSPoint.zero
 private var origin=NSPoint.zero
 private var dragging=false
 override func draw(_ rect:NSRect){
  NSGraphicsContext.current?.imageInterpolation = .none
  image?.draw(in:bounds,from:.zero,operation:.sourceOver,fraction:1)
 }
 override func acceptsFirstMouse(for event:NSEvent?)->Bool{true}
 override func mouseDown(with event:NSEvent){
  start=NSEvent.mouseLocation;origin=window!.frame.origin;dragging=false
 }
 override func mouseDragged(with event:NSEvent){
  let now=NSEvent.mouseLocation,dx=now.x-start.x,dy=now.y-start.y
  if abs(dx)+abs(dy)>3{dragging=true}
  if dragging{window?.setFrameOrigin(NSPoint(x:origin.x+dx,y:origin.y+dy))}
 }
 override func mouseUp(with event:NSEvent){if dragging{moved?()}else{tap?()}}
}
final class Companion:NSObject {
 let panel=NSPanel(contentRect:NSRect(x:0,y:0,width:132,height:166),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
 let sprite=SpriteView(frame:NSRect(x:18,y:40,width:96,height:120))
 let bar=NSView(frame:NSRect(x:5,y:0,width:122,height:36))
 let banner=NSPanel(contentRect:NSRect(x:0,y:0,width:246,height:56),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
 let label=NSTextField(labelWithString:"")
 let sub=NSTextField(labelWithString:"")
 var onAction:((String)->Void)?
 var voice:NSButton!
 var frames=[NSImage]()
 var name=""
 var timer:Timer?
 var hide:Timer?
 var frame=0
 var wave=0
 var state="idle"
 var quiet:Bool{NSWorkspace.shared.accessibilityDisplayShouldReduceMotion}
 var visible:Bool{panel.isVisible}
 override init(){
  super.init()
  for p in [panel,banner]{
   p.isFloatingPanel=true;p.level = .floating;p.hidesOnDeactivate=false
   p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false;p.isReleasedWhenClosed=false
   p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
   p.appearance=NSAppearance(named:.darkAqua)
  }
  banner.ignoresMouseEvents=true
  for v in [bar,banner.contentView!]{
   v.wantsLayer=true;v.layer?.cornerRadius=v.bounds.height/2
   v.layer?.backgroundColor=NSColor(white:0.12,alpha:0.965).cgColor
   v.layer?.borderWidth=1;v.layer?.borderColor=NSColor(white:1,alpha:0.15).cgColor
  }
  for (n,l) in [label,sub].enumerated(){
   l.frame=NSRect(x:19,y:n==0 ? 28:10,width:208,height:18)
   l.font=NSFont.systemFont(ofSize:13,weight:n==0 ? .semibold:.regular)
   l.textColor=n==0 ? .white:.lightGray;l.lineBreakMode = .byTruncatingTail
   banner.contentView?.addSubview(l)
  }
  panel.contentView?.addSubview(sprite);panel.contentView?.addSubview(bar)
  sprite.tap={ [weak self] in self?.react("Hello!","Drag me or use the controls") }
  sprite.moved={ [weak self] in self?.position(true) }
  sprite.toolTip="Click to wave · Drag to move"
  for (i,s) in ["square.and.pencil","waveform","chevron.up"].enumerated(){
   let title=["New chat","Talk or stop","More actions"][i]
   let b=NSButton(image:NSImage(systemSymbolName:s,accessibilityDescription:title)!,target:self,action:#selector(press(_:)))
   b.frame=NSRect(x:CGFloat(2+i*40),y:1,width:38,height:34);b.isBordered=false;b.contentTintColor = .white
   b.tag=i;b.toolTip=title;bar.addSubview(b);if i==1{voice=b}
  }
  if let screen=NSScreen.main{
   let f=screen.visibleFrame
   let saved=UserDefaults.standard.string(forKey:"companionOrigin")
   panel.setFrameOrigin(saved.map(NSPointFromString) ?? NSPoint(x:f.maxX-160,y:f.minY+36))
   position(false)
  }
 }
 func position(_ save:Bool){
  guard let f=(panel.screen ?? NSScreen.main)?.visibleFrame else{return}
  let p=panel.frame.origin
  let q=NSPoint(x:min(max(f.minX,p.x),f.maxX-132),y:min(max(f.minY,p.y),f.maxY-166))
  panel.setFrameOrigin(q)
  if save{UserDefaults.standard.set(NSStringFromPoint(q),forKey:"companionOrigin")}
  banner.setFrameOrigin(NSPoint(x:min(max(f.minX,q.x-123),f.maxX-246),y:q.y+222>f.maxY ? q.y-61:q.y+166))
 }
 func setPet(_ pet:String,show:Bool){
  guard show,["Nova","Orbit","Pip"].contains(pet) else{dismiss();return}
  if pet != name{
   frames=(0..<10).compactMap{NSImage(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("sprites/"+pet+String($0)+".png"))}
   guard frames.count==10 else{dismiss();return}
   name=pet;frame=0;sprite.image=frames[0]
  }
  if !visible{position(false);panel.orderFrontRegardless();animate()}
 }
 func animate(){
  timer?.invalidate()
  guard visible,!quiet else{return}
  let fast=wave>0 || state != "idle"
  timer=Timer.scheduledTimer(withTimeInterval:fast ? 0.14:0.55,repeats:false){[weak self] _ in
   guard let s=self,s.visible,s.frames.count==10 else{return}
   s.frame+=1
   let index=s.wave>0 ? 10-s.wave:(s.frame%13==8 ? 4:s.frame%4)
   if s.wave>0{s.wave-=1}
   s.sprite.image=s.frames[index];s.animate()
  }
  timer?.tolerance=fast ? 0.02:0.1
 }
 func dismiss(){timer?.invalidate();hide?.invalidate();panel.orderOut(nil);banner.orderOut(nil)}
 func react(_ title:String,_ detail:String,_ status:String="idle"){
  state=status;voice.contentTintColor=status=="listen" ? .systemRed:.white
  guard visible else{return}
  label.stringValue=title;sub.stringValue=detail
  hide?.invalidate();banner.orderFrontRegardless()
  if state=="idle"{
   wave=4
   hide=Timer.scheduledTimer(withTimeInterval:3,repeats:false){[weak self] _ in self?.banner.orderOut(nil)}
  }
  animate()
 }
 @objc func press(_ b:NSButton){
  if b.tag==0{onAction?("new");return}
  if b.tag==1{onAction?("talk");return}
  let menu=NSMenu()
  for (text,cmd) in [("Mac Control & permissions","mac"),("Stop task","cancel"),("Show kstudio","show"),("Type a Mac task…","type"),("Read screen selection…","screen"),("Find a button…","find"),("Apps & tools","apps"),("Companion settings","prefs"),("Hide companion","hide")]{
   let item=menu.addItem(withTitle:text,action:#selector(command(_:)),keyEquivalent:"")
   item.target=self;item.representedObject=cmd
  }
  menu.popUp(positioning:nil,at:NSPoint(x:0,y:40),in:b)
 }
 @objc func command(_ item:NSMenuItem){
  if let cmd=item.representedObject as? String{onAction?(cmd)}
 }
 func capture(_ reply:@escaping Answer){
  panel.orderOut(nil);banner.orderOut(nil);timer?.invalidate()
  DispatchQueue.global(qos:.userInitiated).async{
   let folder=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
   let file=folder.appendingPathComponent("selection.png")
   var result="",err="Selection cancelled or Screen Recording permission missing."
   defer{
    try? FileManager.default.removeItem(at:folder)
    let value=result,problem=err
    DispatchQueue.main.async{
     self.panel.orderFrontRegardless();self.animate()
     reply(value.isEmpty ? nil:value,value.isEmpty ? problem:nil)
    }
   }
   do{
    try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
    let task=Process();task.executableURL=URL(fileURLWithPath:"/usr/sbin/screencapture")
    task.arguments=["-i","-x","-s",file.path];try task.run();task.waitUntilExit()
    guard task.terminationStatus==0,FileManager.default.fileExists(atPath:file.path) else{return}
    let request=VNRecognizeTextRequest();request.recognitionLevel = .accurate
    try VNImageRequestHandler(url:file,options:[:]).perform([request])
    result=String((request.results ?? []).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n").prefix(4800))
    err="No readable text in the selection."
   }catch{err="Could not read selection. Check Screen Recording access."}
  }
 }
}

private func attribute(_ item:AXUIElement,_ name:String)->CFTypeRef? {
 var value:CFTypeRef?
 guard AXUIElementCopyAttributeValue(item,name as CFString,&value) == .success else{return nil}
 return value
}
private func buttonName(_ element:AXUIElement)->String{
 for k in ["AXTitle","AXDescription"] {
  if let t=attribute(element,k) as? String,!t.isEmpty{return t}
 }
 return ""
}
private func center(_ e:AXUIElement)->NSPoint?{
 guard let a=attribute(e,"AXPosition"),let b=attribute(e,"AXSize"),
  CFGetTypeID(a)==AXValueGetTypeID(),CFGetTypeID(b)==AXValueGetTypeID() else{return nil}
 var p=CGPoint.zero,r=CGSize.zero
 guard AXValueGetValue(a as! AXValue,.cgPoint,&p),AXValueGetValue(b as! AXValue,.cgSize,&r),r.width>0,r.height>0 else{return nil}
 return NSPoint(x:p.x+r.width/2,y:(NSScreen.screens.first?.frame.maxY ?? 0)-p.y-r.height/2)
}
extension Companion {
 func ask(_ title:String,placeholder:String)->String?{
  let alert=NSAlert();alert.messageText=title;alert.informativeText=placeholder
  let input=NSTextField(frame:NSRect(x:0,y:0,width:305,height:25))
  alert.accessoryView=input;alert.window.initialFirstResponder=input
  alert.addButton(withTitle:"Preview");alert.addButton(withTitle:"Cancel")
  NSApp.activate(ignoringOtherApps:true)
  guard alert.runModal() == .alertFirstButtonReturn else{return nil}
  let value=input.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
  return value.isEmpty ? nil:value
 }
 func find(_ text:String,app:NSRunningApplication?){
  guard let app=app,app.processIdentifier != ProcessInfo.processInfo.processIdentifier,!app.isTerminated else{react("Choose another app","Bring its window forward first");return}
  guard AXIsProcessTrusted() else{
   let alert=NSAlert();alert.messageText="Button preview needs Accessibility"
   alert.informativeText="Allow kstudio in Privacy & Security → Accessibility only if you want to find and press buttons in other apps. No action was taken."
   alert.addButton(withTitle:"Close");alert.addButton(withTitle:"Open Settings")
   if alert.runModal() == .alertSecondButtonReturn{NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)}
   return
  }
  let pid=app.processIdentifier
  let target=AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(target,0.25)
  let key=text.lowercased()
  react("Looking for a button",app.localizedName ?? "Active app","work")
  DispatchQueue.global(qos:.userInitiated).async{
   var matches=[AXUIElement]()
   let started=Date()
   var todo=[AXUIElement]()
   if let w=attribute(target,"AXFocusedWindow"),CFGetTypeID(w)==AXUIElementGetTypeID(){todo.append(w as! AXUIElement)}
   var count=0
   while !todo.isEmpty && count<600 && Date().timeIntervalSince(started)<4 {
    let e=todo.removeLast();count+=1
    let role=attribute(e,"AXRole") as? String
    if role=="AXButton" && buttonName(e).lowercased()==key {matches.append(e)}
    if let children=attribute(e,"AXChildren") as? [AXUIElement]{todo.append(contentsOf:children.prefix(600))}
   }
   let match=matches.count==1 && todo.isEmpty ? matches[0]:nil
   DispatchQueue.main.async{
    guard let item=match,let point=center(item),!app.isTerminated,
      let screen=NSScreen.screens.first(where:{$0.visibleFrame.contains(point)}) else{self.react("No unique visible match","Use the exact button label");return}
    let original=self.panel.frame.origin
    let x=point.x+35+132<screen.visibleFrame.maxX ? point.x+35:point.x-167
    self.panel.setFrameOrigin(NSPoint(x:x,y:point.y-96));self.position(false)
    self.react("Target found",text)
    let alert=NSAlert();alert.messageText="Press “"+buttonName(item)+"”?"
    alert.informativeText="Target app: "+(app.localizedName ?? "Unknown")+". Check the button and its effect before approving."
    alert.addButton(withTitle:"Cancel");alert.addButton(withTitle:"Press once")
    NSApp.activate(ignoringOtherApps:true)
    let ok=alert.runModal() == .alertSecondButtonReturn
    self.panel.setFrameOrigin(original);self.position(false)
    guard ok else{self.react("Cancelled","Nothing pressed");return}
    guard !app.isTerminated,buttonName(item).lowercased()==key,center(item)==point,
     attribute(item,"AXEnabled") as? Bool == true,
     AXUIElementPerformAction(item,kAXPressAction as CFString) == .success else{self.react("No action","Target changed or unavailable");return}
    self.react("Button pressed",text)
   }
  }
 }
}
