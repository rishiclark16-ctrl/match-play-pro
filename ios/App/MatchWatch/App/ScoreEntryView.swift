import SwiftUI

/// Enter one player's score: turn the Digital Crown (or tap − / +), then Save.
/// After a save it moves to the next player still missing a score on the hole,
/// and closes when the hole is complete.
struct ScoreEntryView: View {
    let hole: Int
    @Environment(WatchStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var playerId: String
    @State private var crown: Double = 4
    @State private var saving = false
    @State private var started = false

    init(hole: Int, firstPlayerId: String) {
        self.hole = hole
        _playerId = State(initialValue: firstPlayerId)
    }

    private var strokes: Int { Int(crown.rounded()) }

    var body: some View {
        let card = store.scorecard
        let player = card?.round.players.first { $0.id == playerId }
        let par = card?.hole(hole)?.par ?? 4

        VStack(spacing: 4) {
            Text(player?.shortName ?? "")
                .font(.headline)
                .lineLimit(1)
            Text("Hole \(hole) · Par \(par)")
                .font(.caption2)
                .foregroundStyle(Palette.muted)

            HStack {
                Button { step(-1) } label: { Image(systemName: "minus") }
                    .buttonStyle(.bordered)
                    .frame(width: 44)
                    .accessibilityLabel("One less")
                Text("\(strokes)")
                    .font(.system(size: 54, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Palette.score(strokes, par: par))
                    .frame(minWidth: 60)
                    .contentTransition(.numericText())
                    .accessibilityLabel("\(strokes) strokes, \(GolfText.scoreName(strokes: strokes, par: par))")
                Button { step(1) } label: { Image(systemName: "plus") }
                    .buttonStyle(.bordered)
                    .frame(width: 44)
                    .accessibilityLabel("One more")
            }

            Text(GolfText.scoreName(strokes: strokes, par: par))
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Palette.score(strokes, par: par))

            Button {
                Task { await save() }
            } label: {
                Text(saving ? "Saving…" : "Save").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Palette.lime)
            .foregroundStyle(.black)
            .disabled(saving || player == nil)
        }
        .focusable()
        .digitalCrownRotation(
            $crown,
            from: Double(Scorecard.minStrokes),
            through: Double(Scorecard.maxStrokes),
            by: 1,
            sensitivity: .low,
            isContinuous: false,
            isHapticFeedbackEnabled: true
        )
        .onAppear {
            guard !started, let card else { return }
            started = true
            crown = Double(card.startingScore(playerId: playerId, hole: hole))
        }
    }

    private func step(_ delta: Int) {
        let next = min(max(strokes + delta, Scorecard.minStrokes), Scorecard.maxStrokes)
        withAnimation(.snappy) { crown = Double(next) }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let outcome = await store.save(playerId: playerId, hole: hole, strokes: strokes)
        switch outcome {
        case .saved, .queued:
            if let card = store.scorecard, let next = card.nextUnscoredPlayer(onHole: hole, after: playerId) {
                playerId = next.id
                withAnimation(.snappy) { crown = Double(card.startingScore(playerId: next.id, hole: hole)) }
            } else {
                dismiss()
            }
        case .rejected:
            dismiss() // the hole screen shows why
        }
    }
}
