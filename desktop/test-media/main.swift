import AppKit
import Speech
import ImagePlayground
let app=NSApplication.shared
let a=AppleTools()
print("Speech",SFSpeechRecognizer()?.supportsOnDeviceRecognition == true)
print("Playground interface",ImagePlaygroundViewController.isAvailable)
let vc=ImagePlaygroundViewController()
vc.concepts=[.text("Sunset")]
vc.allowedGenerationStyles=[.illustration,.sketch,.animation]
print("Styles",vc.allowedGenerationStyles.count)
_ = a.handle("intelligence","What is 12 plus 14? Reply with just the number.",false){v,e in
 print(v ?? e ?? "No result");exit(v?.contains("26")==true ? 0:1)
}
RunLoop.main.run(until:Date(timeIntervalSinceNow:45))
exit(2)
