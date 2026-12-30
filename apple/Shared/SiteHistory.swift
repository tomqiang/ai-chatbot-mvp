import Foundation

struct SiteRow: Identifiable, Codable, Equatable {
  var id: String, date: String, created: String, note: String, minutes: Double?
  var version: String, sessions: [UUID], sport: Sport, title: String, details: [String]
  struct SetData: Codable, Equatable {
    var reps: Int?
    var weight: Double?
  }
  var sets: [SetData]? = nil
  var weightUnit: String? = nil
  var practice: Bool? = nil
  var balls: Int? = nil
  var displayDetails: [String] {
    if let sets {
      return sets.enumerated().map { index, set in
        let weight = set.weight.map { String(format: "%g", $0) + " " + (weightUnit ?? "") } ?? "自重"
        return "第 \(index + 1) 组 · " + weight + (set.reps.map { " · \($0) 次" } ?? "")
      }
    }
    if practice == true {
      return (balls.map { ["\($0) 球"] } ?? []) + details.filter { !$0.hasSuffix(" 球") }
    }
    return details
  }
  var canEdit: Bool { sessions.isEmpty }

  func editPayload(for owner: String) throws -> Data {
    guard canEdit, !owner.isEmpty else { throw CocoaError(.fileWriteNoPermission) }
    var body: [String: Any] = [
      "id": id, "owner": owner, "note": note, "version": version,
      "minutes": minutes as Any? ?? NSNull(),
    ]
    if practice == true { body["balls"] = balls as Any? ?? NSNull() }
    if let sets {
      body["sets"] = sets.map {
        ["weight": $0.weight as Any? ?? NSNull(), "reps": $0.reps as Any? ?? NSNull()]
      }
    }
    return try JSONSerialization.data(withJSONObject: body)
  }
}
struct SitePage: Decodable {
  var owner: String, rows: [SiteRow], snapshot: String, next: Int?
}
// Only what differs from the rows this phone already has.
struct SiteChanges: Decodable {
  var owner: String, rows: [SiteRow], gone: [String], more: Bool
  static let most = 5000
  static func ask(_ rows: [SiteRow], owner: String) throws -> Data {
    struct Question: Encodable { let owner: String, have: [String] }
    return try JSONEncoder().encode(
      Question(owner: owner, have: rows.map { $0.id + ":" + $0.version.prefix(12) }))
  }
  func applied(to old: [SiteRow]) -> [SiteRow] {
    let out = Set(gone + rows.map(\.id))
    return old.filter { !out.contains($0.id) } + rows
  }
}
struct SiteHistory: Codable {
  let owner: String
  var rows: [SiteRow] = []
  var drafts: [String: SiteRow] = [:]
  var conflicts: Set<String> = []
  var refreshed: Date?
  var filename: String { owner + ".history" }

  mutating func merge(_ remote: [SiteRow], owner account: String) throws {
    guard owner == account, !owner.isEmpty, Set(remote.map(\.id)).count == remote.count else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let current = Dictionary(uniqueKeysWithValues: remote.map { ($0.id, $0) })
    for (key, draft) in drafts {
      if let row = current[key],
        row.note == draft.note && row.minutes == draft.minutes && row.sets == draft.sets
          && row.balls == draft.balls
      {
        drafts[key] = nil
        conflicts.remove(key)
      } else if current[key]?.version != draft.version {
        conflicts.insert(key)
      }
    }
    rows = remote.sorted { ($0.date, $0.created, $0.id) > ($1.date, $1.created, $1.id) }
    refreshed = Date()
  }
  var visible: [SiteRow] {
    let present = Set(rows.map(\.id))
    return drafts.values.filter { !present.contains($0.id) } + rows.map { drafts[$0.id] ?? $0 }
  }
  // The website entries this session went into. A ski day or a climbing visit can hold several.
  func rows(of session: UUID) -> [SiteRow] { rows.filter { $0.sessions.contains(session) } }
  mutating func edit(_ row: SiteRow) throws {
    guard !owner.isEmpty, row.canEdit, row.note.utf16.count <= 300,
      row.minutes.map({ (0...1440).contains($0) }) ?? true,
      (row.balls ?? 0) >= 0,
      (row.sets ?? []).allSatisfy({ ($0.reps ?? 0) >= 0 && ($0.weight ?? 0) >= 0 }),
      rows.contains(where: { $0.id == row.id && $0.version == row.version && $0.canEdit })
    else {
      throw CocoaError(.fileWriteNoPermission)
    }
    drafts[row.id] = row
    conflicts.remove(row.id)
  }
}

enum TimelineEntry: Identifiable {
  case watch(Workout)
  case site(SiteRow)
  var id: String {
    switch self {
    case .watch(let w): "watch-" + w.id.uuidString
    case .site(let row): "site-" + row.id
    }
  }
  var day: String {
    switch self {
    case .watch(let w): w.localDate
    case .site(let row): row.date
    }
  }
  static func combine(_ local: [Workout], _ site: [SiteRow]) -> [Self] {
    let ids = Set(local.map(\.id))
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let plain = ISO8601DateFormatter()
    var entries = local.map { (Self.watch($0), $0.started) }
    for row in site where ids.isDisjoint(with: row.sessions) {
      let date = format.date(from: row.created) ?? plain.date(from: row.created)
      entries.append((.site(row), date?.seconds ?? 0))
    }
    return entries.sorted { ($0.0.day, $0.1, $0.0.id) > ($1.0.day, $1.1, $1.0.id) }.map { $0.0 }
  }
}
