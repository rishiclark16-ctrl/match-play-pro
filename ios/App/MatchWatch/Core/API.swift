import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

struct BackendConfig: Sendable {
    let supabaseURL: URL
    /// The publishable (anon) key: public, the same one the phone app ships.
    let anonKey: String

    static let production = BackendConfig(
        supabaseURL: URL(string: "https://puqgbsxabcyxrbwwoznn.supabase.co")!,
        anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB1cWdic3hhYmN5eHJid3dvem5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgyNDA4NzAsImV4cCI6MjA4MzgxNjg3MH0.gr7BZFetWhyMTSHITVzg3wjhWWH8K5dzIVT74zJcUPw"
    )
}

enum WatchAPIError: Error, Equatable {
    /// No session on the watch, or it can't be refreshed: pair again from the iPhone.
    case signedOut
    /// No connection (or it timed out). Scores are kept and sent later.
    case offline
    /// The server refused the write: not a scorekeeper, or the round is finished.
    case forbidden
    case notFound
    case server(Int)
    case decoding
}

/// One HTTP round trip. Swapped for a fake in tests.
protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

struct URLSessionTransport: HTTPTransport {
    let session: URLSession

    init(timeout: TimeInterval = 15) {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeout
        #if !canImport(FoundationNetworking)
        config.waitsForConnectivity = false // fail fast and queue; don't hang the save
        #endif
        session = URLSession(configuration: config)
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try await withCheckedThrowingContinuation { cont in
            session.dataTask(with: request) { data, response, error in
                if let error {
                    cont.resume(throwing: error)
                } else if let http = response as? HTTPURLResponse {
                    cont.resume(returning: (data ?? Data(), http))
                } else {
                    cont.resume(throwing: WatchAPIError.offline)
                }
            }.resume()
        }
    }
}

/// Where the watch keeps its session (Keychain on the watch, memory in tests).
protocol SessionStore: Sendable {
    func load() -> AuthSession?
    func save(_ session: AuthSession)
    func clear()
}

final class InMemorySessionStore: SessionStore, @unchecked Sendable {
    private var session: AuthSession?
    private let lock = NSLock()
    init(_ session: AuthSession? = nil) { self.session = session }
    func load() -> AuthSession? { lock.lock(); defer { lock.unlock() }; return session }
    func save(_ session: AuthSession) { lock.lock(); self.session = session; lock.unlock() }
    func clear() { lock.lock(); session = nil; lock.unlock() }
}

