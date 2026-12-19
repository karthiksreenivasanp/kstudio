import AppKit

@MainActor
final class VoicePanel:NSObject {
 let panel=NSPanel(contentRect:NSRect(x:0,y:0,width:414,height:84),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
 let status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
 let title=NSTextField(labelWithString:"")
 let detail=NSTextField(labelWithString:"")
 let stop=NSButton()
 var expiry:Timer?
 var onTalk:()->Void={}
 var onStop:()->Void={}
 var onShow:()->Void={}
 var onControl:()->Void={}
 override init(){
  super.init()
  panel.level = .statusBar;panel.isOpaque=false;panel.backgroundColor = .clear
  panel.hidesOnDeactivate=false;panel.isFloatingPanel=true;panel.isReleasedWhenClosed=false
  panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
  panel.isMovableByWindowBackground=true;panel.appearance=NSAppearance(named:.darkAqua)
  let view=panel.contentView!
  view.wantsLayer=true;view.layer?.cornerRadius=24;view.layer?.backgroundColor=NSColor(white:0.095,alpha:0.98).cgColor
  view.layer?.borderWidth=1;view.layer?.borderColor=NSColor.white.withAlphaComponent(0.24).cgColor
  for (i,f) in [title,detail].enumerated(){
   f.frame=NSRect(x:20,y:i==0 ? 48:10,width:330,height:i==0 ? 21:36)
   f.font=NSFont.systemFont(ofSize:i==0 ? 15:13,weight:i==0 ? .semibold:.regular)
   f.textColor = .white;f.maximumNumberOfLines=i==0 ? 1:2;f.lineBreakMode = .byTruncatingTail
   view.addSubview(f)
  }
  stop.frame=NSRect(x:353,y:21,width:42,height:42);stop.isBordered=false
  stop.target=self;stop.action=#selector(end);stop.toolTip="Stop or dismiss"
  view.addSubview(stop)
  status.button?.title=" kstudio";status.button?.imagePosition = .imageLeading
  status.button?.image=NSImage(systemSymbolName:"waveform",accessibilityDescription:"kstudio voice")
  let menu=NSMenu()
  for (label,action) in [("Talk   ⌃⌥Space",#selector(talk)),("Stop   ⌃⌥Esc",#selector(end)),("Show kstudio",#selector(showApp)),("Mac Control",#selector(settings)),("Quit kstudio",#selector(quit))]{
   let item=menu.addItem(withTitle:label,action:action,keyEquivalent:"")
   item.target=self
  }
  status.menu=menu
 }
 @objc func talk(){onTalk()}
 @objc func end(){onStop();hide()}
 @objc func showApp(){onShow()}
 @objc func settings(){onControl()}
 @objc func quit(){NSApp.terminate(nil)}
 func hide(){expiry?.invalidate();panel.orderOut(nil);status.button?.title=" kstudio"}
 func show(_ message:String,_ subtitle:String,active:Bool){
  expiry?.invalidate()
  title.stringValue=message;detail.stringValue=String(subtitle.suffix(115))
  let listening=message.contains("Listening")
  title.textColor=listening ? .systemMint:.white
  status.button?.title=active ? (listening ? " Listening":" Working"):" kstudio"
  let symbol=active ? "stop.circle.fill":"xmark.circle.fill"
  stop.image=NSImage(systemSymbolName:symbol,accessibilityDescription:active ? "Stop":"Dismiss")?.withSymbolConfiguration(.init(pointSize:27,weight:.medium))
  stop.contentTintColor=active ? .systemRed:.lightGray
  if !panel.isVisible,let f=(NSScreen.screens.first{$0.frame.contains(NSEvent.mouseLocation)} ?? NSScreen.main)?.visibleFrame{
   panel.setFrameOrigin(NSPoint(x:f.midX-207,y:f.minY+26))
  }
  panel.orderFrontRegardless()
  if !active{expiry=Timer.scheduledTimer(withTimeInterval:7,repeats:false){[weak self] _ in Task{@MainActor in self?.hide()}}}
 }
}
