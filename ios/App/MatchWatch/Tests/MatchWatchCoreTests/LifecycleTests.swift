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

    func sleep(_: Duration) async throws {
        let start = now
        lock.lock(); sleepers += 1; lock.unlock()
        defer { lock.lock(); sleepers -= 1; lock.unlock() }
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
