import Foundation

/// A fictional round for demo mode (launch argument `-demo`): simulator screenshots in
/// CI and App Review, with no account or network. Same foursome as the phone's
/// App Store screenshots.
enum DemoData {
    static let roundId = "00000000-0000-4000-8000-000000000001"

    static var summaries: [WatchRoundSummary] {
        [WatchRoundSummary(
            version: 1, id: roundId, courseName: "Sonoma Golf Club", createdAt: nil,
            holeCount: 18, currentHole: 7, thru: 6, canScore: true,
            playerNames: ["Sam", "Jack", "Mike", "Tim"]
        )]
    }

    static var round: WatchRound {
        let pars = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 4, 3, 4, 5]
        let yards = [385, 520, 165, 410, 372, 188, 401, 545, 392, 378, 171, 425, 530, 362, 404, 152, 418, 556]
        let holes = pars.indices.map { WatchHole(number: $0 + 1, par: pars[$0], handicap: [7, 3, 17, 1, 11, 15, 5, 9, 13, 8, 18, 2, 6, 14, 4, 16, 10, 12][$0], yardage: yards[$0]) }
        let players = [
            WatchPlayer(id: "p1", name: "Sam Carter", shortName: "Sam", initials: "SC", isGhost: false, isYou: true, strokes: ["1": 1, "4": 1]),
            WatchPlayer(id: "p2", name: "Jack Torres", shortName: "Jack", initials: "JT", isGhost: false, isYou: false, strokes: ["1": 1, "2": 1, "4": 1, "7": 1]),
            WatchPlayer(id: "p3", name: "Mike Brooks", shortName: "Mike", initials: "MB", isGhost: false, isYou: false, strokes: [:]),
            WatchPlayer(id: "p4", name: "Tim Nguyen", shortName: "Tim", initials: "TN", isGhost: false, isYou: false, strokes: ["4": 1]),
        ]
        let cards: [String: [Int]] = [
            "p1": [4, 5, 3, 5, 4, 3],
            "p2": [5, 6, 3, 4, 5, 4],
            "p3": [4, 4, 3, 4, 4, 2],
            "p4": [5, 5, 4, 5, 4, 3],
        ]
        let scores = cards.flatMap { pid, strokes in strokes.enumerated().map { WatchScore(playerId: pid, hole: $0.offset + 1, strokes: $0.element) } }
        func amt(_ pid: String, _ v: Double) -> WatchAmount {
            WatchAmount(playerId: pid, amount: v, display: v == 0 ? "$0" : (v > 0 ? "+$\(Int(v))" : "\u{2212}$\(Int(-v))"))
        }
        let totals = [amt("p3", 22), amt("p1", 4), amt("p4", -8), amt("p2", -18)]
        return WatchRound(
            version: 1, id: roundId, courseName: "Sonoma Golf Club", status: "active",
            holes: holes, currentHole: 7, canScore: true, players: players,
            scores: scores.sorted { ($0.hole, $0.playerId) < ($1.hole, $1.playerId) },
            money: WatchMoney(
                hasMoney: true, throughHole: 7, final: false, totals: totals,
                games: [
                    WatchMoneyGame(key: "skins", label: "Skins", amounts: [amt("p3", 12), amt("p1", 0), amt("p4", -4), amt("p2", -8)]),
                    WatchMoneyGame(key: "nassau", label: "Nassau", amounts: [amt("p3", 10), amt("p1", 4), amt("p4", -4), amt("p2", -10)]),
                ],
                settlements: [
                    WatchSettlement(from: "p2", to: "p3", amount: 18, display: "$18"),
                    WatchSettlement(from: "p4", to: "p3", amount: 4, display: "$4"),
                    WatchSettlement(from: "p4", to: "p1", amount: 4, display: "$4"),
                ]
            )
        )
    }
}
