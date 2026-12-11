import Foundation

/// A score saved on the watch, waiting for (or already sent to) the server.
struct PendingScore: Codable, Equatable, Sendable {
    let roundId: String
    let playerId: String
    let hole: Int
    let strokes: Int
    let savedAt: Date
}

/// The scorecard rules the watch needs, over the server's round plus any scores
/// saved on the watch that the server hasn't returned yet.
struct Scorecard: Equatable, Sendable {
    let round: WatchRound
    private let strokesByKey: [String: Int]

    init(round: WatchRound, pending: [PendingScore] = []) {
        self.round = round
        var map: [String: Int] = [:]
        for s in round.scores { map[Self.key(s.playerId, s.hole)] = s.strokes }
        // A score saved on the watch wins until the server has it.
        for p in pending where p.roundId == round.id { map[Self.key(p.playerId, p.hole)] = p.strokes }
        strokesByKey = map
    }

    private static func key(_ playerId: String, _ hole: Int) -> String { "\(playerId)#\(hole)" }

    /// Players a scorekeeper enters scores for (ghosts are scored automatically).
    var scoringPlayers: [WatchPlayer] { round.players.filter { !$0.isGhost } }

    var holeNumbers: [Int] { round.holes.map(\.number) }

    func hole(_ number: Int) -> WatchHole? { round.holes.first { $0.number == number } }

    func strokes(playerId: String, hole: Int) -> Int? { strokesByKey[Self.key(playerId, hole)] }

    func isComplete(hole: Int) -> Bool {
        let players = scoringPlayers
        return !players.isEmpty && players.allSatisfy { strokes(playerId: $0.id, hole: hole) != nil }
    }

    /// The first hole still missing a score (the last hole when all are in). Same rule as
    /// the phone scorecard's `resumeHole`, so both open on the same hole.
    var resumeHole: Int {
        holeNumbers.first { !isComplete(hole: $0) } ?? holeNumbers.last ?? 1
    }

    /// Last hole with every score in, counting from the first hole (0 = none yet).
    var thru: Int {
        var last = 0
        for h in holeNumbers {
            guard isComplete(hole: h) else { break }
            last = h
        }
        return last
    }

    /// The score the crown starts on: what's saved, else the player's net par
    /// (par plus their handicap strokes on the hole), the most likely score.
    func startingScore(playerId: String, hole number: Int) -> Int {
        if let saved = strokes(playerId: playerId, hole: number) { return saved }
        let par = hole(number)?.par ?? 4
        let extra = round.players.first { $0.id == playerId }?.strokesReceived(onHole: number) ?? 0
        return min(max(par + max(0, extra), Self.minStrokes), Self.maxStrokes)
    }

    /// After saving `playerId` on a hole, the next player on that hole without a score.
    func nextUnscoredPlayer(onHole hole: Int, after playerId: String) -> WatchPlayer? {
        let players = scoringPlayers
        guard let index = players.firstIndex(where: { $0.id == playerId }) else {
            return players.first { strokes(playerId: $0.id, hole: hole) == nil }
        }
        let ordered = players[(index + 1)...] + players[..<index]
        return ordered.first { strokes(playerId: $0.id, hole: hole) == nil }
    }

    /// Gross strokes against par over the holes this player has scored.
    func toPar(playerId: String) -> Int? {
        var total = 0
        var any = false
        for h in round.holes {
            if let s = strokes(playerId: playerId, hole: h.number) {
                total += s - h.par
                any = true
            }
        }
        return any ? total : nil
    }

    func totalStrokes(playerId: String) -> Int {
        round.holes.reduce(0) { $0 + (strokes(playerId: playerId, hole: $1.number) ?? 0) }
    }

    static let minStrokes = 1
    static let maxStrokes = 15
}

enum GolfText {
    /// "Ace", "Eagle", "Birdie", "Par", "Bogey", "Double", "Triple", "+4".
    static func scoreName(strokes: Int, par: Int) -> String {
        if strokes == 1 { return "Ace" }
        switch strokes - par {
        case ...(-3): return "Albatross"
        case -2: return "Eagle"
        case -1: return "Birdie"
        case 0: return "Par"
        case 1: return "Bogey"
        case 2: return "Double"
        case 3: return "Triple"
        default: return "+\(strokes - par)"
        }
    }

    /// "E", "+3", "−2" (true minus, like the app).
    static func toPar(_ value: Int?) -> String {
        guard let v = value else { return "–" }
        if v == 0 { return "E" }
        return v > 0 ? "+\(v)" : "\u{2212}\(-v)"
    }

    /// "Thru 7", "Not started", "Finished".
    static func thru(_ holes: Int, of total: Int) -> String {
        if holes <= 0 { return "Not started" }
        if holes >= total { return "Finished" }
        return "Thru \(holes)"
    }

    /// "385 yds" or nil.
    static func yardage(_ yards: Int?) -> String? {
        guard let y = yards, y > 0 else { return nil }
        return "\(y) yds"
    }
}
