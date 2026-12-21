import SwiftUI

struct EntryTarget: Identifiable, Equatable {
    let playerId: String
    let hole: Int
    var id: String { "\(playerId)#\(hole)" }
}

/// One hole at a time: tap a player to score them, arrows to move between holes,
/// the $ button for the money.
struct RoundView: View {
    let roundId: String
    @Environment(WatchStore.self) private var store
    @State private var hole: Int?
    @State private var entry: EntryTarget?
    @State private var showMoney = false
    @State private var demoShown = false

    var body: some View {
        Group {
            if let card = store.scorecard, card.round.id == roundId {
                let current = hole ?? card.resumeHole
                HoleView(
                    card: card,
                    hole: current,
                    canScore: card.round.canScore,
                    onTap: { player in
                        entry = EntryTarget(playerId: player.id, hole: current)
                    },
                    onNext: { move(card, from: current, by: 1) }
                )
                .navigationTitle("Hole \(current)")
                .toolbar { toolbar(card, current) }
                .onAppear { showDemoScreen(card, current) }
            } else {
                switch store.roundPhase {
                case .failed(let message):
                    VStack(spacing: 8) {
                        Text(message).font(.footnote).multilineTextAlignment(.center)
                        Button("Try again") { Task { await store.open(roundId: roundId) } }
                    }
                default:
                    ProgressView()
                }
            }
        }
        // Opaque sheets: the default blurred backdrop let the hole screen's toolbar
        // buttons glow through as lime smudges behind the clock and the rows.
        .sheet(item: $entry) { target in
            ScoreEntryView(hole: target.hole, firstPlayerId: target.playerId)
                .presentationBackground(.black)
        }
        .sheet(isPresented: $showMoney) {
            MoneyView()
                .presentationBackground(.black)
        }
        .task(id: roundId) { await store.follow(roundId: roundId) }
    }

    // watchOS fills a toolbar button with the tint and, unless the label says otherwise,
    // draws its glyph in the tint too: with the app's lime tint that was a blank lime
    // disc. So every button here sets its own glyph colour. The $ stays the lime accent
    // (black glyph); the hole arrows get a neutral grey fill like the system back button,
    // with a lime glyph.
    @ToolbarContentBuilder
    private func toolbar(_ card: Scorecard, _ current: Int) -> some ToolbarContent {
        if card.round.money.hasMoney {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showMoney = true } label: {
                    Image(systemName: "dollarsign")
                        .fontWeight(.bold)
                        .foregroundStyle(.black)
                }
                .tint(Palette.lime)
                .accessibilityLabel("Money")
            }
        }
        ToolbarItemGroup(placement: .bottomBar) {
            Button { move(card, from: current, by: -1) } label: { ToolbarGlyph(symbol: "chevron.left") }
                .tint(Self.toolbarGrey)
                .disabled(current == card.holeNumbers.first)
                .accessibilityLabel("Previous hole")
            Spacer()
            Button { move(card, from: current, by: 1) } label: { ToolbarGlyph(symbol: "chevron.right") }
                .tint(Self.toolbarGrey)
                .disabled(current == card.holeNumbers.last)
                .accessibilityLabel("Next hole")
        }
    }

    /// Opaque, a shade lighter than a list row (#222223), so the arrows stay distinct
    /// while rows scroll underneath them.
    private static let toolbarGrey = Color(white: 0.22)

    private func move(_ card: Scorecard, from current: Int, by step: Int) {
        let numbers = card.holeNumbers
        guard let i = numbers.firstIndex(of: current) else { return }
        let next = i + step
        guard numbers.indices.contains(next) else { return }
        hole = numbers[next]
    }

    private func showDemoScreen(_ card: Scorecard, _ current: Int) {
        guard !demoShown, let screen = store.demoScreen else { return }
        demoShown = true
        switch screen {
        case .money: showMoney = true
        case .entry:
            if let p = card.scoringPlayers.dropFirst().first { entry = EntryTarget(playerId: p.id, hole: current) }
        case .hole:
            // The resume hole has no scores yet (four dashes); the screenshot reads
            // better on the last finished hole, with its birdie/par/bogey colours.
            if let i = card.holeNumbers.firstIndex(of: current), i > 0 {
                hole = card.holeNumbers[i - 1]
            }
        case .rounds: break
        }
    }
}

