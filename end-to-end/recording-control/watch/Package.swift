// swift-tools-version: 6.0
import PackageDescription

// Runs the tests on a Mac. Open RecordingControl.xcodeproj for the Watch app.
let package = Package(
  name: "RecordingControl",
  platforms: [.macOS(.v14), .watchOS(.v11)],
  dependencies: [
    .package(url: "https://github.com/bota-dev/app-sdk.git", exact: "2.0.0-beta.27")
  ],
  targets: [
    .target(
      name: "RecordingControl",
      dependencies: [.product(name: "BotaWatchControl", package: "app-sdk")],
      path: "App", exclude: ["RecorderView.swift", "RecordingControlApp.swift"]),
    .testTarget(name: "RecordingControlTests", dependencies: ["RecordingControl"], path: "Tests"),
  ]
)
