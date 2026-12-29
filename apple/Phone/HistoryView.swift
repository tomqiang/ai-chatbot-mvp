import SwiftUI

struct HistoryRows: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  let sport: Sport?
  var body: some View {
    let book = account.book
    let website = book.visible.filter { sport == nil || $0.sport == sport }
    let local = link.visible.filter { sport == nil || $0.sport == sport }
    let byDay = Dictionary(grouping: TimelineEntry.combine(local, website), by: \.day)
    let dates = byDay.keys.sorted(by: >)
    if !account.historyNotice.isEmpty {
      Text(account.historyNotice).font(.footnote).foregroundStyle(.secondary)
    }
    if let refreshed = book.refreshed {
      Text("网站记录更新于 \(refreshed.formatted(date: .abbreviated, time: .shortened))")
        .font(.caption).foregroundStyle(.secondary)
    }
    if dates.isEmpty { Text(account.busy ? "正在读取运动记录…" : "暂无运动记录") }
    ForEach(dates, id: \.self) { day in
      Section(day) {
        ForEach(byDay[day] ?? []) { item in HistoryItem(item: item) }
      }
    }
  }
}

struct HistoryItem: View {
  @EnvironmentObject var account: Account
  let item: TimelineEntry
  var body: some View {
    switch item {
    case .watch(let w): Row(w: w)
    case .site(let entry):
      let book = account.book
      NavigationLink {
        SiteDetails(id: entry.id)
      } label: {
        Label {
          VStack(alignment: .leading, spacing: 4) {
            Text(entry.title).bold()
            if let first = entry.displayDetails.first {
              Text(first).lineLimit(2).font(.subheadline)
            }
            if !entry.note.isEmpty { Text(entry.note).lineLimit(2).font(.subheadline) }
            Text(
              book.conflicts.contains(entry.id)
                ? "需核对 · 保留本机修改"
                : book.drafts[entry.id] != nil
                  ? "已存手机 · 待同步"
                  : "网站记录" + (entry.minutes.map { " · " + number($0) + " 分钟" } ?? "")
            )
            .font(.caption).foregroundStyle(.secondary)
          }
        } icon: {
          Image(systemName: entry.sport.icon).foregroundStyle(entry.sport.tint)
        }
      }
    }
  }
}

struct SiteDetails: View {
  @EnvironmentObject var account: Account
  let id: String
  @State private var editing: SiteRow?
  var body: some View {
    let book = account.book
    let server = book.rows.first { $0.id == id }
    if let row = book.drafts[id] ?? server {
      List {
        Section(row.date) {
          if let mins = row.minutes { LabeledContent("时长", value: number(mins) + " 分钟") }
          if !row.note.isEmpty { Text(row.note) }
          let lines = row.displayDetails
          ForEach(lines.indices, id: \.self) { Text(lines[$0]) }
        }
        if book.conflicts.contains(id) {
          Section("网站记录已变化，本机修改仍在上方") {
            if let server {
              Text(server.note.isEmpty ? "网站无备注" : server.note)
              Text("网站时长 " + number(server.minutes, " 分钟"))
              ForEach(server.displayDetails.indices, id: \.self) { Text(server.displayDetails[$0]) }
              Button("基于网站新版重新编辑") { editing = server }.disabled(!server.canEdit)
            } else {
              Text("网站已无此记录，不会自动恢复。")
            }
            Button("放弃本机修改", role: .destructive) { account.dropDraft(id) }
          }.disabled(account.busy)
        } else if row.canEdit && account.enabled {
          Button("修改网站记录") { editing = row }.disabled(account.busy)
          if book.drafts[id] != nil { Text("已存手机，联网后同步。") }
        }
      }.navigationTitle(row.title).sheet(item: $editing) { row in SiteEditor(row: row) }
    } else {
      ContentUnavailableView("网站已无此记录", systemImage: "cloud")
    }
  }
}

private struct SiteEditor: View {
  @EnvironmentObject var account: Account
  @Environment(\.dismiss) var dismiss
  @State var row: SiteRow
  @State var problem = ""
  var body: some View {
    NavigationStack {
      Form {
        Section("分钟") {
          TextField("可留空", value: $row.minutes, format: .number).keyboardType(.decimalPad)
        }
        if row.practice == true {
          Section("练习球数") {
            TextField("可留空", value: $row.balls, format: .number).keyboardType(.numberPad)
          }
        }
        if let sets = Binding($row.sets) {
          Section("训练组 · \(row.weightUnit ?? "")") {
            ForEach(sets.wrappedValue.indices, id: \.self) { i in
              HStack {
                Text("第 \(i + 1) 组")
                TextField("自重", value: sets[i].weight, format: .number).keyboardType(.decimalPad)
                  .accessibilityLabel("第 \(i + 1) 组重量")
                TextField("次数", value: sets[i].reps, format: .number).keyboardType(.numberPad)
                  .accessibilityLabel("第 \(i + 1) 组次数")
                Text("次")
              }.multilineTextAlignment(.trailing)
            }
          }
        }
        Section("备注") { TextField("想记住什么？", text: $row.note, axis: .vertical).lineLimit(3...8) }
        if !problem.isEmpty { Text(problem).foregroundStyle(.orange) }
      }.navigationTitle("修改网站记录").toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) {
          Button("保存") {
            row.note = row.note.trimmingCharacters(in: .whitespacesAndNewlines)
            if account.saveDraft(row) { dismiss() } else { problem = "未保存，请检查版本、存储、时长及备注长度。" }
          }.disabled(account.busy || row.note.utf16.count > 300)
        }
      }
    }
  }
}