/// A hole arrow's glyph. Its colour is set explicitly (see `RoundView.toolbar`), which
/// also overrides the system's dimming of a disabled button, so it dims itself on the
/// first and last hole.
private struct ToolbarGlyph: View {
    let symbol: String
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Image(systemName: symbol)
            .fontWeight(.semibold)
            .foregroundStyle(isEnabled ? Palette.lime : Palette.muted.opacity(0.5))
    }
}

struct HoleView: View {
    let card: Scorecard
    let hole: Int
    let canScore: Bool
    let onTap: (WatchPlayer) -> Void
    let onNext: () -> Void
    @Environment(WatchStore.self) private var store

    var body: some View {
        let info = card.hole(hole)
        List {
            Section {
                ForEach(card.scoringPlayers) { player in
                    Button { onTap(player) } label: {
                        PlayerScoreRow(card: card, player: player, hole: hole, par: info?.par ?? 4)
                    }
                    .disabled(!canScore)
                }
            } header: {
                Text(holeLine(info))
                    .font(.footnote)
                    .foregroundStyle(Palette.lime)
                    .textCase(nil)
            } footer: {
                footer
            }

            if canScore, card.isComplete(hole: hole), hole != card.holeNumbers.last {
                Button(action: onNext) {
                    Label("Next hole", systemImage: "arrow.right")
                        .frame(maxWidth: .infinity)
                }
                .tint(Palette.lime)
            }

            // The bottom bar's hole arrows float over the list (they cover the last
            // ~55pt of the screen) and the list doesn't inset for them, so the last
            // player row sat under the arrows. This empty row lets it scroll clear.
            Color.clear
                .frame(height: 48)
                .listRowBackground(Color.clear)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var footer: some View {
        if let notice = store.notice {
            Text(notice)
                .foregroundStyle(Palette.loss)
                .onTapGesture { store.dismissNotice() }
        } else if store.isOffline && store.pendingCount > 0 {
            Text("No signal · \(store.pendingCount) saved on your watch")
        } else if card.round.isFinished {
            Text("Round finished")
        } else if !canScore {
            Text("Only the scorekeepers enter scores.")
        }
    }

    private func holeLine(_ info: WatchHole?) -> String {
        guard let info else { return "Hole \(hole)" }
        var parts = ["Par \(info.par)"]
        if let y = GolfText.yardage(info.yardage) { parts.append(y) }
        if let si = info.handicap { parts.append("SI \(si)") }
        return parts.joined(separator: " · ")
    }
}

struct PlayerScoreRow: View {
    let card: Scorecard
    let player: WatchPlayer
    let hole: Int
    let par: Int

    var body: some View {
        let strokes = card.strokes(playerId: player.id, hole: hole)
        let received = player.strokesReceived(onHole: hole)
        HStack(spacing: 6) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 3) {
                    Text(player.shortName)
                        .font(.headline)
                        .lineLimit(1)
                    if received > 0 {
                        // One dot per handicap stroke on this hole, like a paper card.
                        Text(String(repeating: "•", count: min(received, 3)))
                            .foregroundStyle(Palette.lime)
                            .accessibilityLabel("\(received) handicap \(received == 1 ? "stroke" : "strokes")")
                    }
                }
                Text(GolfText.toPar(card.toPar(playerId: player.id)))
                    .font(.caption2)
                    .foregroundStyle(Palette.muted)
            }
            Spacer(minLength: 4)
            if let strokes {
                Text("\(strokes)")
                    .font(.system(size: 28, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Palette.score(strokes, par: par))
            } else {
                Text("–")
                    .font(.system(size: 28, weight: .bold, design: .rounded))
                    .foregroundStyle(Palette.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
