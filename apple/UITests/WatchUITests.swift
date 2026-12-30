import XCTest

final class WatchUITests: XCTestCase {
  let app = XCUIApplication()
  override func setUpWithError() throws {
    continueAfterFailure = false
    app.launchEnvironment["BUBU_TEST_RUN"] = UUID().uuidString
    app.launch()
  }
  func testAppVersion() {
    let version = app.staticTexts["app-version"]
    for _ in 0..<6 where !version.isHittable { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(version.isHittable)
    XCTAssertTrue(NSPredicate(format: "SELF MATCHES %@", "版本 [0-9.]+ · 构建 [0-9]+").evaluate(with: version.label), version.label)
    shot("watch-version")
  }
  func shot(_ name: String) {
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = name
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }
  // The page beside this one can hold a button with the same words, so any reachable match counts.
  // Slow swipes, first down the page and then back, so that a short screen can't fling past it.
  func tap(_ label: String) {
    let buttons = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label))
    _ = buttons.firstMatch.waitForExistence(timeout: 3)
    for step in 0..<18 {
      if let button = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) {
        button.tap()
        return
      }
      if step < 3 {
        Thread.sleep(forTimeInterval: 0.4)
      } else if step < 9 {
        app.swipeUp(velocity: .slow)
      } else {
        app.swipeDown(velocity: .slow)
      }
    }
    shot("missing " + label)
    XCTFail("找不到按钮 " + label)
  }
  func text(_ part: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
  }
  // A full swipe can skip the middle sports on 42 mm or the correction button below the range.
  // Hold before lifting so the list stops after each short drag.
  func reveal(_ label: String, line: UInt = #line) -> XCUIElement {
    let button = app.buttons[label]
    let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72))
    let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.50))
    for _ in 0..<6 {
      if button.exists && button.isHittable && app.frame.contains(button.frame) { return button }
      from.press(forDuration: 0.08, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    XCTAssertTrue(button.exists && button.isHittable && app.frame.contains(button.frame),
      "短拖动后仍找不到完整的 " + label, line: line)
    return button
  }
  func start(_ sport: String) {
    XCTAssertTrue(
      app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "滑雪")).firstMatch
        .waitForExistence(timeout: 10))
    reveal(sport).tap()
    tap("开始运动")
  }
  func save(_ pages: Int = 2) {
    for _ in 0..<pages { app.swipeLeft() }
    tap("结束并回顾")
    shot("effort")
    tap("存好")
    tap("保存记录")
    XCTAssertTrue(
      app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "滑雪")).firstMatch
        .waitForExistence(timeout: 6))
  }
  func testClimbing() {
    start("抱石")
    tap("开始尝试")
    shot("climb")
    tap("下来了")
    // An answer within a second of the question is treated as a double tap.
    Thread.sleep(forTimeInterval: 1.2)
    shot("climb-result")
    tap("完攀")
    XCTAssertTrue(text("1 次 · 完攀 1").waitForExistence(timeout: 4))
    shot("climb-rest")
    save()
  }
  func testMissedClimbAndWrongGuess() {
    start("抱石")
    tap("补一次")
    Thread.sleep(forTimeInterval: 1.2)
    tap("掉落")
    XCTAssertTrue(text("1 次 · 完攀 0").waitForExistence(timeout: 4))
    tap("补一次")
    Thread.sleep(forTimeInterval: 1.2)
    tap("没在爬")
    XCTAssertTrue(text("1 次 · 完攀 0").waitForExistence(timeout: 4))
    save()
  }
  func testScorecard() {
    reveal("高尔夫").tap()
    tap("切换到下场记分")
    tap("开始运动 · 下场")
    let confirm = app.buttons["确认杆数"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5))
    shot("course")
    tap("确认杆数")
    XCTAssertTrue(app.buttons["更新杆数"].waitForExistence(timeout: 4))
    save()
  }
  func checkRangeFirstScreen() {
    let end = app.buttons["结束并保存"]
    XCTAssertTrue(end.isHittable && app.frame.contains(end.frame), "结束并保存 超出屏幕")
    let correction = app.buttons["修正球数"]
    if correction.exists {
      XCTAssertGreaterThanOrEqual(correction.frame.minY, app.frame.maxY, "修正球数不应露在翻页圆点下")
    }
  }
  func testGolfRange() {
    start("高尔夫")
    XCTAssertTrue(app.buttons["结束并保存"].waitForExistence(timeout: 5))
    checkRangeFirstScreen()
    shot("range-initial")
    let correction = reveal("修正球数")
    shot("range-correction")
    correction.tap()
    let close = app.buttons["收起修正"]
    XCTAssertTrue(close.waitForExistence(timeout: 4))
    XCTAssertLessThanOrEqual(close.frame.maxY, app.frame.maxY - 8, "收起修正不能压住翻页圆点")
    shot("range-count-controls")
    tap("＋10")
    XCTAssertTrue(text("10 球").waitForExistence(timeout: 3))
    for _ in 0..<4 { app.swipeDown() }
    tap("去掉一球")
    XCTAssertTrue(text("9 球").waitForExistence(timeout: 3))
    tap("收起修正")
    shot("golf")
    tap("结束并保存")
    // Already stored. Leaving without turning the crown records no score.
    XCTAssertTrue(text("手表 ✓").waitForExistence(timeout: 8))
    XCTAssertTrue(text("9 球").exists)
    shot("range-saved")
    tap("好")
    XCTAssertTrue(home.waitForExistence(timeout: 8))
    XCTAssertTrue(text("未绑定账号").exists)
    shot("home-repeat")
    // On a small watch the row on top pushes golf below the edge.
    _ = reveal("高尔夫")
    shot("home-golf-visible")
    tap("本机记录")
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "9 球"))
      .firstMatch.waitForExistence(timeout: 5))
  }
  // Readings are made up, see Rehearsal.swift. Each picture shows the whole first screen.
  func testRangeReadings() {
    for (kind, words) in [("real", "手速约 "), ("practice", "试挥不计球"), ("other", "混合杆 · 试挥不计球")] {
      relaunch(as: "A", swing: kind)
      start("高尔夫")
      let line = text(words)
      XCTAssertTrue(line.waitForExistence(timeout: 8), "没看到 " + words)
      XCTAssertTrue(text("36 球").exists)
      shot("range-" + kind)
      XCTAssertTrue(app.frame.contains(line.frame), words + " 超出屏幕")
      checkRangeFirstScreen()
      tap("结束并保存")
      XCTAssertTrue(text("手表 ✓").waitForExistence(timeout: 8))
      let done = app.buttons["好"]
      XCTAssertTrue(app.frame.contains(done.frame), "「好」超出屏幕")
      if kind == "real" { shot("range-saved-account") }
      tap("好")
      XCTAssertTrue(home.waitForExistence(timeout: 8))
      XCTAssertTrue(text("传到手机").exists)
      if kind == "real" { shot("home-repeat-account") }
    }
  }
  func testRepeatRangeAndRateAfterSaving() {
    XCTAssertTrue(home.waitForExistence(timeout: 10))
    XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label CONTAINS '再来练习场'")).firstMatch.exists)
    start("高尔夫")
    tap("结束并保存")
    tap("好")
    tap("再来练习场")
    reveal("修正球数").tap()
    tap("＋1")
    XCTAssertTrue(text("1 球").waitForExistence(timeout: 3))
    // Stopped by the system: saving straight from the interrupted page still works.
    app.terminate()
    app.launch()
    tap("结束并保存")
    XCTAssertTrue(text("手表 ✓").waitForExistence(timeout: 8))
    XCUIDevice.shared.rotateDigitalCrown(delta: 0.4)
    let rated = app.descendants(matching: .any).matching(
      NSPredicate(format: "label == '多累' AND value != '还没打分'")).firstMatch
    XCTAssertTrue(rated.waitForExistence(timeout: 5), "转表冠没有打上分")
    shot("range-rated")
    tap("好")
    XCTAssertTrue(home.waitForExistence(timeout: 8))
    tap("本机记录")
    tap("1 球")
    let effort = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS '你打的分'")).firstMatch
    for _ in 0..<6 where !effort.exists { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(effort.exists, "记录里没有分数")
  }
  func testOfflineSkiReview() {
    start("滑雪")
    tap("记一趟")
    XCTAssertTrue(
      app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "1 趟")).firstMatch
        .waitForExistence(timeout: 5))
    shot("ski")
    app.swipeLeft()
    app.swipeLeft()
    app.swipeLeft()
    tap("暂停")
    tap("继续")
    save(3)
  }
  func testStrength() {
    start("健身")
    shot("strength-start")
    tap("完成这组")
    shot("strength")
    save()
  }
  func testRecoveryAfterTermination() {
    start("滑雪")
    tap("记一趟")
    app.terminate()
    app.launch()
    tap("继续运动")
    XCTAssertTrue(
      app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "1 趟")).firstMatch
        .waitForExistence(timeout: 4))
    save(3)
  }
  // The account names are made up. The app takes them only in a simulator test run.
  func relaunch(as account: String, next: String? = nil, after seconds: Int = 0, swing: String? = nil) {
    app.terminate()
    app.launchEnvironment["BUBU_TEST_ACCOUNT"] = account
    app.launchEnvironment["BUBU_TEST_NEXT_ACCOUNT"] = next
    app.launchEnvironment["BUBU_TEST_SWING"] = swing
    app.launchEnvironment["BUBU_TEST_SWITCH_AFTER"] = next == nil ? nil : String(seconds)
    app.launch()
  }
  var home: XCUIElement {
    app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "滑雪")).firstMatch
  }
  func testInterruptedTrainingStaysWithItsAccount() {
    relaunch(as: "A")
    start("健身")
    tap("完成这组")
    XCTAssertTrue(text("第 2 组").waitForExistence(timeout: 5))
    // Killed while recording, then opened by someone else.
    relaunch(as: "B")
    XCTAssertTrue(home.waitForExistence(timeout: 10))
    XCTAssertFalse(app.buttons["继续运动"].exists)
    shot("other-account")
    // B's own training is saved without touching A's.
    start("滑雪")
    tap("记一趟")
    save(3)
    XCTAssertFalse(app.buttons["继续运动"].exists)
    relaunch(as: "")
    XCTAssertTrue(home.waitForExistence(timeout: 10))
    relaunch(as: "A")
    tap("继续运动")
    XCTAssertTrue(text("第 2 组").waitForExistence(timeout: 5))
    save()
  }
  func testAccountChangesDuringTraining() {
    relaunch(as: "A", next: "B", after: 25)
    start("健身")
    tap("完成这组")
    XCTAssertTrue(home.waitForExistence(timeout: 45))
    XCTAssertTrue(text("账号已切换").exists)
    XCTAssertFalse(text("第 2 组").exists)
    shot("switched")
    relaunch(as: "A")
    tap("继续运动")
    XCTAssertTrue(text("第 2 组").waitForExistence(timeout: 5))
    save()
  }
  func testSensorLab() {
    tap("传感器实验室")
    tap("配置并录制")
    tap("开始实验")
    tap("标记")
    shot("lab")
    tap("停止并回顾")
    tap("保存记录")
  }
}
