import SwiftUI

/// Shown until the iPhone app hands the watch a sign-in token.
struct ConnectView: View {
    @Environment(WatchStore.self) private var store

    var body: some View {
        // containerBackground(for: .navigation) only paints inside a navigation
        // container; without one this screen was plain black, not forest.
        NavigationStack {
            ScrollView {
                VStack(spacing: 10) {
                    Text("MATCH")
                        .font(.system(size: 26, weight: .heavy, design: .rounded))
                        .foregroundStyle(Palette.lime)
                    if store.isPairing {
                        ProgressView()
                        Text("Connecting…")
                            .font(.footnote)
                            .foregroundStyle(Palette.muted)
                    } else {
                        Image(systemName: "iphone.gen3")
                            .font(.title2)
                            .foregroundStyle(Palette.muted)
                        Text("Open MATCH on your iPhone to connect your watch.")
                            .font(.footnote)
                            .multilineTextAlignment(.center)
                        if let notice = store.notice {
                            Text(notice)
                                .font(.caption2)
                                .foregroundStyle(Palette.loss)
                                .multilineTextAlignment(.center)
                        }
                        if store.pendingCount > 0 {
                            Text("\(store.pendingCount) \(store.pendingCount == 1 ? "score" : "scores") saved on your watch")
                                .font(.caption2)
                                .foregroundStyle(Palette.muted)
                        }
                    }
                }
                .padding(.horizontal, 4)
            }
            .containerBackground(Palette.forest.gradient, for: .navigation)
        }
    }
}
