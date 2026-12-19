import AppKit
import Speech
import AVFoundation
import ImagePlayground

final class Media {
 lazy var apple=AppleTools()
 lazy var speaker=AVSpeechSynthesizer()
 lazy var engine=AVAudioEngine()
 var onWords:((String)->Void)?
 var task:SFSpeechRecognitionTask?
 var input:SFSpeechAudioBufferRecognitionRequest?
 var active:UUID?
 var timer:Timer?
 var finishVoice:(()->Void)?
 func stop(){
  timer?.invalidate()
  if input != nil {engine.stop();engine.inputNode.removeTap(onBus:0);input?.endAudio();input=nil}
  task?.finish()
 }
 func dictate(autoFinish:Bool=false,_ callback:@escaping(String?,String?)->Void){
  guard active==nil else {callback(nil,"Already listening");return}
  guard let recognizer=SFSpeechRecognizer(),recognizer.supportsOnDeviceRecognition else{callback(nil,"On-device speech is unavailable for this language.");return}
  let id=UUID();active=id
  var transcript=""
  var silence:Timer?
  func finish(_ error:String?){
   guard self.active==id else{return}
   silence?.invalidate();self.active=nil;self.finishVoice=nil;self.stop();self.task?.cancel();self.task=nil
   callback(transcript.isEmpty ? nil:transcript,transcript.isEmpty ? error ?? "No speech detected.":nil)
  }
  finishVoice={finish(nil)}
  SFSpeechRecognizer.requestAuthorization{status in
   AVCaptureDevice.requestAccess(for:.audio){ok in
    DispatchQueue.main.async {
     guard self.active==id else{return}
     guard ok,status == .authorized else {finish("Enable speech and microphone access in macOS Settings.");return}
     let audio=self.engine.inputNode,format=self.engine.inputNode.outputFormat(forBus:0)
     guard format.channelCount>0,format.sampleRate>0 else {finish("No active microphone.");return}
     let request=SFSpeechAudioBufferRecognitionRequest()
     request.requiresOnDeviceRecognition=true;request.shouldReportPartialResults=true
     self.input=request
     audio.installTap(onBus:0,bufferSize:1024,format:format){buffer,_ in request.append(buffer)}
     self.task=recognizer.recognitionTask(with:request){result,error in
      DispatchQueue.main.async{
       guard self.active==id else{return}
       if let r=result{
        transcript=r.bestTranscription.formattedString
        if autoFinish{self.onWords?(transcript)}
        if autoFinish && !transcript.isEmpty{
         silence?.invalidate()
         silence=Timer.scheduledTimer(withTimeInterval:1.65,repeats:false){_ in finish(nil)}
        }
       }
       if result?.isFinal==true || error != nil{finish("On-device transcription unavailable.")}
      }
     }
     do{try self.engine.start()}catch{finish("Microphone unavailable.");return}
     self.timer=Timer.scheduledTimer(withTimeInterval:30,repeats:false){_ in finish(nil)}
    }
   }
  }
 }
 func handle(_ op:String,_ req:[String:Any],_ callback:@escaping(String?,String?)->Void)->Bool{
  let text=req["value"] as? String ?? ""
  if apple.handle(op,text,req["approved"] as? Bool == true,callback){return true}
  switch op{
   case "listen":dictate(callback)
   case "endVoice":finishVoice?();callback("Stopped",nil)
   case "speak":
    speaker.stopSpeaking(at:.immediate)
    if !text.isEmpty {speaker.speak(AVSpeechUtterance(string:String(text.prefix(5000))))}
    callback("OK",nil)

   case "saveImage":
    let panel=NSSavePanel();panel.allowedContentTypes=[.png];panel.nameFieldStringValue="kstudio.png"
    if panel.runModal() == .OK,let url=panel.url,let data=Data(base64Encoded:text){
     do{try data.write(to:url,options:.atomic)}catch{callback(nil,"Could not save.");return true}
    }
    callback("OK",nil)
   case "launch":
    let names=["Nod","Ollama","Obsidian","Safari","Terminal","Visual Studio Code","Xcode","Finder","Notes","Calculator","Figma","Canva"]
    guard req["approved"] as? Bool == true else{callback(nil,"Confirm first.");return true}
    if names.contains(text),let path=NSWorkspace.shared.fullPath(forApplication:text) {
     NSWorkspace.shared.openApplication(at:URL(fileURLWithPath:path),configuration:NSWorkspace.OpenConfiguration()){app,_ in callback(app == nil ? nil:"Opened "+text,app == nil ? "Launch failed.":nil)}
    }else if let u=URL(string:text),u.host != nil,u.user==nil,u.password==nil,(u.scheme=="https" || text=="http://127.0.0.1:5678/"),u.scheme != nil {apple.safari(u,callback)}
    else{callback(nil,"Application unavailable or invalid HTTPS URL.")}
   default:return false
  }
  return true
 }
}
