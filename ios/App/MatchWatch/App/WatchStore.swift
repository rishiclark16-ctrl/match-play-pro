import Foundation
import Observation
import WatchKit

/// Screens demo mode can open straight onto (CI simulator screenshots).
enum DemoScreen: String {
    case rounds, hole, entry, money
}

/// The watch app's state: pairing, live rounds, the open round and score saving.
@MainActor
@Observable
final class WatchStore {
    enum Phase: Equatable { case idle, loading, loaded, failed(String) }

    private(set) var isPaired: Bool
    private(set) var isPairing = false
    private(set) var rounds: [WatchRoundSummary] = []
    private(set) var roundsPhase: Phase = .idle
    private(set) var round: WatchRound?
    private(set) var roundPhase: Phase = .idle
    /// Scores saved on the watch that the server hasn't confirmed yet.
    private(set) var pendingCount = 0
    private(set) var isOffline = false
    private(set) var notice: String?

    let isDemo: Bool
    let demoScreen: DemoScreen?

    private let api: WatchAPI
    private let queue: PendingScoreQueue
    private let sync: ScoreSync
    private var phone: PhoneLink?
    private var pendingRevision = 0
    /// Polls the open round, only while the app is on screen.
    @ObservationIgnored private var poller: LivePoller?
    @ObservationIgnored private var activationRefresh: Task<Void, Never>?
    @ObservationIgnored private var lastActivationRefresh: Date?

    init(api: WatchAPI, queue: PendingScoreQueue, isPaired: Bool, demo: DemoScreen?) {
        self.api = api
        self.queue = queue
        self.sync = ScoreSync(api: api, queue: queue)
        self.isPaired = isPaired
        self.isDemo = demo != nil
        self.demoScreen = demo
        pendingCount = queue.count
        if isDemo {
            rounds = DemoData.summaries
            roundsPhase = .loaded
            round = DemoData.round
            roundPhase = .loaded
        }
        poller = LivePoller { [weak self] roundId in await self?.poll(roundId: roundId) }
    }

