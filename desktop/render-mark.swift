import AppKit
let source = NSImage(contentsOfFile:"k_studio.png")!
let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1024,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
source.draw(in:NSRect(x:0,y:0,width:1024,height:1024))
NSGraphicsContext.current = nil
try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"mark.png"))
