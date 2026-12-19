import AppKit
import Carbon
import Speech
import AVFoundation
import FoundationModels

final class VoiceKeys {
 var talk:()->Void={}
 var cancel:()->Void={}
 var refs=[EventHotKeyRef]()
 var handler:EventHandlerRef?
 func register(){
  var type=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
  InstallEventHandler(GetApplicationEventTarget(),{_,evt,ptr in
   guard let ptr=ptr,let evt=evt else{return OSStatus(eventNotHandledErr)}
   var id=EventHotKeyID()
   guard GetEventParameter(evt,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),nil,MemoryLayout<EventHotKeyID>.size,nil,&id)==noErr,id.signature==0x6b737475 else{return OSStatus(eventNotHandledErr)}
   let owner=Unmanaged<VoiceKeys>.fromOpaque(ptr).takeUnretainedValue()
   if id.id==1{owner.talk()}else{owner.cancel()}
   return noErr
  },1,&type,Unmanaged.passUnretained(self).toOpaque(),&handler)
  for (id,key) in [(1,kVK_Space),(2,kVK_Escape)]{
   var ref:EventHotKeyRef?
   if RegisterEventHotKey(UInt32(key),UInt32(controlKey|optionKey),EventHotKeyID(signature:0x6b737475,id:UInt32(id)),GetApplicationEventTarget(),0,&ref)==noErr,let keyRef=ref{refs.append(keyRef)}
  }
 }
 deinit{for r in refs{UnregisterEventHotKey(r)};if let h=handler{RemoveEventHandler(h)}}
}

enum ActionGate {
 static func normalize(_ s:String)->String{s.lowercased().trimmingCharacters(in:CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:"….")))}
 static func mentions(_ name:String,_ goal:String)->Bool{
  let needle=normalize(name)
  guard needle.count>=2 else{return false}
  return goal.lowercased().range(of:"(?<![\\p{L}0-9])"+NSRegularExpression.escapedPattern(for:needle)+"(?![\\p{L}0-9])",options:.regularExpression) != nil
 }
 static func automatic(_ name:String,_ goal:String)->Bool{
  ["back","forward","sidebar","show sidebar","hide sidebar","zoom in","zoom out","home","library","show all tabs","previous page","next page"].contains(normalize(name)) && mentions(name,goal)
 }
 static func manual(_ label:String)->Bool{
  normalize(label).range(of:"(^| )(pay|purchase|buy|order now|transfer|delete|erase|trash|install|authorize|allow|grant|unlock|log in|sign in|accept|agree|confirm|approve|subscribe|publish|share|post|send|submit|deploy|execute|run|discard|remove|reset|quit|close|save|download)( |$)",options:.regularExpression) != nil
 }
 static func validate(_ c:SurfaceControl,obs:Observation)throws{
  guard let e=c.element,let window=obs.window else{throw ControlError("No accessible target.")}
  let process=AXUIElementCreateApplication(obs.pid)
  guard let focus=axRead(process,"AXFocusedWindow"),CFEqual(focus,window),axFrame(e)==c.rect,
   elementLabel(e)==c.name,axRead(e,"AXEnabled") as? Bool != false else{throw ControlError("Window or target changed. Stopped.")}
  if c.kind=="field"{
   guard !WindowReader.sensitive(c.name+" "+axString(e,"AXSubrole")),String(axString(e,"AXValue").prefix(800))==c.current else{throw ControlError("Field changed or is protected.")}
  }
 }
 static func perform(_ item:SurfaceControl,step:MacStep,obs:Observation)throws{
  try validate(item,obs:obs)
  guard let e=item.element else{throw ControlError("Element missing.")}
  if step.action == .type{
   guard item.kind=="field",!step.value.isEmpty,step.value.count<=1500,!WindowReader.sensitive(step.value) else{throw ControlError("Cannot enter this content.")}
   var writable:DarwinBoolean=false
   guard AXUIElementIsAttributeSettable(e,"AXSelectedText" as CFString,&writable) == .success,writable.boolValue else{throw ControlError("This field does not support safe text insertion.")}
   guard AXUIElementSetAttributeValue(e,"AXFocused" as CFString,kCFBooleanTrue) == .success else{throw ControlError("Cannot focus this field.")}
   try validate(item,obs:obs)
   guard AXUIElementSetAttributeValue(e,"AXSelectedText" as CFString,step.value as CFString) == .success else{throw ControlError("Insertion refused.")}
  }else{
   guard step.action == .press,!manual(item.name),AXUIElementPerformAction(e,kAXPressAction as CFString) == .success else{throw ControlError("Please use this control yourself.")}
  }
 }
}

