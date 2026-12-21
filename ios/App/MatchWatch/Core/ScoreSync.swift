import Foundation

/// Scores saved on the watch that the server hasn't confirmed. One per player and
/// hole (a later save replaces an earlier one), kept in a file so they survive the
/// app being closed with no signal on the back nine.
final class PendingScoreQueue: @unchecked Sendable {
    private let fileURL: URL?
    private let lock = NSLock()
    private var items: [PendingScore]

    /// `fileURL` nil = memory only (tests, demo mode).
    init(fileURL: URL?) {
        self.fileURL = fileURL
        if let url = fileURL, let data = try? Data(contentsOf: url),
           let saved = try? JSONDecoder().decode([PendingScore].self, from: data) {
            items = saved
        } else {
            items = []
        }
    }

    static func defaultFileURL() -> URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("pending-scores.json")
    }

    var all: [PendingScore] { lock.lock(); defer { lock.unlock() }; return items }

    func forRound(_ roundId: String) -> [PendingScore] { all.filter { $0.roundId == roundId } }

    var count: Int { all.count }

    func put(_ score: PendingScore) {
        lock.lock()
        items.removeAll { $0.playerId == score.playerId && $0.hole == score.hole }
        items.append(score)
        persistLocked()
        lock.unlock()
    }

    /// Removes `score` only if it is still the latest for its player and hole, so a
    /// newer save made while the older one was uploading isn't lost.
    func remove(_ score: PendingScore) {
        lock.lock()
        items.removeAll { $0 == score }
        persistLocked()
        lock.unlock()
    }

    func removeAll() {
        lock.lock()
        items = []
        persistLocked()
        lock.unlock()
    }

    private func persistLocked() {
        guard let url = fileURL else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(items) { try? data.write(to: url, options: .atomic) }
    }
}

enum SaveOutcome: Equatable, Sendable {
    /// On the server.
    case saved
    /// No signal: kept on the watch, sent when the connection comes back.
    case queued
    /// The server refused it (not a scorekeeper, round finished, signed out). Not kept.
    case rejected(WatchAPIError)
}

/// Saves scores: queue first (so nothing is lost), then upload.
actor ScoreSync {
    private let api: WatchAPI
    private let queue: PendingScoreQueue

    init(api: WatchAPI, queue: PendingScoreQueue) {
        self.api = api
        self.queue = queue
    }

    func save(_ score: PendingScore) async -> SaveOutcome {
        queue.put(score)
        return await upload(score)
    }

    /// Sends everything waiting. Returns how many are still waiting.
    @discardableResult
    func flush() async -> Int {
        for score in queue.all.sorted(by: { $0.savedAt < $1.savedAt }) {
            switch await upload(score) {
            case .queued, .rejected(.signedOut): return queue.count // still offline or signed out: try later
            case .saved, .rejected: continue
            }
        }
        return queue.count
    }

    private func upload(_ score: PendingScore) async -> SaveOutcome {
        do {
            try await api.save(score)
            queue.remove(score)
            return .saved
        } catch WatchAPIError.offline {
            return .queued
        } catch WatchAPIError.server(let code) where code >= 500 || code == 429 {
            return .queued
        } catch WatchAPIError.signedOut {
            // Keep it: it goes once the phone reconnects the watch. Pairing a different
            // account clears the queue (WatchStore), so it never posts as someone else.
            return .rejected(.signedOut)
        } catch let error as WatchAPIError {
            // A refusal won't succeed on retry; drop it so it can't block the queue.
            queue.remove(score)
            return .rejected(error)
        } catch {
            return .queued
        }
    }
}

// MARK: - Live refresh

/// Keeps the open round fresh while the watch app is on screen.
///
/// watchOS suspends the app a few seconds after the wrist drops, so a timer can't be
/// trusted to keep running: the store refreshes at once whenever the app becomes active,
/// and this polls every `interval` only while the app is active and a round screen is
/// open. It stops when the app leaves the foreground (wrist down, Always On dimmed,
/// another app) and starts again, a full interval after the store's own refresh, when
/// it comes back. (A workout session would keep the app running; not used, pending a
/// product decision.)
@MainActor
final class LivePoller {
    typealias Sleep = @Sendable (Duration) async throws -> Void

    let interval: Duration
    private let sleep: Sleep
    private let tick: @MainActor (String) async -> Void
    private(set) var isActive = false
    /// The round whose screen is open, if any.
    private(set) var roundId: String?
    private var loop: Task<Void, Never>?

    init(
        interval: Duration = .seconds(15),
        sleep: @escaping Sleep = { try await Task.sleep(for: $0) },
        tick: @escaping @MainActor (String) async -> Void
    ) {
        self.interval = interval
        self.sleep = sleep
        self.tick = tick
    }

    var isPolling: Bool { loop != nil }

    /// The app became active (true) or left the foreground (false).
    func setActive(_ active: Bool) {
        guard active != isActive else { return }
        isActive = active
        restart()
    }

    /// A round screen opened (its id) or closed (nil).
    func follow(_ roundId: String?) {
        guard roundId != self.roundId else { return }
        self.roundId = roundId
        restart()
    }

    private func restart() {
        loop?.cancel()
        loop = nil
        guard isActive, let id = roundId else { return }
        let sleep = self.sleep
        let interval = self.interval
        loop = Task { [weak self] in
            while !Task.isCancelled {
                do { try await sleep(interval) } catch { return }
                guard !Task.isCancelled, let self else { return }
                await self.tick(id)
            }
        }
    }
}
