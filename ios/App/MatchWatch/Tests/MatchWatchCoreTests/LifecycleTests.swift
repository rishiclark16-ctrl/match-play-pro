import XCTest
@testable import MatchWatchCore

// MARK: - Fakes

/// A clock the test moves by hand: `sleep` returns once `advance()` has been called
/// after it started (or throws if its task is cancelled first).
final class ManualClock: @unchecked Sendable {
    private let lock = NSLock()
    private var ticks = 0
    private var sleepers = 0

    var now: Int { lock.lock(); defer { lock.unlock() }; return ticks }
    var sleeping: Int { lock.lock(); defer { lock.unlock() }; return sleepers }

    func advance() { lock.lock(); ticks += 1; lock.unlock() }

    private func addSleeper(_ n: Int) { lock.lock(); sleepers += n; lock.unlock() }

    func sleep(_: Duration) async throws {
        let start = now
        addSleeper(1)
        defer { addSleeper(-1) }
        while now == start {
            try await Task.sleep(nanoseconds: 1_000_000) // throws when cancelled
        }
    }
}

/// Waits (up to a second) for `condition`, letting other tasks run.
@MainActor
func eventually(_ condition: @MainActor () -> Bool, file: StaticString = #filePath, line: UInt = #line) async {
    for _ in 0..<1000 {
        if condition() { return }
        try? await Task.sleep(nanoseconds: 1_000_000)
    }
    XCTFail("condition never became true", file: file, line: line)
}

/// Lets any task that could run do so, for "nothing happened" checks.
func settle() async {
    try? await Task.sleep(nanoseconds: 30_000_000)
}

// MARK: - Polling only while on screen

@MainActor
final class LivePollerTests: XCTestCase {
    var clock: ManualClock!
    var ticks: [String] = []
    var poller: LivePoller!

    override func setUp() async throws {
        clock = ManualClock()
        ticks = []
        let clock = self.clock!
        poller = LivePoller(sleep: { try await clock.sleep($0) }) { [unowned self] id in self.ticks.append(id) }
    }

    func testDoesNotPollUntilTheAppIsActive() async {
        poller.follow("r1")
        XCTAssertFalse(poller.isPolling)
        clock.advance()
        await settle()
        XCTAssertEqual(ticks, [])
    }

    func testPollsTheOpenRoundEveryIntervalWhileActive() async {
        poller.setActive(true)
        poller.follow("r1")
        XCTAssertTrue(poller.isPolling)
        await eventually { self.clock.sleeping == 1 }
        clock.advance()
        await eventually { self.ticks == ["r1"] }
        await eventually { self.clock.sleeping == 1 }
        clock.advance()
        await eventually { self.ticks == ["r1", "r1"] }
    }

    func testStopsWhenTheWristDropsAndRestartsWhenItsRaised() async {
        poller.setActive(true)
        poller.follow("r1")
        await eventually { self.clock.sleeping == 1 }
        poller.setActive(false)
        XCTAssertFalse(poller.isPolling)
        await eventually { self.clock.sleeping == 0 } // the sleeping loop was cancelled
        clock.advance()
        await settle()
        XCTAssertEqual(ticks, [])

        poller.setActive(true)
        XCTAssertTrue(poller.isPolling)
        await eventually { self.clock.sleeping == 1 }
        // A full interval after coming back (the store refreshes at once itself).
        XCTAssertEqual(ticks, [])
        clock.advance()
        await eventually { self.ticks == ["r1"] }
    }

    func testFollowsTheRoundOnScreenAndStopsWhenItCloses() async {
        poller.setActive(true)
        poller.follow("r1")
        poller.follow("r2")
        await eventually { self.clock.sleeping == 1 }
        clock.advance()
        await eventually { self.ticks == ["r2"] }
        poller.follow(nil)
        XCTAssertFalse(poller.isPolling)
        await eventually { self.clock.sleeping == 0 }
        clock.advance()
        await settle()
        XCTAssertEqual(ticks, ["r2"])
    }

    func testBecomingActiveTwiceDoesNotStartASecondLoop() async {
        poller.setActive(true)
        poller.follow("r1")
        poller.setActive(true)
        await eventually { self.clock.sleeping == 1 }
        await settle()
        XCTAssertEqual(clock.sleeping, 1)
    }
}

// MARK: - Late or stale pairing tokens

final class PairingTests: XCTestCase {
    func testOnlyARefusedTokenMeansAskForAFreshOne() {
        XCTAssertEqual(PairFailure(WatchAPIError.offline), .tryLater)
        XCTAssertEqual(PairFailure(WatchAPIError.server(503)), .tryLater)
        XCTAssertEqual(PairFailure(WatchAPIError.server(429)), .tryLater)
        XCTAssertEqual(PairFailure(WatchAPIError.forbidden), .tokenRejected) // GoTrue: otp_expired
        XCTAssertEqual(PairFailure(WatchAPIError.server(401)), .tokenRejected)
        XCTAssertEqual(PairFailure(WatchAPIError.server(400)), .tokenRejected)
        XCTAssertEqual(PairFailure(WatchAPIError.decoding), .tokenRejected)
    }