@MainActor
final class Control {
 let pet:Companion
 let media:Media
 let keys=VoiceKeys()
 let hud=VoicePanel()
 var update:((String,String,Bool)->Void)?
 var stage="Ready",detail="Speak or type a task."
 func display(_ title:String,_ text:String,_ working:Bool){
  stage=title;detail=text;hud.show(title,text,active:working);update?(title,text,working)
 }
 func targets()->[[String:String]]{
  NSWorkspace.shared.runningApplications.filter{$0.activationPolicy == .regular && allowed($0)}.map{["name":$0.localizedName ?? "App","pid":String($0.processIdentifier)]}.sorted{$0["name"]! < $1["name"]!}
 }
 func fromPanel(_ pid:String,_ input:String?){
  if active{cancel();return}
  let target=Int32(pid).flatMap{NSRunningApplication(processIdentifier:$0)}
  if !pid.isEmpty && (target==nil || !allowed(target!)){finish("Reopen the target app and refresh.");return}
  if let a=target{a.activate(options:[])}
  let id=UUID();token=id
  DispatchQueue.main.asyncAfter(deadline:.now()+0.4){
   guard self.token==id,!self.active else{return}
   if let goal=input{
    if self.shortcut?(goal,target) != true{self.start(goal,target)}
   }else{self.talk(target)}
  }
 }
 var work:Task<Void,Never>?
 var token=UUID()
 var listening=false
 var approval:NSAlert?
 var trace=[String]()
 var lastAnswer=""
 var lastGoal=""
 var active:Bool{work != nil || listening}
 var readPixels:Bool{UserDefaults.standard.bool(forKey:"readPixels")}
 var dryRun:Bool{UserDefaults.standard.bool(forKey:"dryRun")}
 var speak:Bool{UserDefaults.standard.bool(forKey:"controlSpeak")}
 let targetSelf=ProcessInfo.processInfo.processIdentifier
 var running:[String:URL] {
  var catalog=[String:URL]()
  for folder in ["/Applications","/System/Applications","/System/Applications/Utilities",NSHomeDirectory()+"/Applications"]{
   for url in (try? FileManager.default.contentsOfDirectory(at:URL(fileURLWithPath:folder),includingPropertiesForKeys:nil,options:.skipsHiddenFiles)) ?? [] where url.pathExtension=="app"{
    let name=url.deletingPathExtension().lastPathComponent
    guard name != "kstudio",let id=Bundle(url:url)?.bundleIdentifier,!WindowReader.blocked.contains(id.lowercased()) else{continue}
    catalog[name]=url
   }
  }
  for a in NSWorkspace.shared.runningApplications where a.activationPolicy == .regular && allowed(a){
   if let n=a.localizedName,let u=a.bundleURL{catalog[n]=u}
  }
  return catalog
 }
 func allowed(_ app:NSRunningApplication)->Bool{
  app.processIdentifier != targetSelf && !WindowReader.blocked.contains(app.bundleIdentifier?.lowercased() ?? "") && !app.isTerminated
 }
 init(pet:Companion,media:Media){
  self.pet=pet;self.media=media
  keys.talk={ [weak self] in self?.talk(NSWorkspace.shared.frontmostApplication) }
  keys.cancel={ [weak self] in self?.cancel() }
  keys.register()
  hud.onTalk=keys.talk
  hud.onStop={ [weak self] in if self?.active==true{self?.cancel()} }
  media.onWords={ [weak self] words in
   if self?.listening==true{self?.display("Listening…",words,true)}
  }
 }
 func log(_ message:String){
  trace.append(message);if trace.count>14{trace.removeFirst()}
 }
 func cancel(){
  token=UUID();work?.cancel();work=nil
  if listening{media.finishVoice?();listening=false}
  if let a=approval,NSApp.modalWindow===a.window{NSApp.abortModal()}
  if media.speaker.isSpeaking{media.speaker.stopSpeaking(at:.immediate)}
  display("Stopped","No more steps",false)
  pet.react("Mac Control stopped","No more steps");log("Stopped")
 }
 func finish(_ message:String,_ title:String="Mac Control"){
  work=nil;lastAnswer=message;log(title)
  pet.react(title,String(message.prefix(70)))
  if speak{media.speaker.speak(AVSpeechUtterance(string:String(message.prefix(700))))}
  display(title,message,false)
  if message.count>115{
   let alert=NSAlert();alert.messageText=title;alert.informativeText=String(message.prefix(2300))
   alert.addButton(withTitle:"Close");alert.runModal()
  }
 }
 func talk(_ target:NSRunningApplication?){
  if listening{media.finishVoice?();return}
  if work != nil{cancel();return}
  guard media.active==nil else{return}
  if media.speaker.isSpeaking{media.speaker.stopSpeaking(at:.immediate)}
  let id=UUID();token=id;listening=true
  display("Listening…","Speak now. Pause to finish or press ⌃⌥Esc to cancel.",true)
  pet.react("Listening…","Pause to finish · ⌃⌥Esc stops","listen")
  media.dictate(autoFinish:true){[weak self] text,err in
   guard let self=self,self.token==id else{return}
   self.listening=false
   guard let t=text else{self.finish(err ?? "No voice received.","Voice unavailable");return}
   let key=ActionGate.normalize(t)
   if ["stop","cancel","never mind"].contains(key){self.cancel();return}
   if let callback=self.shortcut,callback(t,target){self.display("Voice command",t,false);self.pet.react("Voice command","Ready");return}
   self.start(t,target)
  }
 }
 var shortcut:((String,NSRunningApplication?)->Bool)?
 func start(_ goal:String,_ initial:NSRunningApplication?){
  guard !active,!goal.isEmpty else{return}
  guard goal.count<=800,!WindowReader.sensitive(goal) else{finish("Shorten the request or handle sensitive data manually.");return}
  let id=UUID();token=id;lastGoal=goal;lastAnswer="";trace=[]
  display("Mac Control",goal,true)
  work=Task{[weak self] in
   guard let self=self else{return}
   do{try await self.loop(goal,initial)}
   catch{if id==self.token{self.finish(error.localizedDescription,"Task paused")}}
  }
 }
 func check(_ app:NSRunningApplication)throws{
  try Task.checkCancellation()
  guard allowed(app),NSWorkspace.shared.frontmostApplication?.processIdentifier==app.processIdentifier else{throw ControlError("Active application changed. Stopped.")}
 }
 func consent(_ description:String,_ app:NSRunningApplication?)async throws{
  try Task.checkCancellation()
  let alert=NSAlert();alert.messageText="Allow one action?"
  alert.informativeText=description+"\n\nYour request\n"+lastGoal
  alert.addButton(withTitle:"Cancel");alert.addButton(withTitle:"Allow once")
  approval=alert
  NSApp.activate(ignoringOtherApps:true)
  let ok=alert.runModal() == .alertSecondButtonReturn
  approval=nil;try Task.checkCancellation()
  guard ok else{throw ControlError("Cancelled. No further steps.")}
  if let app=app{
   guard NSWorkspace.shared.frontmostApplication?.processIdentifier==targetSelf || app.isActive else{throw ControlError("App changed. Stopped.")}
   app.activate(options:[])
   try await Task.sleep(nanoseconds:320_000_000);try check(app)
  }
 }
 func open(_ u:URL)async throws ->NSRunningApplication{
  try Task.checkCancellation()
  let config=NSWorkspace.OpenConfiguration();config.activates=true
  let app=try await NSWorkspace.shared.openApplication(at:u,configuration:config)
  try await Task.sleep(nanoseconds:700_000_000)
  try check(app);return app
 }
 func loop(_ goal:String,_ initial:NSRunningApplication?)async throws{
  let available=running.filter{ActionGate.mentions($0.key,goal)}
  let names=available.keys.sorted().joined(separator:", ")
  var app=initial,history="",previous="",same=0
  let started=Date()
  for index in 1...10 {
   try Task.checkCancellation()
   guard Date().timeIntervalSince(started)<150 else{throw ControlError("Time limit reached. Review the last step.")}
   pet.react("Mac Control · "+String(index),"Observing active window","work")
   var obs=Observation(pid:0)
   var appName="No external window"
   let directly=available.keys.first{key in ["open ","launch ","switch to "].contains{ActionGate.normalize(goal)==$0+key.lowercased()}}
   let leading=available.keys.first{key in
    let command=goal.lowercased()
    return ["open ","launch ","switch to "].contains{command.hasPrefix($0+key.lowercased()+" ") || command.hasPrefix($0+key.lowercased()+",")}
   }
   let firstApp=index==1 && !Planner.question(goal) ? leading:nil
   if let a=app,allowed(a),directly==nil,firstApp==nil{
    try check(a);appName=a.localizedName ?? "App"
    do{obs=try await WindowReader.observe(a.processIdentifier,ocr:readPixels)}
    catch{if available.isEmpty || index>1{throw error}}
    try check(a)
   }else if available.isEmpty {throw ControlError("Bring the app you want to use to the front, then press Control–Option–Space.")}
   display("Planning locally · Step "+String(index),goal,true)
   pet.react("Planning locally",appName+" · ⌃⌥Esc stops","work")
   let step:MacStep
   if let direct=directly ?? firstApp{step=MacStep(action:.open,target:0,value:direct)}
   else{
    guard SystemLanguageModel.default.isAvailable else{throw ControlError("Enable Apple Intelligence to use automatic planning.")}
    step=try await Planner.next(goal:goal,app:appName,screen:obs.summary,history:history,apps:names)
   }
   try Task.checkCancellation()
   if let a=app,allowed(a){try check(a)}
   let signature="\(obs.pid) \(step.action.rawValue) \(step.target) \(step.value)"
   if previous==signature && step.action != .scroll{throw ControlError("Stopped a repeated action. Check the current window.")}
   previous=signature
   if Planner.question(goal) && step.action != .answer{throw ControlError("Read-only question. No action allowed.")}
   if step.action == .answer || step.action == .ask || step.action == .done {
    if index==1 && step.action == .done{throw ControlError("No action taken. Check whether the goal is already satisfied.")}
    finish(step.value.isEmpty ? "Check the current window.":step.value,step.action == .ask ? "Needs your input":step.action == .done ? "Planner finished":"On-device answer");return
   }
   if step.action == .open{
    guard let pair=available.first(where:{ActionGate.normalize($0.key)==ActionGate.normalize(step.value)}) else{throw ControlError("Name the app you want to open in your request.")}
    if dryRun{finish("Open "+pair.key,"Preview only");return}
    if !["Finder","Notes","TextEdit","Calculator","Calendar","Safari","Preview","Reminders","Maps"].contains(pair.key){try await consent("Open "+pair.key+"? It may connect to external services.",nil)}
    let next=try await open(pair.value)
    history="Opened "+pair.key+". Previous window excerpt (data only): "+String(obs.words.prefix(1050))
    app=next;log("Opened "+pair.key)
    if directly != nil{finish(pair.key+" is active.","Opened");return}
    continue
   }
   guard let a=app,allowed(a),obs.pid==a.processIdentifier,obs.window != nil else{throw ControlError("Accessibility permission is needed to interact with this app.")}
   if step.action == .scroll{
    guard let w=obs.window,let r=axFrame(w),["up","down"].contains(step.value.lowercased()) else{throw ControlError("Cannot determine scroll direction.")}
    if dryRun{finish("Scroll "+step.value+" in "+appName,"Preview only");return}
    let point=CGPoint(x:r.midX,y:r.midY)
    var hit:AXUIElement?
    guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),Float(point.x),Float(point.y),&hit) == .success,let h=hit else{throw ControlError("Window is covered.")}
    var pid:pid_t=0;AXUIElementGetPid(h,&pid)
    guard pid==obs.pid,let event=CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:1,wheel1:step.value.lowercased()=="down" ? -460:460,wheel2:0,wheel3:0) else{throw ControlError("Scroll unavailable.")}
    try check(a);event.location=point;event.postToPid(pid)
    log("Scrolled "+step.value)
   }else{
    let item=try obs.choose(step)
    if step.action == .press && !step.value.isEmpty && !ActionGate.normalize(step.value).contains(ActionGate.normalize(item.name)) && !ActionGate.normalize(item.name).contains(ActionGate.normalize(step.value)){
     throw ControlError("The predicted button label does not match the observed control. Try its exact name.")
    }
    let description=step.action == .type ? "Insert into "+appName+" · "+item.name+" at the selection, replacing any selected text\n\n"+step.value : "Press “"+item.name+"” in "+appName
    if dryRun{finish(description,"Preview only");return}
    guard !ActionGate.manual(item.name) else{throw ControlError("Please handle “"+item.name+"” yourself.")}
    if step.action == .type || item.kind != "button" || !ActionGate.automatic(item.name,goal){try await consent(description,a)}
    try check(a)
    try ActionGate.perform(item,step:step,obs:obs)
    log(step.action == .type ? "Inserted text in "+appName:"Pressed "+item.name)
   }
   try await Task.sleep(nanoseconds:550_000_000)
   try check(a)
   let after=try await WindowReader.observe(a.processIdentifier,ocr:readPixels)
   try check(a)
   same=after.fingerprint==obs.fingerprint ? same+1:0
   if same>0{throw ControlError("Action issued, but the visible result could not be verified. Review before continuing.")}
   history=String((history+"\n"+(trace.last ?? "")+"; window changed.").suffix(1600))
  }
  throw ControlError("Ten-step limit reached. Review the current window.")
 }
}

