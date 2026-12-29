import HealthKit
import SwiftUI

// Read-only, memory-only, independent of workout uploads.
private struct DailyHealth {
  var recovery: Recovery?
  var sleep: Double?
  var energy: Double?
  var minutes: Double?
  var empty: Bool { recovery?.isEmpty != false && sleep == nil && energy == nil && minutes == nil }

  static func read(_ store: HKHealthStore, at now: Date = Date()) async -> DailyHealth {
    let calendar = Calendar.current
    let day = calendar.startOfDay(for: now)
    let today = HKQuery.predicateForSamples(withStart: day, end: now, options: .strictStartDate)
    func total(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit) async -> Double? {
      let query = HKStatisticsQueryDescriptor(
        predicate: .quantitySample(type: HKQuantityType(id), predicate: today),
        options: .cumulativeSum)
      let result = try? await query.result(for: store)
      return result?.sumQuantity()?.doubleValue(for: unit)
    }
    let week = HKQuery.predicateForSamples(
      withStart: calendar.date(byAdding: .day, value: -9, to: day), end: now)
    func samples(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit) async -> [(t: Double, v: Double)] {
      let query = HKSampleQueryDescriptor(
        predicates: [.quantitySample(type: HKQuantityType(id), predicate: week)],
        sortDescriptors: [SortDescriptor(\.startDate)])
      let found = (try? await query.result(for: store)) ?? []
      return found.map { ($0.startDate.seconds, $0.quantity.doubleValue(for: unit)) }
    }
    var value = DailyHealth()
    value.energy = await total(.activeEnergyBurned, .kilocalorie())
    value.minutes = await total(.appleExerciseTime, .minute())
    value.recovery = await Recovery(
      at: now.seconds, resting: samples(.restingHeartRate, .count().unitDivided(by: .minute())),
      hrv: samples(.heartRateVariabilitySDNN, .secondUnit(with: .milli)))
    if let noon = calendar.date(bySettingHour: 12, minute: 0, second: 0, of: day),
      let yesterday = calendar.date(byAdding: .day, value: -1, to: noon)
    {
      let window = DateInterval(start: yesterday, end: min(noon, now))
      let range = HKQuery.predicateForSamples(withStart: window.start, end: window.end)
      let query = HKSampleQueryDescriptor(
        predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: range)],
        sortDescriptors: [SortDescriptor(\.startDate)])
      let records = (try? await query.result(for: store)) ?? []
      let asleep: Set<Int> = Set(
        [HKCategoryValueSleepAnalysis.asleepCore, .asleepDeep, .asleepREM, .asleepUnspecified].map(
          \.rawValue))
      value.sleep = TimeWindows.covered(
        records.filter { asleep.contains($0.value) }.map {
          DateInterval(start: $0.startDate, end: $0.endDate)
        }, inside: window)
    }
    return value
  }
}

struct HealthToday: View {
  @AppStorage("healthDashboard") var enabled = false
  @Environment(\.scenePhase) var phase
  @State private var data = DailyHealth()
  @State private var status = ""
  @State private var asking = false
  @State private var connecting = false
  @State private var generation = 0
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if enabled {
        DisclosureGroup {
          metric("静息心率 · 今天或昨天", data.recovery?.resting, "次/分", data.recovery?.usualResting)
          metric("心率变异性", data.recovery?.hrv, "毫秒", data.recovery?.usualHRV)
          metric("活动能量", data.energy, "千卡")
          LabeledContent(
            "睡眠 · 昨午至今午", value: data.sleep.map { "\(Int($0)/3600) 小时 \(Int($0)/60%60) 分" } ?? "—")
          Text("平时为近期至少三天的中位数。横线表示没有可读数据。仅在手机显示。").font(.caption).foregroundStyle(.secondary)
          Button("停止显示健康摘要") {
            generation += 1
            enabled = false
            data = DailyHealth()
            status = ""
          }
        } label: {
          Label(data.minutes.map { "今天锻炼 \(Int($0)) 分钟" } ?? "今天的健康摘要", systemImage: "heart.fill")
        }
      } else {
        Button {
          asking = true
        } label: {
          Label("连接 Apple 健康", systemImage: "heart.fill").frame(minHeight: 32)
        }.disabled(connecting)
      }
      if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(.secondary) }
    }.confirmationDialog(
      "仅在本机显示运动时间、能量、静息心率、心率变异性和睡眠。可在系统中逐项授权。", isPresented: $asking, titleVisibility: .visible
    ) {
      Button("选择允许读取的项目") { Task { await connect() } }
    }
    .task(id: "\(enabled)-\(phase == .active)") {
      guard enabled, phase == .active else { return }
      generation += 1
      let current = generation
      let value = await DailyHealth.read(HKHealthStore())
      guard !Task.isCancelled, enabled, generation == current else { return }
      data = value
      status = value.empty ? "暂无可读数据，请在「健康」中检查权限和记录。" : ""
    }
  }
  func metric(_ label: String, _ value: Double?, _ unit: String, _ baseline: Double? = nil)
    -> some View
  {
    LabeledContent(label) {
      VStack(alignment: .trailing) {
        Text(value.map { "\(Int($0.rounded())) " + unit } ?? "—")
        if let baseline { Text("平时 \(Int(baseline.rounded()))").font(.caption) }
      }
    }
  }
  @MainActor private func connect() async {
    guard HKHealthStore.isHealthDataAvailable() else {
      status = "此设备不支持 Apple 健康。"
      return
    }
    connecting = true
    defer { connecting = false }
    do {
      try await HKHealthStore().requestAuthorization(
        toShare: [],
        read: [
          HKQuantityType(.restingHeartRate), HKQuantityType(.heartRateVariabilitySDNN),
          HKQuantityType(.activeEnergyBurned), HKQuantityType(.appleExerciseTime),
          HKCategoryType(.sleepAnalysis),
        ])
      enabled = true
    } catch { status = "无法请求读取权限，请检查系统设置。" }
  }
}
