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
        // watchOS suspends the app seconds after the wrist drops, so nothing runs in the
        // background: refresh (and flush unsent scores) the moment it's back on screen,
        // poll only while it's active.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                Task { await store.becameActive() }
            } else {
                store.leftForeground()
            }
        }
        // A pairing or sign-out from the phone can wake the app in the background. The
        // task completes when this returns: an uncompleted one uses up the background
        // budget and gets the app killed, so it returns as soon as the delivery is
        // handled (at most a few seconds).
        .backgroundTask(.watchConnectivity) { [store] in
            await store.finishConnectivityDelivery()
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
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if store.isPaired {
                RoundsView()
            } else {
                ConnectView()
            }
        }
        // The first activation (onChange above doesn't see the initial phase). Not when
        // the system launched the app in the background (e.g. to deliver a pairing).
        .task { if scenePhase == .active { await store.becameActive() } }
    }
}
