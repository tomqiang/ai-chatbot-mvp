import ActivityKit
import Foundation
import SwiftUI

struct TrainingAttributes: ActivityAttributes {
  let id: UUID
  let sport: String
  struct ContentState: Codable, Hashable {
    var title: String
    var detail: String
    var origin: Date
    var restingUntil: Date?
    var paused: Bool
  }
}

struct TrainingClock: View {
  let state: TrainingAttributes.ContentState
  let stale: Bool
  var body: some View {
    Group {
      if stale {
        Text("待更新")
      } else if state.paused {
        Text("暂停")
      } else if let end = state.restingUntil, end > Date() {
        Text(
          timerInterval: state.origin...max(state.origin, end), countsDown: true, showsHours: false)
      } else {
        Text(timerInterval: state.origin...Date.distantFuture, countsDown: false)
      }
    }.monospacedDigit().lineLimit(1).minimumScaleFactor(0.65)
  }
}

struct TrainingBanner: View {
  let state: TrainingAttributes.ContentState
  let stale: Bool
  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 4) {
        Text(state.title).bold().lineLimit(1)
        Text(stale ? "等待手表更新" : state.detail).font(.subheadline).foregroundStyle(.secondary)
          .lineLimit(2)
      }
      Spacer()
      VStack(alignment: .trailing) {
        Text(state.restingUntil != nil ? "休息倒计时" : "运动时间").font(.caption)
        TrainingClock(state: state, stale: stale).font(.title2.bold()).frame(width: 106)
          .multilineTextAlignment(.trailing)
      }.foregroundStyle(.mint)
    }
  }
}
