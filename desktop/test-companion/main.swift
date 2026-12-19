import AppKit
let app=NSApplication.shared
app.setActivationPolicy(.accessory)
let c=Companion()
func snap(_ v:NSView,_ file:String){
 let r=v.bitmapImageRepForCachingDisplay(in:v.bounds)!
 v.cacheDisplay(in:v.bounds,to:r)
 try! r.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:file))
}
var event=""
c.onAction={event=$0}
for name in ["Orbit","Pip","Nova"] {
 c.setPet(name,show:true)
 precondition(c.visible && c.frames.count==10)
 c.react("New chat","Ready for a message")
 RunLoop.main.run(until:Date(timeIntervalSinceNow:0.77))
 snap(c.panel.contentView!,"out/"+name+".png")
 precondition(c.banner.isVisible)
}
c.voice.performClick(nil);precondition(event=="talk")
c.bar.subviews.compactMap{$0 as? NSButton}.first!.performClick(nil)
precondition(event=="new")
c.dismiss()
precondition(!c.banner.isVisible && !c.visible && c.timer?.isValid != true)
print("3 characters, 30 frames, HUD, toolbar events and dismissal passed")
