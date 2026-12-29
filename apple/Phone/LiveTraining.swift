import ActivityKit
import SwiftUI

extension TrainingSignal {
  var state: TrainingAttributes.ContentState {
    .init(
      title: title, detail: detail, origin: Date(timeIntervalSince1970: start),
      restingUntil: rest.map(Date.init(timeIntervalSince1970:)), paused: paused)
  }
  var content: ActivityContent<TrainingAttributes.ContentState> {
    ActivityContent(state: state, staleDate: Date(timeIntervalSince1970: time + 90))
  }
}

@MainActor
final class TrainingDisplay: ObservableObject {
  static let shared = TrainingDisplay()
  @Published private(set) var signal: TrainingSignal?
  @Published var error = ""
  @Published var showing = false
  private var lastTime = 0.0
  private var lastUpdate = 0.0
  private var expiry: Task<Void, Never>?
  private typealias LockScreen = Activity<TrainingAttributes>

  func accept(_ next: TrainingSignal, owner: String) {
    guard next.owner == owner, next.time > lastTime, next.time <= Date().seconds + 10 else {
      return
    }
    lastTime = next.time
    guard next.visible(to: owner, at: Date().seconds) else {
      clear()
      return
    }
    let old = signal
    signal = next
    if old?.id != next.id { error = "" }
    expiry?.cancel()
    expiry = Task {
      try? await Task.sleep(for: .seconds(max(1, next.time + 90 - Date().seconds)))
      if !Task.isCancelled && signal == next { clear() }
    }
    showing = false
    for item in LockScreen.activities {
      if item.attributes.id != next.id {
        Task { await item.end(nil, dismissalPolicy: .immediate) }
      } else {
        showing = true
        if next.time - lastUpdate > 40 || old?.title != next.title || old?.detail != next.detail
          || next.rest != old?.rest || next.paused != old?.paused
        {
          lastUpdate = next.time
          Task { await item.update(next.content) }
        }
      }
    }
  }

  func clear() {
    expiry?.cancel()
    signal = nil
    hide()
  }
  func hide() {
    showing = false
    for item in LockScreen.activities { Task { await item.end(nil, dismissalPolicy: .immediate) } }
  }
  func show() {
    guard let signal, signal.visible(to: LinkManager.shared.catalog.owner, at: Date().seconds)
    else { return }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      error = "请在系统设置中允许实时活动。"
      return
    }
    do {
      _ = try LockScreen.request(
        attributes: TrainingAttributes(id: signal.id, sport: signal.sport.title),
        content: signal.content, pushType: nil)
      showing = true
      error = ""
    } catch { self.error = "无法开启实时活动，请在手机前台重试。" }
  }
}

struct TrainingSection: View {
  @ObservedObject var display = TrainingDisplay.shared
  var body: some View {
    if let signal = display.signal {
      Section("手表正在记录") {
        TimelineView(.periodic(from: .now, by: 1)) { context in
          let state = signal.state
          let resting = (state.restingUntil ?? .distantPast) > context.date
          TrainingBanner(
            state: .init(
              title: state.title, detail: state.detail, origin: state.origin,
              restingUntil: resting ? state.restingUntil : nil, paused: state.paused), stale: false)
        }
        Button(display.showing ? "停止锁屏显示" : "在锁屏和灵动岛显示") {
          if display.showing { display.hide() } else { display.show() }
        }
        if !display.error.isEmpty { Text(display.error).font(.footnote) }
      }
    }
  }
}
