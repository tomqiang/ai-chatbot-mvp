import Foundation

// Where a session is, as far as this iPhone has proof. Every screen takes its words from here, so
// that the home page, the list and the details never disagree.
enum Place: CaseIterable {
  case unclaimed, kept, signedOut, off, offline, queued, uploading, failed, conflict, saved, deleted

  init(_ w: Workout, signedIn: Bool, syncing: Bool, online: Bool) {
    // What the website answered comes first. It holds with sync switched off as well.
    if w.siteDeleted == true {
      self = .deleted
    } else if w.delivery == .synced {
      self = .saved
    } else if w.owner.isEmpty && w.keptLocal == true {
      self = .kept
    } else if !signedIn {
      self = .signedOut
    } else if w.delivery == .conflict {
      self = .conflict
    } else if !syncing {
      self = .off
    } else if w.owner.isEmpty {
      self = .unclaimed
    } else if !online {
      self = .offline
    } else {
      self = w.delivery == .failed ? .failed : w.delivery == .uploading ? .uploading : .queued
    }
  }
  var title: String {
    switch self {
    case .unclaimed: "已存手机，未上传"
    case .kept: "只留在本机"
    case .signedOut: "已存手机，未登录网站"
    case .off: "已存手机，网站同步已关闭"
    case .offline: "等联网后上传"
    case .queued: "已存手机，等待上传"
    case .uploading: "正在上传到网站"
    case .failed: "上传没成功"
    case .conflict: "需要核对"
    case .saved: "网站已收到"
    case .deleted: "网站明细已删除"
    }
  }
  func note(for w: Workout) -> String {
    switch self {
    case .unclaimed: "运动时没登录，要你确认是你的才上传。"
    case .kept: "你选了不上传。想改的话，打开这一场再同步。"
    case .signedOut: "登录后可以核对和上传。"
    case .off:
      w.owner.isEmpty ? "打开同步后，这一场仍要你单独确认。" : "打开同步后会自动上传。"
    case .offline: "记录在手机上，联网后自动上传。"
    case .queued, .uploading: "记录在手机上，网站收到后这里会更新。"
    case .failed: w.missingPars ? "先补齐每洞标准杆，再上传。" : "记录在手机上，可以重试。"
    case .conflict: "网站上也改过，或记录不完整。网站那份没有被覆盖。"
    case .saved: "网站确认收到了这一场。"
    case .deleted: "你在网站删掉了明细，不会重新上传。原件还在手机和手表。"
    }
  }
  // Waits for the person. Everything else moves on by itself or is settled.
  var needsPerson: Bool { [.unclaimed, .failed, .conflict].contains(self) }
}

extension Workout {
  // The website refuses a round until every hole has its par.
  var missingPars: Bool { sport == .golf && options.round && card.contains { $0.par == nil } }
  // A guest record the person wants to keep off the website. It can still be linked later.
  mutating func keepLocal() -> Bool {
    guard owner.isEmpty, phase == .completed, linkedFromGuest != true else { return false }
    keptLocal = true
    return true
  }
}