    func testAnExpiredTokenIsRefusedNotRetried() async {
        let transport = FakeTransport { _ in .init(status: 403, body: #"{"code":403,"error_code":"otp_expired","msg":"Email link is invalid or has expired"}"#) }
        let store = InMemorySessionStore()
        do {
            _ = try await WatchAPI(transport: transport, store: store).pair(tokenHash: "old", userId: "u1")
            XCTFail("expected a refusal")
        } catch {
            XCTAssertEqual(PairFailure(error), .tokenRejected)
        }
        XCTAssertNil(store.load())
    }

    func testServerTroubleOnEitherVerifyTypeKeepsTheToken() async {
        let transport = FakeTransport { req in
            (bodyJSON(req) as? [String: String])?["type"] == "email" ? .init(status: 502, body: "") : .init(status: 403, body: "{}")
        }
        do {
            _ = try await WatchAPI(transport: transport, store: InMemorySessionStore()).pair(tokenHash: "h", userId: nil)
            XCTFail("expected an error")
        } catch {
            XCTAssertEqual(PairFailure(error), .tryLater)
        }
    }

    func testATokenIsRedeemedOnceUnlessItCouldntBeTried() {
        var gate = PairingGate()
        XCTAssertTrue(gate.shouldRedeem("a"))
        XCTAssertFalse(gate.shouldRedeem("a")) // duplicate delivery
        XCTAssertTrue(gate.shouldRedeem("b"))
        gate.noteNotTried("b") // no signal: try it again later
        XCTAssertTrue(gate.shouldRedeem("b"))
    }

    func testAsksAreSpacedOutAndStopAfterRepeatedRefusals() {
        var gate = PairingGate(askInterval: 20, maxRejectedInARow: 3)
        let t0 = Date(timeIntervalSince1970: 1000)
        XCTAssertEqual(gate.askDelay(now: t0), 0)
        XCTAssertEqual(gate.askDelay(now: t0.addingTimeInterval(5)), 15) // waits for the gap
        XCTAssertEqual(gate.askDelay(now: t0.addingTimeInterval(100)), 0)

        gate.noteRejected()
        gate.noteRejected()
        XCTAssertNotNil(gate.askDelay(now: t0.addingTimeInterval(200)))
        gate.noteRejected()
        XCTAssertNil(gate.askDelay(now: t0.addingTimeInterval(300))) // stop: something's wrong
        gate.appOpened()
        XCTAssertEqual(gate.askDelay(now: t0.addingTimeInterval(400)), 0)
        gate.noteRejected()
        gate.notePaired()
        XCTAssertEqual(gate.rejectedInARow, 0)
    }
}

// MARK: - WatchConnectivity payloads

final class WirePayloadTests: XCTestCase {
    func testDecodesPhoneCommandsIntoSendableValues() {
        XCTAssertEqual(PhoneCommand(payload: ["type": "pair", "tokenHash": "h", "userId": "u1"]), .pair(tokenHash: "h", userId: "u1"))
        XCTAssertEqual(PhoneCommand(payload: ["type": "pair", "tokenHash": "h", "userId": ""]), .pair(tokenHash: "h", userId: nil))
        XCTAssertEqual(PhoneCommand(payload: ["type": "pair", "tokenHash": "h"]), .pair(tokenHash: "h", userId: nil))
        XCTAssertEqual(PhoneCommand(payload: ["type": "signOut"]), .signOut)
        XCTAssertNil(PhoneCommand(payload: ["type": "pair"]))
        XCTAssertNil(PhoneCommand(payload: ["type": "pair", "tokenHash": ""]))
        XCTAssertNil(PhoneCommand(payload: ["type": "pair", "tokenHash": 42]))
        XCTAssertNil(PhoneCommand(payload: ["type": "somethingNew"]))
        XCTAssertNil(PhoneCommand(payload: [:]))
    }

    func testAskCarriesItsTimeAndTheRefusedToken() {
        let ask = PairingAsk(askedAt: Date(timeIntervalSince1970: 1_765_000_000.5), failedTokenHash: "old")
        XCTAssertEqual(ask.payload["type"] as? String, "needsPairing")
        XCTAssertEqual(ask.payload["askedAt"] as? Int64, 1_765_000_000_500)
        XCTAssertEqual(ask.payload["failedTokenHash"] as? String, "old")
        XCTAssertTrue(PairingAsk.isAsk(ask.payload))
        XCTAssertNil(PairingAsk(askedAt: Date()).payload["failedTokenHash"])
        XCTAssertTrue(PropertyListSerialization.propertyList(ask.payload, isValidFor: .binary))
    }

    func testStatusContextIsAPropertyListWithoutNulls() {
        let signedIn = WatchSessionStatus(hasSession: true, userId: "u1").payload
        XCTAssertEqual(signedIn["hasSession"] as? Bool, true)
        XCTAssertEqual(signedIn["userId"] as? String, "u1")
        let signedOut = WatchSessionStatus(hasSession: false, userId: "u1").payload
        XCTAssertNil(signedOut["userId"])
        XCTAssertTrue(PropertyListSerialization.propertyList(signedIn, isValidFor: .binary))
    }
}
