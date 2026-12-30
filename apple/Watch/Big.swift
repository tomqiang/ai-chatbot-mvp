import SwiftUI
import WatchKit

// The one number to read with the wrist up for a second.
struct BigNumber: View {
  let value: String
  var unit = ""
  var unitTint = Color.white
  // For a page with more than one line and a button below the number.
  var compact = false
  // 40 to 44 mm screens are under 230 points high. A smaller number leaves room for the buttons.
  private static let size: CGFloat =
    WKInterfaceDevice.current().screenBounds.height < 230 ? 60 : 78
  var body: some View {
    let number = Text(value).font(.system(size: compact ? 60 : Self.size, weight: .heavy, design: .rounded))
    let small = Text(unit).font(.title3.bold()).foregroundStyle(unitTint)
    // One text, so that VoiceOver and the UI tests read "5 趟".
    Text("\(number)\(small)").lineLimit(1).minimumScaleFactor(0.5).padding(.vertical, -10)
  }
}
struct Subline: View {
  let text: String
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).font(.footnote).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
  }
}
extension View {
  // The state sits in the title, left of the system clock.
  func state(_ text: String, _ tint: Color) -> some View {
    navigationTitle { Text(text).foregroundStyle(tint) }.navigationBarTitleDisplayMode(.inline)
  }
}
extension View {
  // Two taps of finger and thumb press this button. One per screen, Series 9 and later.
  @ViewBuilder func doubleTap() -> some View {
    if #available(watchOS 11, *) { handGestureShortcut(.primaryAction) } else { self }
  }
}
func short(_ seconds: Double) -> String {
  let s = Int(max(0, seconds.rounded(.up)))
  return String(format: "%d:%02d", s / 60, s % 60)
}
