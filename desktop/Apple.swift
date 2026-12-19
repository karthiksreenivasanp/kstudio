import AppKit
import FoundationModels
import ImagePlayground

typealias Answer = (String?,String?)->Void
final class AppleTools:NSObject,ImagePlaygroundViewController.Delegate,NSWindowDelegate {
 var sheet:NSWindow?
 var completion:Answer?
 func safari(_ url:URL,_ reply:@escaping Answer){
  NSWorkspace.shared.open([url],withApplicationAt:URL(fileURLWithPath:"/Applications/Safari.app"),configuration:NSWorkspace.OpenConfiguration()){_,error in
   reply(error==nil ? "Opened in Safari. Return here to summarize the active tab.":nil,error?.localizedDescription)
  }
 }
 func finish(_ value:String?,_ error:String?){
  let callback=completion;completion=nil
  sheet?.delegate=nil;sheet?.close();sheet=nil
  callback?(value,error)
 }
 func windowWillClose(_ notification:Notification){sheet=nil;finish(nil,"Image Playground closed.")}
 func imagePlaygroundViewControllerDidCancel(_ controller:ImagePlaygroundViewController){finish(nil,"Image Playground closed.")}
 func imagePlaygroundViewController(_ controller:ImagePlaygroundViewController,didCreateImageAt url:URL){
  guard let bytes=try? Data(contentsOf:url),let rep=NSBitmapImageRep(data:bytes),let png=rep.representation(using:.png,properties:[:]) else{finish(nil,"Could not read the generated image.");return}
  finish(png.base64EncodedString(),nil)
 }
 func handle(_ op:String,_ text:String,_ approved:Bool,_ reply:@escaping Answer)->Bool {
  switch op {
  case "illustrate":
   guard ImagePlaygroundViewController.isAvailable else{reply(nil,"Image Playground is unavailable. Try the standalone app.");return true}
   let vc=ImagePlaygroundViewController()
   vc.delegate=self;vc.concepts=[.text(text)]
   vc.allowedGenerationStyles=[.illustration,.sketch,.animation]
   vc.selectedGenerationStyle = .illustration
   let w=NSWindow(contentViewController:vc)
   w.title="Image Playground";w.isReleasedWhenClosed=false;w.delegate=self
   w.setContentSize(NSSize(width:800,height:650));w.center();completion=reply;sheet=w;w.makeKeyAndOrderFront(nil)
  case "systemApp":
   guard approved,["Siri","Image Playground"].contains(text) else{reply(nil,"Confirm opening the app.");return true}
   NSWorkspace.shared.openApplication(at:URL(fileURLWithPath:"/System/Applications/"+text+".app"),configuration:NSWorkspace.OpenConfiguration()){_,err in reply(err==nil ? "Opened "+text:nil,err?.localizedDescription)}
  case "intelligence":
   if #available(macOS 26.0,*) {
    guard SystemLanguageModel.default.isAvailable else{reply(nil,"Apple Intelligence is unavailable in System Settings.");return true}
    Task{
     do {
      let session=LanguageModelSession(instructions:"Answer the user directly. You have no tools. Never claim you performed an external action.")
      let answer=try await session.respond(to:String(text.prefix(4000)))
      reply(answer.content,nil)
     }catch{reply(nil,error.localizedDescription)}
    }
   }else{reply(nil,"Apple Intelligence requires macOS 26 or later.")}
  case "safari":
   guard approved else{reply(nil,"Approve Safari first.");return true}
   if let u=URL(string:text),u.scheme=="https",u.host != nil,u.user==nil,u.password==nil{safari(u,reply)}
   else{
    var search=URLComponents(string:"https://www.google.com/search")!
    search.queryItems=[URLQueryItem(name:"q",value:text)]
    safari(search.url!,reply)
   }
  case "page":
   guard approved else{reply(nil,"Approve reading the front tab.");return true}
   DispatchQueue.global(qos:.userInitiated).async{
    let script="""
    tell application "Safari"
     if (count of windows) is 0 then return ""
     set currentPage to current tab of front window
     set address to URL of currentPage
     if address does not start with "https://" then return ""
     set contentText to text of currentPage
     if (length of contentText) > 9000 then set contentText to text 1 thru 9000 of contentText
     return (name of currentPage as text) & linefeed & contentText
    end tell
    """
    var error:NSDictionary?
    guard let value=NSAppleScript(source:script)?.executeAndReturnError(&error).stringValue,!value.isEmpty else{reply(nil,"Open an HTTPS page in Safari and allow kstudio in Privacy & Security → Automation. You can also paste text directly.");return}
    reply(value,nil)
   }
  default:return false
  }
  return true
 }
}
