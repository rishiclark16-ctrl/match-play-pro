import SwiftUI

/// Who's up and down, from the same money calculation as every phone screen
/// (computed on the server by watch-api).
struct MoneyView: View {
    @Environment(WatchStore.self) private var store

    var body: some View {
        if let round = store.round {
            let money = round.money
            let names = Dictionary(uniqueKeysWithValues: round.players.map { ($0.id, $0.shortName) })
            List {
                if !money.hasMoney {
                    Text("No bets in this round.")
                        .foregroundStyle(Palette.muted)
                } else {
                    Section {
                        ForEach(money.totals, id: \.playerId) { row in
                            MoneyRow(name: names[row.playerId] ?? "?", amount: row, emphasis: true)
                        }
                    } header: {
                        Text(money.final ? "Final" : "Thru \(money.throughHole)")
                            .foregroundStyle(Palette.lime)
                    }

                    ForEach(money.games) { game in
                        Section(game.label) {
                            ForEach(game.amounts, id: \.playerId) { row in
                                MoneyRow(name: names[row.playerId] ?? "?", amount: row, emphasis: false)
                            }
                        }
                    }

                    if !money.settlements.isEmpty {
                        Section(money.final ? "Settle up" : "If it ended now") {
                            ForEach(Array(money.settlements.enumerated()), id: \.offset) { _, s in
                                Text("\(names[s.from] ?? "?") pays \(names[s.to] ?? "?") \(s.display)")
                                    .font(.footnote)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Money")
        } else {
            ProgressView()
        }
    }
}

private struct MoneyRow: View {
    let name: String
    let amount: WatchAmount
    let emphasis: Bool

    var body: some View {
        HStack {
            Text(name)
                .font(emphasis ? .headline : .body)
                .lineLimit(1)
            Spacer()
            Text(amount.display)
                .font(emphasis ? .system(.title3, design: .rounded).weight(.bold) : .body)
                .monospacedDigit()
                .foregroundStyle(Palette.money(amount.amount))
        }
        .accessibilityElement(children: .combine)
    }
}
