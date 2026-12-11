import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import MatchWatchCore

// MARK: - Fakes

/// Answers requests from a script and records what was sent.
final class FakeTransport: HTTPTransport, @unchecked Sendable {
    struct Reply { let status: Int; let body: String }
    private let lock = NSLock()
    private var handler: (URLRequest) throws -> Reply
    private(set) var requests: [URLRequest] = []

    init(_ handler: @escaping (URLRequest) throws -> Reply) { self.handler = handler }

    func setHandler(_ h: @escaping (URLRequest) throws -> Reply) { lock.lock(); handler = h; lock.unlock() }

    private func record(_ request: URLRequest) -> (URLRequest) throws -> Reply {
        lock.lock(); defer { lock.unlock() }
        requests.append(request)
        return handler
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let reply = try record(request)(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: reply.status, httpVersion: nil, headerFields: nil)!
        return (Data(reply.body.utf8), response)
    }

    var paths: [String] { lock.lock(); defer { lock.unlock() }; return requests.map { $0.url!.path } }
}

struct Offline: Error {}

func session(expiresIn: TimeInterval, now: Date = Date()) -> AuthSession {
    AuthSession(accessToken: "access-1", refreshToken: "refresh-1", expiresAt: now.addingTimeInterval(expiresIn), userId: "u1")
}

let tokenJSON = #"{"access_token":"access-2","refresh_token":"refresh-2","expires_in":3600,"expires_at":4102444800,"token_type":"bearer","user":{"id":"u1"}}"#

func bodyJSON(_ r: URLRequest) -> Any? { r.httpBody.flatMap { try? JSONSerialization.jsonObject(with: $0) } }

// MARK: - Payload decoding