/// The watch's client for Supabase: its own auth, `watch-api` reads, and score writes.
actor WatchAPI {
    private let config: BackendConfig
    private let transport: HTTPTransport
    private let store: SessionStore
    private let now: @Sendable () -> Date
    private var refreshing: Task<AuthSession, Error>?

    init(config: BackendConfig = .production, transport: HTTPTransport = URLSessionTransport(), store: SessionStore, now: @escaping @Sendable () -> Date = { Date() }) {
        self.config = config
        self.transport = transport
        self.store = store
        self.now = now
    }

    var isSignedIn: Bool { store.load() != nil }
    var userId: String? { store.load()?.userId }

    // MARK: Auth

    /// Exchanges the one-time token from the phone for the watch's own session.
    @discardableResult
    func pair(tokenHash: String, userId: String?) async throws -> AuthSession {
        var lastError: Error = WatchAPIError.signedOut
        var retryable: Error?
        // "email" is GoTrue's current type for magic links; older servers want "magiclink".
        for type in ["email", "magiclink"] {
            do {
                let data = try await authRequest(path: "auth/v1/verify", body: ["type": type, "token_hash": tokenHash])
                guard let session = try? JSONDecoder().decode(GoTrueSession.self, from: data).session(now: now(), fallbackUserId: userId)
                else { throw WatchAPIError.decoding }
                store.save(session)
                return session
            } catch WatchAPIError.offline {
                throw WatchAPIError.offline
            } catch {
                lastError = error
                if PairFailure(error) == .tryLater { retryable = error }
            }
        }
        // Server trouble on either attempt: the token may still be good, so say so
        // (PairFailure.tryLater) rather than report it refused.
        throw retryable ?? lastError
    }

    func signOut() {
        refreshing?.cancel()
        refreshing = nil
        store.clear()
    }

    /// A session good for at least another minute, refreshed if needed.
    func validSession() async throws -> AuthSession {
        guard let session = store.load() else { throw WatchAPIError.signedOut }
        if !session.expires(within: 60, now: now()) { return session }
        return try await refresh(session)
    }

    private func refresh(_ session: AuthSession) async throws -> AuthSession {
        if let task = refreshing { return try await task.value }
        let task = Task<AuthSession, Error> {
            do {
                let data = try await authRequest(path: "auth/v1/token", query: [URLQueryItem(name: "grant_type", value: "refresh_token")], body: ["refresh_token": session.refreshToken])
                guard let fresh = try? JSONDecoder().decode(GoTrueSession.self, from: data).session(now: now(), fallbackUserId: session.userId)
                else { throw WatchAPIError.decoding }
                return fresh
            } catch WatchAPIError.server(let code) where (400..<500).contains(code) {
                throw WatchAPIError.signedOut
            } catch WatchAPIError.forbidden, WatchAPIError.notFound {
                throw WatchAPIError.signedOut
            }
        }
        refreshing = task
        defer { refreshing = nil }
        do {
            let fresh = try await task.value
            store.save(fresh)
            return fresh
        } catch WatchAPIError.signedOut {
            store.clear()
            throw WatchAPIError.signedOut
        }
    }

    // MARK: Reads

    func rounds() async throws -> [WatchRoundSummary] {
        let data = try await authorized { token in
            try self.request(method: "GET", path: "functions/v1/watch-api/rounds", token: token)
        }
        guard let decoded = try? JSONDecoder().decode(RoundsResponse.self, from: data) else { throw WatchAPIError.decoding }
        return decoded.rounds
    }

    func round(id: String) async throws -> WatchRound {
        let data = try await authorized { token in
            try self.request(method: "GET", path: "functions/v1/watch-api/round", query: [URLQueryItem(name: "id", value: id)], token: token)
        }
        guard let decoded = try? JSONDecoder().decode(RoundResponse.self, from: data) else { throw WatchAPIError.decoding }
        return decoded.round
    }

    // MARK: Writes

    /// Upserts one score, exactly like the phone (`scores` on player_id + hole_number).
    func save(_ score: PendingScore) async throws {
        let row: [String: Any] = [
            "round_id": score.roundId,
            "player_id": score.playerId,
            "hole_number": score.hole,
            "strokes": score.strokes,
            "updated_at": ISO8601DateFormatter().string(from: score.savedAt),
        ]
        let body = try JSONSerialization.data(withJSONObject: [row])
        _ = try await authorized { token in
            var req = try self.request(
                method: "POST", path: "rest/v1/scores",
                query: [URLQueryItem(name: "on_conflict", value: "player_id,hole_number")],
                token: token, body: body
            )
            req.setValue("resolution=merge-duplicates,return=minimal", forHTTPHeaderField: "Prefer")
            return req
        }
    }

    // MARK: Plumbing

    /// Runs a request with a valid token; on a 401, refreshes once and retries.
    private func authorized(_ make: @Sendable (String) throws -> URLRequest) async throws -> Data {
        let session = try await validSession()
        do {
            return try await perform(make(session.accessToken))
        } catch WatchAPIError.signedOut {
            let fresh = try await refresh(session)
            return try await perform(make(fresh.accessToken))
        }
    }

    private func perform(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch let error as WatchAPIError {
            throw error
        } catch {
            throw WatchAPIError.offline
        }
        switch response.statusCode {
        case 200..<300: return data
        case 401: throw WatchAPIError.signedOut
        case 403: throw WatchAPIError.forbidden
        case 404: throw WatchAPIError.notFound
        default: throw WatchAPIError.server(response.statusCode)
        }
    }

    private func authRequest(path: String, query: [URLQueryItem] = [], body: [String: String]) async throws -> Data {
        let req = try request(method: "POST", path: path, query: query, token: nil, body: JSONSerialization.data(withJSONObject: body))
        do {
            return try await perform(req)
        } catch WatchAPIError.signedOut {
            throw WatchAPIError.server(401)
        }
    }

    nonisolated private func request(method: String, path: String, query: [URLQueryItem] = [], token: String?, body: Data? = nil) throws -> URLRequest {
        var components = URLComponents(url: config.supabaseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else { throw WatchAPIError.decoding }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue(config.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(token ?? config.anonKey)", forHTTPHeaderField: "Authorization")
        if let body {
            req.httpBody = body
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return req
    }
}

// MARK: - Pairing

/// Why a pairing token didn't turn into a session.
enum PairFailure: Equatable, Sendable {
    /// It couldn't be tried (no signal, server trouble): keep it and try again later.
    case tryLater
    /// The server refused it: expired (Email OTP Expiration, 1 h by default), already
    /// used, or replaced by a newer token (each new one invalidates the user's last).
    /// Ask the phone for a fresh one.
    case tokenRejected

    init(_ error: Error) {
        switch error as? WatchAPIError {
        case .offline?: self = .tryLater
        case .server(let code)? where code >= 500 || code == 429: self = .tryLater
        default: self = .tokenRejected
        }
    }
}

/// When the watch redeems a pairing token, and when it asks the phone for a new one.
///
/// Tokens come by `transferUserInfo`, which the system may deliver late, so a token can
/// be stale by the time it arrives. A refused token means "ask for a fresh one"; a
/// duplicate delivery isn't redeemed twice; and asks are spaced out and stop after a
/// few refused tokens in a row, so a broken server can't make the two devices loop.
/// Opening the app starts over.
struct PairingGate: Sendable {
    var askInterval: TimeInterval = 20
    var maxRejectedInARow = 3
    private(set) var tried: [String] = []
    private(set) var rejectedInARow = 0
    private(set) var nextAskAt: Date?

    /// False for a token already tried: redeeming it again can only fail.
    mutating func shouldRedeem(_ tokenHash: String) -> Bool {
        guard !tried.contains(tokenHash) else { return false }
        tried.append(tokenHash)
        if tried.count > 8 { tried.removeFirst() }
        return true
    }

    /// The token couldn't be tried (no signal): it may be redeemed again later.
    mutating func noteNotTried(_ tokenHash: String) { tried.removeAll { $0 == tokenHash } }

    mutating func notePaired() { rejectedInARow = 0 }

    mutating func noteRejected() { rejectedInARow += 1 }

    /// Seconds to wait before asking the phone for a token (0 = now), or nil: don't ask
    /// until the app is opened again (several tokens in a row were refused).
    mutating func askDelay(now: Date) -> TimeInterval? {
        guard rejectedInARow < maxRejectedInARow else { return nil }
        let at = max(now, nextAskAt ?? now)
        nextAskAt = at.addingTimeInterval(askInterval)
        return at.timeIntervalSince(now)
    }

    /// The app was opened: someone is looking, so asking is worth it again.
    mutating func appOpened() { rejectedInARow = 0 }
}
