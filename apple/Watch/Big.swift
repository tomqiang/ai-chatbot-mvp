import SwiftUI

// The one number to read with the wrist up for a second.
struct BigNumber: View {
  let value: String
  var unit = ""
  var unitTint = Color.white
  var body: some View {
    let number = Text(value).font(.system(size: 78, weight: .heavy, design: .rounded))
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
extension Workout {
  func whole(_ m: Double?) -> String {
    guard let m else { return "—" }
    return options.metric ? String(format: "%.0f 米", m) : String(format: "%.0f 英尺", m / 0.3048)
  }
}
