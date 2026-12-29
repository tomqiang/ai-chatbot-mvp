// Run from the repository root with 'swift apple/Icon.swift' on macOS.
// Vector master for the phone and watch asset catalogs.
import AppKit

let rgb = CGColorSpaceCreateDeviceRGB()
let c = CGContext(
  data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 4096,
  space: rgb, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
func color(_ n: Int) -> CGColor {
  CGColor(
    red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255,
    alpha: 1)
}
func gradient(_ colors: [Int], from: CGPoint, to: CGPoint) {
  let g = CGGradient(colorsSpace: rgb, colors: colors.map(color) as CFArray, locations: nil)!
  c.drawLinearGradient(
    g, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
}
gradient([0x163450, 0x061926, 0x021018], from: CGPoint(x: 120, y: 1024), to: CGPoint(x: 900, y: 0))
c.setLineCap(.round)
c.setLineJoin(.round)
func stroke(_ points: [CGPoint], width: CGFloat, colors: [Int]) {
  c.saveGState()
  c.addLines(between: points)
  c.setLineWidth(width)
  c.replacePathWithStrokedPath()
  c.clip()
  gradient(colors, from: points.first!, to: points.last!)
  c.restoreGState()
}
stroke(
  [CGPoint(x: 176, y: 343), CGPoint(x: 422, y: 711), CGPoint(x: 574, y: 484)], width: 101,
  colors: [0x2CB9FF, 0x8BEBFF])
stroke(
  [CGPoint(x: 405, y: 323), CGPoint(x: 627, y: 642), CGPoint(x: 843, y: 323)], width: 101,
  colors: [0x00CCA2, 0x92FFB5])
c.setFillColor(color(0xFFAA43))
c.fillEllipse(in: CGRect(x: 607, y: 740, width: 126, height: 126))
let data = NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!
for target in ["Phone", "Watch"] {
  let base = URL(fileURLWithPath: "apple/" + target + "/Assets.xcassets")
  let icon = base.appendingPathComponent("AppIcon.appiconset")
  try FileManager.default.createDirectory(at: icon, withIntermediateDirectories: true)
  try data.write(to: icon.appendingPathComponent("Peak.png"))
  let info = ["author": "xcode", "version": 1] as [String: Any]
  let image = [
    "filename": "Peak.png", "idiom": "universal", "platform": target == "Watch" ? "watchos" : "ios",
    "size": "1024x1024",
  ]
  try JSONSerialization.data(
    withJSONObject: ["info": info], options: [.prettyPrinted, .sortedKeys]
  ).write(to: base.appendingPathComponent("Contents.json"))
  try JSONSerialization.data(
    withJSONObject: ["images": [image], "info": info], options: [.prettyPrinted, .sortedKeys]
  ).write(to: icon.appendingPathComponent("Contents.json"))
}
