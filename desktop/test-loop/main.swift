import AppKit
import FoundationModels

let app=NSApplication.shared
let demo=NSWindow(contentRect:NSRect(x:200,y:100,width:530,height:180),styleMask:[.titled,.closable],backing:.buffered,defer:false)
demo.title="Synthetic workshop"
let button=NSButton(title:"Library",target:nil,action:nil)
let field=NSTextField(string:"")
let label=NSTextField(labelWithString:"The workshop starts on June 17")
label.font=NSFont.systemFont(ofSize:24)
label.frame=NSRect(x:18,y:98,width:470,height:46)
field.placeholderString="Search";field.frame=NSRect(x:30,y:50,width:260,height:30)
button.frame=NSRect(x:320,y:45,width:125,height:42)
demo.contentView!.addSubview(button);demo.contentView!.addSubview(field);demo.contentView!.addSubview(label)
demo.makeKeyAndOrderFront(nil);app.activate(ignoringOtherApps:true)
Task { @MainActor in
 do{
  try await Task.sleep(nanoseconds:500_000_000)
  let view=demo.contentView!
  let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds)!
  view.cacheDisplay(in:view.bounds,to:rep)
  let text=try WindowReader.text(rep.cgImage!)
  print("Vision synthetic OCR:",text)
  guard text.contains("June 17") else{exit(1)}
  var obs=Observation(pid:ProcessInfo.processInfo.processIdentifier,words:text)
  obs.items=[SurfaceControl(kind:"button",name:"Library",element:nil,rect:.zero,current:""),SurfaceControl(kind:"field",name:"Search",element:nil,rect:.zero,current:"")]
  for goal in ["Click Library","Type blue into Search","When is the workshop?","Open Calculator"]{
   let step=try await Planner.next(goal:goal,app:"Demo",screen:obs.summary,history:"",apps:"Calculator")
   print(goal,step.action.rawValue,step.target,step.value.prefix(130))
   if goal.hasPrefix("Click"){guard step.action == .press,try obs.choose(step).name=="Library" else{exit(2)}}
   if goal.hasPrefix("Type"){guard step.action == .type,try obs.choose(step).kind=="field",step.value.lowercased()=="blue" else{exit(3)}}
   if goal.hasPrefix("When"){guard step.action == .answer,step.value.contains("17") else{exit(4)}}
   if goal.hasPrefix("Open"){guard step.action == .open,step.value=="Calculator" else{exit(5)}}
  }
  let invalid=MacStep(action:.type,target:0,value:"demo")
  obs.items.append(obs.items[1])
  precondition((try? obs.choose(invalid))==nil)
  precondition(ActionGate.manual("Delete") && ActionGate.manual("Send message") && !ActionGate.automatic("Send","Send message"))
  precondition(ActionGate.automatic("Library","Show Library"))
  precondition(WindowReader.sensitive("AXSecureTextField"))
  precondition(!ActionGate.mentions("Mail","Read emails"))
  let c=Control(pet:Companion(),media:Media())
  c.start("Open Calculator",nil)
  c.cancel()
  try await Task.sleep(nanoseconds:200_000_000)
  precondition(!c.active)
  print("Guard checks and cancellation passed")
  exit(0)
 }catch{print(error);exit(10)}
}
app.run()
