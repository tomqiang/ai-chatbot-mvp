// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "SportsCore", platforms: [.macOS(.v13), .iOS(.v17), .watchOS(.v10)],
  targets: [
    .target(name: "SportsCore", path: "Shared"),
    .testTarget(name: "SportsCoreTests", dependencies: ["SportsCore"], path: "Tests"),
  ])
