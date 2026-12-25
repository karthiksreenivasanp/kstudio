import Foundation

private func appendBE(_ value: UInt32, to data: inout Data) {
    data.append(UInt8((value >> 24) & 0xff))
    data.append(UInt8((value >> 16) & 0xff))
    data.append(UInt8((value >> 8) & 0xff))
    data.append(UInt8(value & 0xff))
}

guard CommandLine.arguments.count == 3 else { fatalError("Usage: build-icon.swift iconset destination") }
let source = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let destination = URL(fileURLWithPath: CommandLine.arguments[2])
let representations: [(String, String)] = [
    ("icp4", "icon_16x16.png"),
    ("icp5", "icon_32x32.png"),
    ("icp6", "icon_32x32@2x.png"),
    ("ic07", "icon_128x128.png"),
    ("ic08", "icon_256x256.png"),
    ("ic09", "icon_512x512.png"),
    ("ic10", "icon_512x512@2x.png")
]
var payload = Data()
for (kind, filename) in representations {
    let png = try Data(contentsOf: source.appendingPathComponent(filename))
    payload.append(contentsOf: kind.utf8)
    appendBE(UInt32(png.count + 8), to: &payload)
    payload.append(png)
}
var icon = Data("icns".utf8)
appendBE(UInt32(payload.count + 8), to: &icon)
icon.append(payload)
try icon.write(to: destination, options: .atomic)
