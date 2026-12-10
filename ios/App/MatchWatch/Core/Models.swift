import Foundation

// Mirrors of the `watch-api` payloads (src/lib/watch/watchRound.ts). The server
// may add fields; unknown keys are ignored. Keep these in step with that file.

struct WatchHole: Codable, Equatable, Sendable, Identifiable {
    let number: Int
    let par: Int
    let handicap: Int?
    let yardage: Int?

    var id: Int { number }
}

struct WatchPlayer: Codable, Equatable, Sendable, Identifiable {
    let id: String
    let name: String
    let shortName: String
    let initials: String
    let isGhost: Bool
    let isYou: Bool
    /// Handicap strokes received, keyed by hole number as a string ("7": 1).
    let strokes: [String: Int]

    func strokesReceived(onHole hole: Int) -> Int { strokes[String(hole)] ?? 0 }
}

struct WatchScore: Codable, Equatable, Sendable {
    let playerId: String
    let hole: Int
    let strokes: Int
}

struct WatchAmount: Codable, Equatable, Sendable {
    let playerId: String
    let amount: Double
    /// Formatted by the app's formatMoney: "+$28", "−$4.50", "$0".
    let display: String
}

struct WatchMoneyGame: Codable, Equatable, Sendable, Identifiable {
    let key: String
    let label: String
    let amounts: [WatchAmount]

    var id: String { key }
}

struct WatchSettlement: Codable, Equatable, Sendable {
    let from: String
    let to: String
    let amount: Double
    let display: String
}

struct WatchMoney: Codable, Equatable, Sendable {
    let hasMoney: Bool
    let throughHole: Int
    let final: Bool
    let totals: [WatchAmount]
    let games: [WatchMoneyGame]
    let settlements: [WatchSettlement]

    static let none = WatchMoney(hasMoney: false, throughHole: 0, final: false, totals: [], games: [], settlements: [])
}

struct WatchRound: Codable, Equatable, Sendable, Identifiable {
    let version: Int
    let id: String
    let courseName: String
    let status: String
    let holes: [WatchHole]
    let currentHole: Int
    let canScore: Bool
    let players: [WatchPlayer]
    let scores: [WatchScore]
    let money: WatchMoney

    var isFinished: Bool { status == "complete" }
}

struct WatchRoundSummary: Codable, Equatable, Sendable, Identifiable {
    let version: Int
    let id: String
    let courseName: String
    let createdAt: String?
    let holeCount: Int
    let currentHole: Int
    let thru: Int
    let canScore: Bool
    let playerNames: [String]
}

struct RoundsResponse: Codable, Sendable { let rounds: [WatchRoundSummary] }
struct RoundResponse: Codable, Sendable { let round: WatchRound }

/// The watch's own Supabase session (never the phone's: see watch-api `pair`).
struct AuthSession: Codable, Equatable, Sendable {
    var accessToken: String
    var refreshToken: String
    var expiresAt: Date
    var userId: String

    func expires(within seconds: TimeInterval, now: Date = Date()) -> Bool {
        expiresAt.timeIntervalSince(now) < seconds
    }
}

/// GoTrue's token response (/auth/v1/verify and /auth/v1/token).
struct GoTrueSession: Decodable {
    struct User: Decodable { let id: String }
    let access_token: String
    let refresh_token: String
    let expires_in: Double?
    let expires_at: Double?
    let user: User?

    func session(now: Date = Date(), fallbackUserId: String? = nil) -> AuthSession? {
        guard let userId = user?.id ?? fallbackUserId else { return nil }
        let expiresAt: Date
        if let at = expires_at {
            expiresAt = Date(timeIntervalSince1970: at)
        } else {
            expiresAt = now.addingTimeInterval(expires_in ?? 3600)
        }
        return AuthSession(accessToken: access_token, refreshToken: refresh_token, expiresAt: expiresAt, userId: userId)
    }
}

// MARK: - WatchConnectivity payloads (with ios/App/App/WatchBridgePlugin.swift)

/// What the phone tells the watch, as userInfo (queued, in order, delivered even when
/// the watch app isn't running):
///   ["type": "pair", "tokenHash": String, "userId": String]  sign in as this user
///   ["type": "signOut"]                                        the phone signed out
/// Decoded from the property-list dictionary on WatchConnectivity's own queue, so only
/// this Sendable value crosses to the main actor.
enum PhoneCommand: Equatable, Sendable {
    case pair(tokenHash: String, userId: String?)
    case signOut

    init?(payload: [String: Any]) {
        switch payload["type"] as? String {
        case "pair":
            guard let hash = payload["tokenHash"] as? String, !hash.isEmpty else { return nil }
            let userId = (payload["userId"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            self = .pair(tokenHash: hash, userId: userId)
        case "signOut":
            self = .signOut
        default:
            return nil
        }
    }
}

/// The watch asking the phone for a pairing token:
///   ["type": "needsPairing", "askedAt": ms since 1970, "failedTokenHash": String?]
/// Sent as a message when the phone is reachable (it wakes the iPhone app), else as
/// userInfo (queued until the iPhone app runs). The phone answers it even inside its
/// one-token-a-minute cooldown, handles each `askedAt` once whichever way it arrives,
/// and doesn't mint another token when `failedTokenHash` isn't the last one it sent
/// (that newer one is still on its way, and a new token would invalidate it).
struct PairingAsk: Equatable, Sendable {
    let askedAt: Int64
    /// The token the server just refused, when that's why the watch asks.
    let failedTokenHash: String?

    init(askedAt: Date, failedTokenHash: String? = nil) {
        self.askedAt = Int64((askedAt.timeIntervalSince1970 * 1000).rounded())
        self.failedTokenHash = failedTokenHash
    }

    var payload: [String: Any] {
        var p: [String: Any] = ["type": "needsPairing", "askedAt": askedAt]
        if let failedTokenHash { p["failedTokenHash"] = failedTokenHash }
        return p
    }

    static func isAsk(_ payload: [String: Any]) -> Bool { payload["type"] as? String == "needsPairing" }
}

/// The watch's application context, which the phone reads to decide whether to pair:
///   ["hasSession": Bool, "userId": String?]
struct WatchSessionStatus: Equatable, Sendable {
    let hasSession: Bool
    let userId: String?

    var payload: [String: Any] {
        var p: [String: Any] = ["hasSession": hasSession]
        if hasSession, let userId { p["userId"] = userId }
        return p
    }
}
