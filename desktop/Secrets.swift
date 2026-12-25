import AppKit
import Security

// Keys never enter the WebView, the environment, command arguments or project files.
enum Secrets {
 static let names=["clock":"KSTUDIO_CLOCK","google":"GOOGLE_ACCESS_TOKEN","github":"GITHUB_TOKEN","figma":"FIGMA_TOKEN","canva":"CANVA_ACCESS_TOKEN","huggingface":"HF_TOKEN","groq":"GROQ_API_KEY","openrouter":"OPENROUTER_API_KEY","cloudflare":"CLOUDFLARE_API_TOKEN","account":"CLOUDFLARE_ACCOUNT_ID"]
 static func query(_ key:String)->[String:Any] {
  [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"local.kstudio.desktop.providers",kSecAttrAccount as String:key,kSecAttrSynchronizable as String:false]
 }
 static func read(_ key:String)->String? {
  var q=query(key); q[kSecReturnData as String]=true
  var result:CFTypeRef?
  guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,let data=result as? Data else{return nil}
  return String(data:data,encoding:.utf8)
 }
 static func configured()->[String] {
  names.keys.filter{SecItemCopyMatching(query($0) as CFDictionary,nil)==errSecSuccess}
 }
 static func edit(_ key:String)->Bool {
  guard let name=names[key] else{return false}
  let dialog=NSAlert()
  dialog.messageText=key=="clock" ? "Cloudflare session clock":name
  dialog.informativeText=key=="clock" ? "Paste the setup code from your own free Worker. Saved in Mac Keychain.":"Saved in Mac Keychain."
  let field=NSSecureTextField(frame:NSRect(x:0,y:0,width:340,height:28))
  field.placeholderString="Paste here"
  dialog.accessoryView=field
  dialog.addButton(withTitle:"Save")
  dialog.addButton(withTitle:"Cancel")
  if configured().contains(key){dialog.addButton(withTitle:"Remove")}
  dialog.window.initialFirstResponder=field
  defer{field.stringValue=""}
  let choice=dialog.runModal()
  let q=query(key)
  if choice == .alertThirdButtonReturn {
   let warning=NSAlert();warning.messageText="Remove "+name+" from Keychain?"
   warning.addButton(withTitle:"Cancel");warning.addButton(withTitle:"Remove")
   return warning.runModal() != .alertSecondButtonReturn || SecItemDelete(q as CFDictionary)==errSecSuccess
  }
  if choice != .alertFirstButtonReturn{return true}
  var value=field.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
  if value.hasPrefix(name+"="){value=String(value.dropFirst(name.count+1))}
  if value.count>=2,let first=value.first,first==value.last,first=="\"" || first=="'"{value=String(value.dropFirst().dropLast())}
  return save(key,value)
 }
 static func save(_ key:String,_ value:String)->Bool {
  var q=query(key)
  let pattern=key=="clock" ? "^kstudio-clock[.][a-z0-9-]{1,63}[.]workers[.]dev#[a-f0-9]{64}$" : key=="account" ? "^[a-fA-F0-9]{32}$" : "^[A-Za-z0-9._~+/=-]{10,4096}$"
  guard value.range(of:pattern,options:.regularExpression) != nil else{return false}
  let attrs=[kSecValueData as String:Data(value.utf8)]
  let status=SecItemUpdate(q as CFDictionary,attrs as CFDictionary)
  if status != errSecItemNotFound{return status==errSecSuccess}
  q[kSecValueData as String]=Data(value.utf8)
  q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
  return SecItemAdd(q as CFDictionary,nil)==errSecSuccess
 }
}
