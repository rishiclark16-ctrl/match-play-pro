// swift-tools-version:5.9
// The watch app's platform-independent code (models, API client, offline queue,
// scorecard rules), as a package so it can be built and unit-tested anywhere
// `swift test` runs, including Linux CI. The Xcode watch target compiles the same
// files in Core/ directly, alongside the SwiftUI code in App/.
import PackageDescription

let package = Package(
    name: "MatchWatchCore",
    platforms: [.macOS(.v13), .watchOS(.v10), .iOS(.v16)],
    products: [.library(name: "MatchWatchCore", targets: ["MatchWatchCore"])],
    targets: [
        .target(name: "MatchWatchCore", path: "Core"),
        .testTarget(name: "MatchWatchCoreTests", dependencies: ["MatchWatchCore"], path: "Tests/MatchWatchCoreTests"),
    ]
)