final class DecodingTests: XCTestCase {
    func testDecodesTheServerPayloadAndIgnoresNewFields() throws {
        let json = #"""
        {"round":{"version":1,"id":"r1","courseName":"Sonoma Gc","status":"active","futureField":true,
          "holes":[{"number":1,"par":4,"handicap":7},{"number":2,"par":3,"yardage":165}],
          "currentHole":2,"canScore":true,
          "players":[{"id":"a","name":"Sam Carter","shortName":"Sam","initials":"SC","isGhost":false,"isYou":true,"strokes":{"1":1}}],
          "scores":[{"playerId":"a","hole":1,"strokes":5}],
          "money":{"hasMoney":true,"throughHole":2,"final":false,
            "totals":[{"playerId":"a","amount":-4.5,"display":"−$4.50"}],
            "games":[{"key":"skins","label":"Skins","amounts":[{"playerId":"a","amount":-4.5,"display":"−$4.50"}]}],
            "settlements":[]}}}
        """#
        let round = try JSONDecoder().decode(RoundResponse.self, from: Data(json.utf8)).round
        XCTAssertEqual(round.holes[1].yardage, 165)
        XCTAssertNil(round.holes[0].yardage)
        XCTAssertEqual(round.players[0].strokesReceived(onHole: 1), 1)
        XCTAssertEqual(round.players[0].strokesReceived(onHole: 2), 0)
        XCTAssertEqual(round.money.totals[0].display, "−$4.50")
    }

    func testGoTrueSessionUsesExpiresAtThenExpiresIn() {
        let now = Date(timeIntervalSince1970: 1_000)
        let a = try! JSONDecoder().decode(GoTrueSession.self, from: Data(tokenJSON.utf8)).session(now: now)
        XCTAssertEqual(a?.expiresAt, Date(timeIntervalSince1970: 4_102_444_800))
        let noAt = #"{"access_token":"x","refresh_token":"y","expires_in":60}"#
        let b = try! JSONDecoder().decode(GoTrueSession.self, from: Data(noAt.utf8)).session(now: now, fallbackUserId: "u9")
        XCTAssertEqual(b?.expiresAt, Date(timeIntervalSince1970: 1_060))
        XCTAssertEqual(b?.userId, "u9")
    }
}

// MARK: - Scorecard rules

final class ScorecardTests: XCTestCase {
    let demo = DemoData.round

    func testResumesOnTheFirstIncompleteHoleLikeThePhone() {
        XCTAssertEqual(Scorecard(round: demo).resumeHole, 7)
        XCTAssertEqual(Scorecard(round: demo).thru, 6)
    }

    func testPendingScoresOverrideTheServerAndCountTowardsProgress() {
        let pending = demo.players.map { PendingScore(roundId: demo.id, playerId: $0.id, hole: 7, strokes: 4, savedAt: Date()) }
        let card = Scorecard(round: demo, pending: pending + [PendingScore(roundId: "other", playerId: "p1", hole: 8, strokes: 9, savedAt: Date())])
        XCTAssertEqual(card.resumeHole, 8)
        XCTAssertEqual(card.thru, 7)
        XCTAssertNil(card.strokes(playerId: "p1", hole: 8), "another round's pending score is ignored")

        let corrected = Scorecard(round: demo, pending: [PendingScore(roundId: demo.id, playerId: "p1", hole: 1, strokes: 7, savedAt: Date())])
        XCTAssertEqual(corrected.strokes(playerId: "p1", hole: 1), 7)
    }

    func testStartingScoreIsSavedScoreElseNetPar() {
        let card = Scorecard(round: demo)
        XCTAssertEqual(card.startingScore(playerId: "p1", hole: 1), 4, "saved score")
        XCTAssertEqual(card.startingScore(playerId: "p2", hole: 7), 5, "par 4 + a stroke")
        XCTAssertEqual(card.startingScore(playerId: "p3", hole: 7), 4, "scratch: par")
    }

    func testNextUnscoredPlayerWrapsAround() {
        let pending = [PendingScore(roundId: demo.id, playerId: "p3", hole: 7, strokes: 4, savedAt: Date())]
        let card = Scorecard(round: demo, pending: pending)
        XCTAssertEqual(card.nextUnscoredPlayer(onHole: 7, after: "p3")?.id, "p4")
        XCTAssertEqual(card.nextUnscoredPlayer(onHole: 7, after: "p4")?.id, "p1")
        let full = Scorecard(round: demo, pending: demo.players.map { PendingScore(roundId: demo.id, playerId: $0.id, hole: 7, strokes: 4, savedAt: Date()) })
        XCTAssertNil(full.nextUnscoredPlayer(onHole: 7, after: "p1"))
    }

    func testToParAndTotals() {
        let card = Scorecard(round: demo)
        // Mike: 4,4,3,4,4,2 on 4,5,3,4,4,3 = -2
        XCTAssertEqual(card.toPar(playerId: "p3"), -2)
        XCTAssertEqual(card.totalStrokes(playerId: "p3"), 21)
        XCTAssertEqual(GolfText.toPar(card.toPar(playerId: "p3")), "\u{2212}2")
        XCTAssertEqual(GolfText.toPar(0), "E")
        XCTAssertEqual(GolfText.toPar(nil), "–")
    }

    func testGhostsAreNotScoredByHand() {
        let ghost = WatchPlayer(id: "g", name: "Ghost", shortName: "Ghost", initials: "GH", isGhost: true, isYou: false, strokes: [:])
        let r = WatchRound(version: 1, id: "r", courseName: "C", status: "active", holes: demo.holes, currentHole: 1, canScore: true,
                           players: [demo.players[0], ghost], scores: [WatchScore(playerId: "p1", hole: 1, strokes: 4)], money: .none)
        let card = Scorecard(round: r)
        XCTAssertEqual(card.scoringPlayers.map(\.id), ["p1"])
        XCTAssertTrue(card.isComplete(hole: 1))
    }

    func testScoreNames() {
        XCTAssertEqual(GolfText.scoreName(strokes: 1, par: 3), "Ace")
        XCTAssertEqual(GolfText.scoreName(strokes: 3, par: 5), "Eagle")
        XCTAssertEqual(GolfText.scoreName(strokes: 3, par: 4), "Birdie")
        XCTAssertEqual(GolfText.scoreName(strokes: 4, par: 4), "Par")
        XCTAssertEqual(GolfText.scoreName(strokes: 6, par: 4), "Double")
        XCTAssertEqual(GolfText.scoreName(strokes: 9, par: 4), "+5")
        XCTAssertEqual(GolfText.thru(0, of: 18), "Not started")
        XCTAssertEqual(GolfText.thru(9, of: 18), "Thru 9")
        XCTAssertEqual(GolfText.thru(18, of: 18), "Finished")
    }

    func testDemoMoneySumsToZero() {
        XCTAssertEqual(demo.money.totals.reduce(0) { $0 + $1.amount }, 0)
        for game in demo.money.games { XCTAssertEqual(game.amounts.reduce(0) { $0 + $1.amount }, 0, game.label) }
    }
}

// MARK: - API client

final class APITests: XCTestCase {
    func testPairExchangesTheTokenForTheWatchsOwnSession() async throws {
        let store = InMemorySessionStore()
        let transport = FakeTransport { req in
            XCTAssertEqual(req.url?.path, "/auth/v1/verify")
            let body = bodyJSON(req) as? [String: String]
            XCTAssertEqual(body?["token_hash"], "hash-1")
            return body?["type"] == "email" ? .init(status: 200, body: tokenJSON) : .init(status: 400, body: "{}")
        }
        let api = WatchAPI(transport: transport, store: store)
        let s = try await api.pair(tokenHash: "hash-1", userId: "u1")
        XCTAssertEqual(s.refreshToken, "refresh-2")
        XCTAssertEqual(store.load()?.accessToken, "access-2")
    }

    func testPairFallsBackToTheOlderMagiclinkType() async throws {
        let transport = FakeTransport { req in
            (bodyJSON(req) as? [String: String])?["type"] == "magiclink" ? .init(status: 200, body: tokenJSON) : .init(status: 403, body: "{}")
        }
        let api = WatchAPI(transport: transport, store: InMemorySessionStore())
        _ = try await api.pair(tokenHash: "h", userId: nil)
        XCTAssertEqual(transport.requests.count, 2)
    }

    func testRefreshesAnExpiringSessionBeforeCalling() async throws {
        let store = InMemorySessionStore(session(expiresIn: 30))
        let transport = FakeTransport { req in
            if req.url!.path == "/auth/v1/token" {
                XCTAssertEqual(req.url?.query, "grant_type=refresh_token")
                return .init(status: 200, body: tokenJSON)
            }
            XCTAssertEqual(req.value(forHTTPHeaderField: "Authorization"), "Bearer access-2")
            return .init(status: 200, body: #"{"rounds":[]}"#)
        }
        let api = WatchAPI(transport: transport, store: store)
        let rounds = try await api.rounds()
        XCTAssertEqual(rounds, [])
        XCTAssertEqual(transport.paths, ["/auth/v1/token", "/functions/v1/watch-api/rounds"])
        XCTAssertEqual(store.load()?.refreshToken, "refresh-2")
    }

    func testRetriesOnceAfterA401WithAFreshToken() async throws {
        var calls = 0
        let transport = FakeTransport { req in
            if req.url!.path == "/auth/v1/token" { return .init(status: 200, body: tokenJSON) }
            calls += 1
            return calls == 1 ? .init(status: 401, body: "{}") : .init(status: 200, body: #"{"rounds":[]}"#)
        }
        let api = WatchAPI(transport: transport, store: InMemorySessionStore(session(expiresIn: 3000)))
        _ = try await api.rounds()
        XCTAssertEqual(transport.paths, ["/functions/v1/watch-api/rounds", "/auth/v1/token", "/functions/v1/watch-api/rounds"])
    }

    func testARevokedRefreshTokenSignsTheWatchOut() async {
        let store = InMemorySessionStore(session(expiresIn: 10))
        let api = WatchAPI(transport: FakeTransport { _ in .init(status: 400, body: #"{"error":"invalid_grant"}"#) }, store: store)
        do {
            _ = try await api.rounds()
            XCTFail("expected signedOut")
        } catch {
            XCTAssertEqual(error as? WatchAPIError, .signedOut)
        }
        XCTAssertNil(store.load())
    }

    func testNoSessionIsSignedOutWithoutANetworkCall() async {
        let transport = FakeTransport { _ in .init(status: 200, body: "{}") }
        let api = WatchAPI(transport: transport, store: InMemorySessionStore())
        do { _ = try await api.rounds(); XCTFail() } catch { XCTAssertEqual(error as? WatchAPIError, .signedOut) }
        XCTAssertTrue(transport.requests.isEmpty)
    }

    func testSaveUpsertsLikeThePhone() async throws {
        let transport = FakeTransport { _ in .init(status: 201, body: "") }
        let api = WatchAPI(transport: transport, store: InMemorySessionStore(session(expiresIn: 3000)))
        try await api.save(PendingScore(roundId: "r1", playerId: "p1", hole: 7, strokes: 5, savedAt: Date(timeIntervalSince1970: 0)))
        let req = transport.requests[0]
        XCTAssertEqual(req.httpMethod, "POST")
        XCTAssertEqual(req.url?.path, "/rest/v1/scores")
        XCTAssertEqual(req.url?.query, "on_conflict=player_id,hole_number")
        XCTAssertEqual(req.value(forHTTPHeaderField: "Prefer"), "resolution=merge-duplicates,return=minimal")
        XCTAssertNotNil(req.value(forHTTPHeaderField: "apikey"))
        let row = (bodyJSON(req) as? [[String: Any]])?.first
        XCTAssertEqual(row?["round_id"] as? String, "r1")
        XCTAssertEqual(row?["player_id"] as? String, "p1")
        XCTAssertEqual(row?["hole_number"] as? Int, 7)
        XCTAssertEqual(row?["strokes"] as? Int, 5)
        XCTAssertEqual(row?["updated_at"] as? String, "1970-01-01T00:00:00Z")
    }

    func testRoundRequestCarriesTheId() async throws {
        let json = try String(data: JSONEncoder().encode(RoundResponse(round: DemoData.round)), encoding: .utf8)!
        let transport = FakeTransport { req in
            XCTAssertEqual(req.url?.query, "id=\(DemoData.roundId)")
            return .init(status: 200, body: json)
        }
        let api = WatchAPI(transport: transport, store: InMemorySessionStore(session(expiresIn: 3000)))
        let round = try await api.round(id: DemoData.roundId)
        XCTAssertEqual(round, DemoData.round)
    }

    func testNetworkFailureIsOffline() async {
        let api = WatchAPI(transport: FakeTransport { _ in throw Offline() }, store: InMemorySessionStore(session(expiresIn: 3000)))
        do { _ = try await api.rounds(); XCTFail() } catch { XCTAssertEqual(error as? WatchAPIError, .offline) }
    }
}

// MARK: - Offline queue and sync

final class SyncTests: XCTestCase {
    func score(_ hole: Int, _ strokes: Int, player: String = "p1", at t: TimeInterval = 0) -> PendingScore {
        PendingScore(roundId: "r1", playerId: player, hole: hole, strokes: strokes, savedAt: Date(timeIntervalSince1970: t))
    }

    func testQueueKeepsOneScorePerPlayerAndHoleAndSurvivesARestart() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("q-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: url) }
        let q = PendingScoreQueue(fileURL: url)
        q.put(score(1, 5))
        q.put(score(1, 4, at: 1))
        q.put(score(2, 3))
        XCTAssertEqual(q.count, 2)
        let reopened = PendingScoreQueue(fileURL: url)
        XCTAssertEqual(reopened.all.first { $0.hole == 1 }?.strokes, 4)
        reopened.remove(score(1, 5)) // stale copy: must not remove the newer save
        XCTAssertEqual(reopened.count, 2)
    }

    func testOfflineSaveIsQueuedThenFlushedWhenBack() async {
        let transport = FakeTransport { _ in throw Offline() }
        let queue = PendingScoreQueue(fileURL: nil)
        let sync = ScoreSync(api: WatchAPI(transport: transport, store: InMemorySessionStore(session(expiresIn: 3000))), queue: queue)
        let a = await sync.save(score(1, 4))
        let b = await sync.save(score(2, 5, at: 1))
        XCTAssertEqual(a, .queued)
        XCTAssertEqual(b, .queued)
        XCTAssertEqual(queue.count, 2)
        let stillOffline = await sync.flush()
        XCTAssertEqual(stillOffline, 2)

        transport.setHandler { _ in .init(status: 201, body: "") }
        let left = await sync.flush()
        XCTAssertEqual(left, 0)
    }

    func testARefusedScoreIsDroppedButSignedOutIsKept() async {
        let queue = PendingScoreQueue(fileURL: nil)
        let store = InMemorySessionStore(session(expiresIn: 3000))
        let transport = FakeTransport { _ in .init(status: 403, body: "{}") }
        let sync = ScoreSync(api: WatchAPI(transport: transport, store: store), queue: queue)
        let refused = await sync.save(score(1, 4))
        XCTAssertEqual(refused, .rejected(.forbidden))
        XCTAssertEqual(queue.count, 0)

        store.clear()
        let signedOut = await sync.save(score(2, 4))
        XCTAssertEqual(signedOut, .rejected(.signedOut))
        XCTAssertEqual(queue.count, 1)
    }

    func testServerErrorsAreRetriedLater() async {
        let queue = PendingScoreQueue(fileURL: nil)
        let sync = ScoreSync(api: WatchAPI(transport: FakeTransport { _ in .init(status: 503, body: "") }, store: InMemorySessionStore(session(expiresIn: 3000))), queue: queue)
        let outcome = await sync.save(score(1, 4))
        XCTAssertEqual(outcome, .queued)
        XCTAssertEqual(queue.count, 1)
    }
}
