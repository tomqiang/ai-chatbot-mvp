// Run from the project root with 'swift apple/Icon.swift [approved-square.png]'.
// The checked-in phone icon is the master if no input is supplied.
import AppKit

func icon(_ target: String) -> URL {
  URL(fileURLWithPath: "apple/\(target)/Assets.xcassets/AppIcon.appiconset/Peak.png")
}

let source = CommandLine.arguments.dropFirst().first.map { URL(fileURLWithPath: $0) } ?? icon("Phone")
let original = try Data(contentsOf: source)
guard let bitmap = NSBitmapImageRep(data: original), let image = bitmap.cgImage,
  image.width == image.height, image.width >= 1024, !bitmap.hasAlpha
else { fatalError("Expected an opaque square RGB image, at least 1024 pixels wide.") }

let data: Data
if image.width == 1024 {
  data = original
} else {
  let canvas = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
    bytesPerRow: 4096, space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  canvas.interpolationQuality = .high
  canvas.draw(image, in: CGRect(x: 0, y: 0, width: 1024, height: 1024))
  data = NSBitmapImageRep(cgImage: canvas.makeImage()!).representation(using: .png, properties: [:])!
}
for target in ["Phone", "Watch"] {
  try data.write(to: icon(target), options: .atomic)
}
