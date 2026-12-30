import XCTest

// The home page with made-up records, see Rehearsal.swift. Nothing here reaches a website.
final class HomeUITests: XCTestCase {
  let app = XCUIApplication()
  override func setUpWithError() throws {
    continueAfterFailure = false
    app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
  }
  func open(
    _ seed: String, account: String? = "demo", sync: Bool = true, offline: Bool = false,
    text: String? = nil
  ) {
    app.terminate()
    app.launchEnvironment["BUBU_TEST_SEED"] = seed
    app.launchEnvironment["BUBU_TEST_ACCOUNT"] = account
    app.launchEnvironment["BUBU_TEST_OFFLINE"] = offline ? "1" : nil
    app.launchArguments = ["-AppleLanguages", "(zh-Hans)", "-AppleLocale", "zh_CN"]
    app.launchArguments += ["-sync.demo", sync ? "YES" : "NO"]
    if let text { app.launchArguments += ["-UIPreferredContentSizeCategoryName", text] }
    app.launch()
    // A page that stays blank after launch fails here.
    XCTAssertTrue(status.waitForExistence(timeout: 20), "首页没有出现")
  }
  var status: XCUIElement {
    app.descendants(matching: .any).matching(identifier: "home-status").firstMatch
  }
  func item(_ part: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
  }
  func see(_ part: String, _ line: UInt = #line) {
    XCTAssertTrue(item(part).waitForExistence(timeout: 8), "没看到 " + part, line: line)
  }
  func button(_ label: String) -> XCUIElement {
    app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
  }
  func tap(_ label: String, _ line: UInt = #line) {
    let found = button(label)
    XCTAssertTrue(found.waitForExistence(timeout: 8), "找不到按钮 " + label, line: line)
    for _ in 0..<5 where !found.isHittable { app.swipeUp(velocity: .slow) }
    found.tap()
  }
  func back() { app.navigationBars.buttons.element(boundBy: 0).tap() }
  func shot(_ name: String) {
    let picture = XCTAttachment(screenshot: app.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }
  func pill(_ words: String, _ line: UInt = #line) {
    let ready = XCTNSPredicateExpectation(
      predicate: NSPredicate(format: "label CONTAINS %@", words), object: status)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 8), .completed, "右上角不是 " + words, line: line)
  }

  func testAppVersion() {
    open("saved")
    app.tabBars.buttons["设置"].tap()
    let version = app.staticTexts["app-version"]
    for _ in 0..<3 where !version.isHittable { app.swipeUp() }
    XCTAssertTrue(version.isHittable)
    XCTAssertTrue(NSPredicate(format: "SELF MATCHES %@", "版本 [0-9.]+ · 构建 [0-9]+").evaluate(with: version.label), version.label)
    shot("phone-version")
  }

  func testKeepLocalAndWaitingList() {
    open("guest,conflict,saved")
    see("已存手机，未上传")
    pill("2 场待处理")
    shot("two-waiting")
    status.tap()
    XCTAssertTrue(app.navigationBars["待处理"].waitForExistence(timeout: 5))
    see("高尔夫")
    see("滑雪")
    XCTAssertFalse(item("抱石").exists, "已收到的不该在待处理里")
    shot("waiting-list")
    back()
    tap("只留本机")
    see("只留在本机")
    pill("1 场待处理")
    XCTAssertFalse(button("核对这一场").exists)
    // The decision is still there after a restart.
    open("guest,conflict,saved")
    see("只留在本机")
    pill("1 场待处理")
    shot("kept")
  }
  func testCompareChangesNothing() {
    open("conflict")
    see("需要核对")
    tap("看差在哪")
    XCTAssertTrue(app.navigationBars["看差在哪"].waitForExistence(timeout: 5))
    see("手机上的这一场")
    see("8 趟")
    see("11 趟")
    see("网站上改过")
    see("合计了 2 场")
    shot("compare")
    back()
    see("需要核对")
    pill("1 场待处理")
  }
  func testGolfSessionLeadsToFilmsAnalysisAndDiary() {
    open("guest")
    tap("高尔夫 · ")
    XCTAssertTrue(app.navigationBars.matching(NSPredicate(format: "identifier CONTAINS '高尔夫'")).firstMatch.waitForExistence(timeout: 5))
    for name in ["逐杆录像", "挥杆分析", "球场日记"] {
      XCTAssertTrue(button(name).waitForExistence(timeout: 5), "没有入口 " + name)
    }
    shot("golf-session")
    // Each tile is its own button, not one row that opens the first of them.
    tap("逐杆录像")
    XCTAssertTrue(app.navigationBars["挥杆录像"].waitForExistence(timeout: 5))
    back()
    // The other two lead to their own page of the website, which a test never loads.
    for (name, title) in [("挥杆分析", "挥杆分析"), ("球场日记", "球场日记")] {
      tap(name)
      XCTAssertTrue(app.navigationBars[title].waitForExistence(timeout: 5), name + " 没有打开")
      see("暂时无法打开网页")
      shot("golf-" + (name == "挥杆分析" ? "analysis" : "diary"))
      back()
      XCTAssertTrue(button("逐杆录像").waitForExistence(timeout: 5))
    }
  }
  func testWebsiteReturnsToComparisonAndNestedSession() {
    open("conflict")
    tap("看差在哪")
    tap("去网站修改")
    XCTAssertTrue(app.navigationBars["滑雪"].waitForExistence(timeout: 5))
    see("暂时无法打开网页")
    back()
    XCTAssertTrue(app.navigationBars["看差在哪"].waitForExistence(timeout: 5))
    tap("修改手机上的这一场")
    tap("打开网站记录")
    XCTAssertTrue(app.navigationBars["滑雪"].waitForExistence(timeout: 5))
    see("暂时无法打开网页")
    let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.005, dy: 0.45))
    edge.press(forDuration: 0.08, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.45)))
    XCTAssertTrue(button("打开网站记录").waitForExistence(timeout: 5))
    back()
    XCTAssertTrue(app.navigationBars["看差在哪"].waitForExistence(timeout: 5))
    back()
    pill("1 场待处理")
  }
  func testGolfSessionWithLargeText() {
    for size in ["XXXL", "AccessibilityXXXL"] {
      app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
      open("guest", text: "UICTContentSizeCategory" + size)
      tap("高尔夫 · ")
      let last = button("球场日记")
      XCTAssertTrue(button("逐杆录像").waitForExistence(timeout: 5))
      shot("golf-session-" + size)
      if size == "XXXL" {
        let frames = ["逐杆录像", "挥杆分析", "球场日记"].map { button($0).frame }
        for frame in frames {
          XCTAssertGreaterThanOrEqual(frame.height, 44)
          XCTAssertEqual(frame.height, frames[0].height, accuracy: 0.5)
          XCTAssertEqual(frame.minY, frames[0].minY, accuracy: 0.5)
          XCTAssertTrue(app.frame.contains(frame))
        }
      }
      for _ in 0..<6 where !(last.exists && last.isHittable) { app.swipeUp(velocity: .slow) }
      XCTAssertTrue(last.isHittable)
      shot("golf-session-" + size + "-tiles")
      tap("球场日记")
      XCTAssertTrue(app.navigationBars["球场日记"].waitForExistence(timeout: 5))
    }
  }
  func testReviewAsksAndCancelUploadsNothing() {
    open("guest")
    tap("核对这一场")
    tap("仅同步这条记录到网站")
    let alert = app.alerts["确认这是你的运动？"]
    XCTAssertTrue(alert.waitForExistence(timeout: 5))
    shot("confirm")
    alert.buttons["取消"].tap()
    back()
    see("已存手机，未上传")
    pill("1 场待处理")
  }
  func testOfflineSyncOffAndSignedOut() {
    open("queued", offline: true)
    see("等联网后上传")
    pill("设置")
    app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
    open("queued", sync: false)
    see("已存手机，网站同步已关闭")
    tap("打开同步设置")
    XCTAssertTrue(app.navigationBars["设置"].waitForExistence(timeout: 5))
    app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
    open("guest", account: nil)
    see("已存手机，未登录网站")
    pill("登录网站")
  }
  func testFailedUploadIsKeptAndCanBeRetried() {
    open("queued")
    see("上传没成功")
    pill("1 场待处理")
    tap("重试")
    see("上传没成功")
    see("56 球")
  }
  func testReceivedAndDeletedAreSettled() {
    open("saved")
    see("网站已收到")
    pill("设置")
    app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
    open("deleted")
    see("网站明细已删除")
    pill("设置")
    XCTAssertFalse(button("打开网站").exists)
  }
  // From the default size up to the largest one below the accessibility sizes.
  func testHeaderStaysOnOneLine() {
    for size in ["L", "XL", "XXL", "XXXL"] {
      app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
      open("guest,conflict", text: "UICTContentSizeCategory" + size)
      pill("2 场待处理")
      shot("header-" + size)
      // One line leaves the button at its smallest height, a second line makes it taller.
      XCTAssertLessThan(status.frame.height, 46, size + " 的待处理按钮折行了")
      let date = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '星期'")).firstMatch
      XCTAssertTrue(date.exists)
      XCTAssertLessThan(date.frame.height, 45, size + " 的日期折行了")
      XCTAssertTrue(app.frame.contains(status.frame), size + " 的按钮超出屏幕")
    }
    // The page behind the watch button still opens and closes.
    let watch = app.buttons.matching(
      NSPredicate(format: "label IN {'手表在线', '检查手表连接'}")
    ).firstMatch
    watch.tap()
    see("待同步")
    back()
    pill("2 场待处理")
  }
  func testLargestText() {
    open("guest,conflict", text: "UICTContentSizeCategoryAccessibilityXXXL")
    pill("2 场待处理")
    XCTAssertTrue(status.isHittable)
    shot("largest-top")
    app.swipeUp(velocity: .slow)
    shot("largest-middle")
    tap("只留本机")
    see("只留在本机")
    shot("largest-kept")
  }
}