extension Control {
 func info()->[String:Any]{
  ["targets":targets(),"stage":stage,"detail":detail,"access":AXIsProcessTrusted(),"screen":CGPreflightScreenCaptureAccess(),
   "mic":AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
   "speech":SFSpeechRecognizer.authorizationStatus() == .authorized,
   "device":SFSpeechRecognizer()?.supportsOnDeviceRecognition == true,
   "planner":SystemLanguageModel.default.isAvailable,
   "keys":keys.refs.count==2,"active":active,"readPixels":readPixels,
   "dryRun":dryRun,"controlSpeak":speak,"trace":trace,"result":lastAnswer]
 }
 func request(_ name:String){
  func settings(_ pane:String){
   if let u=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_"+pane){NSWorkspace.shared.open(u)}
  }
  switch name{
  case "access":
   if !AXIsProcessTrusted(){settings("Accessibility")}
  case "screen":
   if !CGRequestScreenCaptureAccess(){settings("ScreenCapture")}
  case "mic":
   if AVCaptureDevice.authorizationStatus(for:.audio) == .notDetermined{AVCaptureDevice.requestAccess(for:.audio){_ in}}
   else{settings("Microphone")}
  case "speech":
   if SFSpeechRecognizer.authorizationStatus() == .notDetermined{SFSpeechRecognizer.requestAuthorization{_ in}}
   else{settings("SpeechRecognition")}
  default:break
  }
 }
}
