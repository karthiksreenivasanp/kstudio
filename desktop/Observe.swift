import AppKit
import Vision
import ScreenCaptureKit

struct ControlError:LocalizedError {
 let text:String
 init(_ text:String){self.text=text}
 var errorDescription:String?{text}
}
func axRead(_ item:AXUIElement,_ key:String)->CFTypeRef?{
 var v:CFTypeRef?
 guard AXUIElementCopyAttributeValue(item,key as CFString,&v) == .success else{return nil}
 return v
}
func axString(_ item:AXUIElement,_ key:String)->String{
 (axRead(item,key) as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
}
func axFrame(_ item:AXUIElement)->CGRect? {
 guard let origin=axRead(item,"AXPosition"),let size=axRead(item,"AXSize"),
  CFGetTypeID(origin)==AXValueGetTypeID(),CFGetTypeID(size)==AXValueGetTypeID() else{return nil}
 var p=CGPoint.zero,s=CGSize.zero
 guard AXValueGetValue(origin as! AXValue,.cgPoint,&p),AXValueGetValue(size as! AXValue,.cgSize,&s),
  s.width>0,s.height>0 else{return nil}
 return CGRect(origin:p,size:s)
}
func cleanLabel(_ t:String)->String{
 String(t.split(whereSeparator:{$0.isNewline}).joined(separator:" ").prefix(110))
}
func elementLabel(_ e:AXUIElement)->String{
 for k in ["AXTitle","AXDescription","AXPlaceholderValue","AXHelp"]{
  let s=axString(e,k)
  if !s.isEmpty{return cleanLabel(s)}
 }
 return ""
}
struct SurfaceControl {
 let kind:String
 let name:String
 let element:AXUIElement?
 let rect:CGRect
 let current:String
}
struct Observation {
 var pid:pid_t
 var window:AXUIElement?
 var title=""
 var items=[SurfaceControl]()
 var words=""
 var source="Accessibility"
 var summary:String {
  let controls=items.enumerated().map{"\($0.offset+1) \($0.element.kind) \($0.element.name) "+String($0.element.current.prefix(70))}
  return "Window: "+title+"\n"+controls.joined(separator:"\n")+"\nText: "+words
 }
 var fingerprint:Int {summary.hashValue}
 func choose(_ step:MacStep)throws->SurfaceControl{
  if step.target>0 && step.target<=items.count {
   let c=items[step.target-1]
   if step.action == .type && c.kind != "field"{throw ControlError("The selected target is not editable.")}
   if step.action == .press && c.kind=="field"{throw ControlError("Use a typing request for this field.")}
   return c
  }
  let matches=items.filter{$0.kind=="field"}
  if step.action == .type && step.target==0 && matches.count==1{return matches[0]}
  throw ControlError("No unambiguous target. Try its exact label.")
 }
}
enum WindowReader {
 static let blocked=["com.apple.keychainaccess","com.apple.passwords","com.apple.systempreferences","com.apple.terminal","com.googlecode.iterm2","com.1password.1password","com.agilebits.onepassword7","com.apple.securityagent","com.apple.loginwindow"]
 static func sensitive(_ s:String)->Bool{
  s.range(of:"password|passcode|one.time code|verification code|secret key|credit card|cvv|security code|private key|recovery phrase|access token|api key|bank account|securetextfield",options:[.regularExpression,.caseInsensitive]) != nil
 }
 static func ax(_ pid:pid_t)throws->Observation{
  let process=AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(process,0.18)
  guard let w=axRead(process,"AXFocusedWindow"),CFGetTypeID(w)==AXUIElementGetTypeID() else{return Observation(pid:pid)}
  let window=w as! AXUIElement
  let title=cleanLabel(axString(window,"AXTitle"))
  guard !sensitive(title) else{throw ControlError("Sensitive window. Please handle this yourself.")}
  var result=Observation(pid:pid,window:window,title:title)
  let bounds=axFrame(window)
  var pending=[window],count=0
  let started=Date()
  while let e=pending.popLast(){
   if count>=450 || result.items.count>=52 || Date().timeIntervalSince(started)>2.5{break}
   count+=1
   let role=axString(e,"AXRole")
   if ["AXMenuBar","AXMenu","AXToolbarButton","AXDockItem"].contains(role){continue}
   if role=="AXSecureTextField" || (role=="AXTextField" && sensitive(axString(e,"AXSubrole"))){throw ControlError("Secure input detected. Control paused.")}
   if let kind=["AXButton":"button","AXLink":"link","AXCheckBox":"checkbox","AXRadioButton":"radio","AXPopUpButton":"popup","AXTab":"tab","AXTextField":"field","AXTextArea":"field","AXComboBox":"field","AXStaticText":"text","AXHeading":"text"][role],
      let r=axFrame(e),bounds?.intersects(r) != false {
    let name=elementLabel(e)
    if sensitive(name){continue}
    if kind=="text"{
     if result.words.count<2800{result.words+=String(axString(e,"AXValue").prefix(850))+" "}
    }else if axRead(e,"AXEnabled") as? Bool != false {
     let value=kind=="field" ? String(axString(e,"AXValue").prefix(800)):""
     if !name.isEmpty || kind=="field"{
      result.items.append(SurfaceControl(kind:kind,name:name,element:e,rect:r,current:value))
      if !value.isEmpty && result.words.count<2600{result.words+=value+" "}
     }
    }
   }
   if let children=axRead(e,"AXChildren") as? [AXUIElement]{pending.append(contentsOf:children.prefix(450).reversed())}
  }
  return result
 }
 static func text(_ image:CGImage)throws->String{
  let req=VNRecognizeTextRequest();req.recognitionLevel = .fast
  try VNImageRequestHandler(cgImage:image,options:[:]).perform([req])
  return String((req.results ?? []).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n").prefix(3000))
 }
 static func observe(_ pid:pid_t,ocr:Bool) async throws ->Observation {
  var result=try AXIsProcessTrusted() ? ax(pid):Observation(pid:pid)
  if ocr && CGPreflightScreenCaptureAccess() && result.words.trimmingCharacters(in:.whitespacesAndNewlines).count<60 {
   let content=try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
   let wins=content.windows.filter{$0.owningApplication?.processID==pid && $0.windowLayer==0 && $0.frame.width>80 && $0.frame.height>70}
   let candidates=wins.filter{w in
    if let win=result.window,let r=axFrame(win){return abs(w.frame.minX-r.minX)<4 && abs(w.frame.minY-r.minY)<4 && abs(w.frame.width-r.width)<6}
    return wins.count==1
   }
   if candidates.count==1,let w=candidates.first,!sensitive(w.title ?? ""){
    let config=SCStreamConfiguration()
    config.width=Int(min(1550,w.frame.width*1.3));config.height=Int(CGFloat(config.width)*w.frame.height/w.frame.width)
    config.showsCursor=false;config.captureResolution = .nominal
    let image=try await SCScreenshotManager.captureImage(contentFilter:SCContentFilter(desktopIndependentWindow:w),configuration:config)
    let words=try text(image)
    guard !sensitive(words) else{throw ControlError("Sensitive text detected. Control paused.")}
    result.words=words;result.source="On-device OCR";result.title=cleanLabel(w.title ?? result.title)
   }
  }
  guard result.window != nil || !result.words.isEmpty else{
   throw ControlError("No readable window. Open Mac Control → Permissions or switch to a standard window.")
  }
  return result
 }
}