    static func make() -> WatchStore {
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-demo") {
            let screen = args.indices.contains(i + 1) ? DemoScreen(rawValue: args[i + 1]) : nil
            let api = WatchAPI(store: InMemorySessionStore())
            return WatchStore(api: api, queue: PendingScoreQueue(fileURL: nil), isPaired: true, demo: screen ?? .rounds)
        }
        let sessions = KeychainSessionStore()
        let store = WatchStore(
            api: WatchAPI(store: sessions),
            queue: PendingScoreQueue(fileURL: PendingScoreQueue.defaultFileURL()),
            isPaired: sessions.load() != nil,
            demo: nil
        )
        store.phone = PhoneLink(
            onPair: { [weak store] tokenHash, userId in Task { await store?.pair(tokenHash: tokenHash, userId: userId) } },
            onSignOut: { [weak store] in Task { await store?.signOut() } }
        )
        store.phone?.activate(hasSession: store.isPaired, userId: sessions.load()?.userId)
        return store
    }

    /// The open round with this watch's unsent scores laid over it.
    var scorecard: Scorecard? {
        _ = pendingRevision // re-read after every save
        guard let round else { return nil }
        return Scorecard(round: round, pending: queue.forRound(round.id))
    }

    // MARK: Lifecycle

    /// The app is on screen (launch, wrist raised, back from another app). watchOS
    /// suspended it while it was away, so nothing was polled or sent: send unsent scores,
    /// refresh the rounds and the open round now, and start polling again.
    func becameActive() async {
        poller?.setActive(true)
        guard !isDemo else { return }
        guard isPaired else {
            phone?.requestPairing()
            return
        }
        // Launch can report "active" twice (the root view's task and the scene phase).
        if let running = activationRefresh {
            await running.value
            return
        }
        if let last = lastActivationRefresh, Date().timeIntervalSince(last) < 2 { return }
        let task = Task { await self.refreshAfterActivation() }
        activationRefresh = task
        await task.value
        activationRefresh = nil
        lastActivationRefresh = Date()
    }

    /// Wrist down, Always On dimmed, or another app: stop polling (watchOS is about to
    /// suspend the app anyway).
    func leftForeground() {
        poller?.setActive(false)
    }

    private func refreshAfterActivation() async {
        await flush()
        await loadRounds()
        if let id = poller?.roundId ?? round?.id { await refreshRound(id: id) }
    }

    // MARK: Pairing

    func pair(tokenHash: String, userId: String?) async {
        isPairing = true
        defer { isPairing = false }
        // A different account on the phone: never send the last person's scores as them.
        if let current = await api.userId, let userId, current != userId {
            queue.removeAll()
            noteQueueChanged()
        }
        do {
            let session = try await api.pair(tokenHash: tokenHash, userId: userId)
            isPaired = true
            notice = nil
            phone?.reportStatus(hasSession: true, userId: session.userId)
            await flush()
            await loadRounds()
        } catch {
            // Still signed in from before (e.g. a duplicate token): keep working.
            if await api.isSignedIn { return }
            notice = "Couldn't connect. Open MATCH on your iPhone to try again."
            phone?.reportStatus(hasSession: false, userId: nil)
        }
    }

    func signOut() async {
        await api.signOut()
        queue.removeAll()
        noteQueueChanged()
        isPaired = false
        rounds = []
        round = nil
        roundsPhase = .idle
        phone?.reportStatus(hasSession: false, userId: nil)
    }

    // MARK: Reads

    func loadRounds() async {
        guard !isDemo else { return }
        if rounds.isEmpty { roundsPhase = .loading }
        do {
            rounds = try await api.rounds()
            roundsPhase = .loaded
            isOffline = false
        } catch {
            handle(error, phase: \.roundsPhase)
        }
    }

    func open(roundId: String) async {
        guard !isDemo else { return }
        if round?.id != roundId {
            round = nil
            roundPhase = .loading
        }
        await refreshRound(id: roundId)
    }

    func refreshRound(id: String) async {
        guard !isDemo else { return }
        do {
            let fresh = try await api.round(id: id)
            round = fresh
            roundPhase = .loaded
            isOffline = false
        } catch {
            handle(error, phase: \.roundPhase)
        }
    }

    /// Keeps the open round fresh (other phones score too) while its screen is up: call
    /// it from the screen's `.task`, it returns when that task is cancelled. The watch
    /// can't hold a realtime socket, so `LivePoller` polls every 15 s, but only while the
    /// app is active; `becameActive()` refreshes at once when it comes back.
    func follow(roundId: String) async {
        guard !isDemo else { return }
        poller?.follow(roundId)
        await open(roundId: roundId)
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(3600)) // wakes early when cancelled
        }
        // Another round's screen may have taken over in the meantime.
        if poller?.roundId == roundId { poller?.follow(nil) }
    }

    /// One poll of the open round: anything unsent goes first (a good response is also
    /// the only reliable "we're online" signal on watchOS), then the round.
    private func poll(roundId: String) async {
        guard !isDemo, isPaired else { return }
        if pendingCount > 0 { await flush() }
        await refreshRound(id: roundId)
    }

    // MARK: Writes

    @discardableResult
    func save(playerId: String, hole: Int, strokes: Int) async -> SaveOutcome {
        guard let round else { return .rejected(.notFound) }
        let score = PendingScore(roundId: round.id, playerId: playerId, hole: hole, strokes: strokes, savedAt: Date())
        if isDemo {
            queue.put(score)
            noteQueueChanged()
            WKInterfaceDevice.current().play(.success)
            return .saved
        }
        queue.put(score) // shows at once, even before the upload
        noteQueueChanged()
        let outcome = await sync.save(score)
        noteQueueChanged()
        switch outcome {
        case .saved:
            isOffline = false
            WKInterfaceDevice.current().play(.success)
            await refreshRound(id: round.id) // money moves with every score
        case .queued:
            isOffline = true
            WKInterfaceDevice.current().play(.success) // it's safe on the watch
        case .rejected(.signedOut):
            notice = "Open MATCH on your iPhone to reconnect. Your scores are kept."
            WKInterfaceDevice.current().play(.retry)
            isPaired = false
            phone?.reportStatus(hasSession: false, userId: nil)
        case .rejected(.forbidden):
            notice = "Only the round's scorekeepers can enter scores."
            WKInterfaceDevice.current().play(.failure)
        case .rejected:
            notice = "That score didn't save. Try again."
            WKInterfaceDevice.current().play(.failure)
        }
        return outcome
    }

    func dismissNotice() { notice = nil }

    private func flush() async {
        guard !isDemo, queue.count > 0 else { return }
        let left = await sync.flush()
        noteQueueChanged()
        isOffline = left > 0
    }

    private func noteQueueChanged() {
        pendingCount = queue.count
        pendingRevision += 1
    }

    private func handle(_ error: Error, phase: ReferenceWritableKeyPath<WatchStore, Phase>) {
        switch error as? WatchAPIError {
        case .signedOut?:
            isPaired = false
            phone?.reportStatus(hasSession: false, userId: nil)
            phone?.requestPairing()
        case .offline?:
            isOffline = true
            // Keep what's on screen; only say "no connection" if there's nothing to show.
            if self[keyPath: phase] != .loaded { self[keyPath: phase] = .failed("No connection") }
        case .notFound?:
            self[keyPath: phase] = .failed("This round isn't available")
        default:
            if self[keyPath: phase] != .loaded { self[keyPath: phase] = .failed("Couldn't load. Pull to try again.") }
        }
    }
}
