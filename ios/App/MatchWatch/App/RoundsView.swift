import SwiftUI

/// Live rounds you're in. With exactly one, it opens straight onto it.
struct RoundsView: View {
    @Environment(WatchStore.self) private var store
    @State private var path: [String] = []
    @State private var autoOpened = false

    var body: some View {
        NavigationStack(path: $path) {
            content
                .navigationTitle("MATCH")
                .navigationDestination(for: String.self) { id in RoundView(roundId: id) }
                .containerBackground(Palette.forest.gradient, for: .navigation)
        }
        .onChange(of: store.rounds) { _, rounds in autoOpen(rounds) }
        .onAppear { autoOpen(store.rounds) }
    }

    @ViewBuilder
    private var content: some View {
        if !store.rounds.isEmpty {
            List(store.rounds) { round in
                NavigationLink(value: round.id) { RoundRow(round: round) }
            }
        } else if case .failed(let message) = store.roundsPhase {
            VStack(spacing: 8) {
                Text(message).font(.footnote).multilineTextAlignment(.center)
                Button("Try again") { Task { await store.loadRounds() } }
            }
        } else if store.roundsPhase == .loaded {
            ScrollView {
                VStack(spacing: 8) {
                    Image(systemName: "flag.fill").font(.title2).foregroundStyle(Palette.lime)
                    Text("No live rounds").font(.headline)
                    Text("Start one on your iPhone and it shows up here.")
                        .font(.footnote)
                        .foregroundStyle(Palette.muted)
                        .multilineTextAlignment(.center)
                    Button("Refresh") { Task { await store.loadRounds() } }
                }
            }
        } else {
            ProgressView()
        }
    }

    private func autoOpen(_ rounds: [WatchRoundSummary]) {
        guard !autoOpened, rounds.count == 1, path.isEmpty, store.demoScreen != .rounds else { return }
        autoOpened = true
        path = [rounds[0].id]
    }
}

private struct RoundRow: View {
    let round: WatchRoundSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(round.courseName)
                .font(.headline)
                .lineLimit(2)
            Text(round.thru >= round.holeCount ? "Finished" : "Hole \(round.currentHole) · \(GolfText.thru(round.thru, of: round.holeCount))")
                .font(.footnote)
                .foregroundStyle(Palette.lime)
            Text(round.playerNames.joined(separator: ", "))
                .font(.caption2)
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
        }
        .padding(.vertical, 2)
    }
}
