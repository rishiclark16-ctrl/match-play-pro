import SwiftUI

@main
struct MatchWatchApp: App {
    @State private var store = WatchStore.make()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .tint(Palette.lime)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await store.becameActive() } }
        }
    }
}

/// Fairway Day colours, for a black watch face: lime highlight, forest surfaces.
enum Palette {
    static let lime = Color(red: 190 / 255, green: 242 / 255, blue: 100 / 255)      // #BEF264
    static let forest = Color(red: 20 / 255, green: 83 / 255, blue: 45 / 255)       // #14532D
    static let loss = Color(red: 249 / 255, green: 112 / 255, blue: 102 / 255)      // #F97066, loss red lifted for black
    static let muted = Color.white.opacity(0.6)

    static func money(_ amount: Double) -> Color {
        amount > 0.004 ? lime : amount < -0.004 ? loss : .white
    }

    /// Under par in lime, over par in loss red, par white.
    static func score(_ strokes: Int, par: Int) -> Color {
        strokes < par ? lime : strokes > par ? loss : .white
    }
}

struct RootView: View {
    @Environment(WatchStore.self) private var store

    var body: some View {
        Group {
            if store.isPaired {
                RoundsView()
            } else {
                ConnectView()
            }
        }
        .task { await store.becameActive() }
    }
}
