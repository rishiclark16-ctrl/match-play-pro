import Foundation
import WatchConnectivity

/// The watch's side of WatchConnectivity with the MATCH iPhone app.
///
/// Phone → watch, always as userInfo (queued, delivered in order, so a sign-out can't
/// overtake a later pairing, and even when the watch app isn't running): see
/// `PhoneCommand` in Core/Models.swift.
/// Watch → phone:
///   - application context `WatchSessionStatus` {hasSession, userId}: the phone reads it
///     to decide whether to pair;
///   - `PairingAsk` ("needsPairing"): a message when the phone is reachable (it wakes the
///     iPhone app), else queued userInfo. Kept open until the watch has a session, and
///     sent again when the session activates or the phone becomes reachable (the phone
///     handles each ask once).
///
/// WatchConnectivity calls the delegate on its own queue: payloads are decoded there into
/// Sendable values (`PhoneCommand`) and only those hop to the main actor. Connectivity
/// itself is never judged here (NWPathMonitor always says "offline" on watchOS): the
/// store goes by its URLSession results.
///
/// Matches ios/App/App/WatchBridgePlugin.swift.
final class PhoneLink: NSObject, WCSessionDelegate, @unchecked Sendable {
    typealias Handler = @MainActor (PhoneCommand) async -> Void

    private let handler: Handler
    private let lock = NSLock()
    private var status = WatchSessionStatus(hasSession: false, userId: nil)
    /// The watch's latest ask for a token, until it has a session.
    private var openAsk: PairingAsk?
    /// Commands received and not yet fully handled (a pairing includes the token exchange).
    private var working = 0

    init(handler: @escaping Handler) {
        self.handler = handler
        super.init()
    }

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    func activate(hasSession: Bool, userId: String?) {
        guard WCSession.isSupported() else { return }
        locked { status = WatchSessionStatus(hasSession: hasSession, userId: userId) }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Tells the phone whether the watch is signed in, and as whom.
    func reportStatus(hasSession: Bool, userId: String?) {
        let current = WatchSessionStatus(hasSession: hasSession, userId: userId)
        locked {
            status = current
            if hasSession { openAsk = nil }
        }
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { return } // sent on activation
        if hasSession { cancelQueuedAsks() }
        try? session.updateApplicationContext(current.payload)
    }

    /// Asks the phone for a pairing token. `failedTokenHash`: the token the server just
    /// refused, if that's why. The store decides when to ask (`PairingGate`).
    func requestPairing(failedTokenHash: String? = nil) {
        let ask = PairingAsk(askedAt: Date(), failedTokenHash: failedTokenHash)
        locked { openAsk = ask }
        send(ask)
    }

    private func send(_ ask: PairingAsk) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { return } // sent on activation
        if session.isReachable {
            session.sendMessage(ask.payload, replyHandler: { _ in }, errorHandler: { [weak self] _ in
                self?.queue(ask) // the phone app didn't answer: queue it for when it runs
            })
        } else {
            queue(ask)
        }
    }

    private func queue(_ ask: PairingAsk) {
        guard locked({ openAsk == ask }) else { return } // answered or replaced meanwhile
        cancelQueuedAsks()
        WCSession.default.transferUserInfo(ask.payload)
    }

    /// For SwiftUI's `.backgroundTask(.watchConnectivity)`: returns once WatchConnectivity
    /// has delivered everything waiting and every command it brought has been handled
    /// (a pairing includes its token exchange), or after `timeout`, whichever is first.
    /// The system completes the background task when this returns, and an uncompleted
    /// one eats the app's background budget until watchOS kills it, so never wait long:
    /// a token exchange cut short stays queued and is retried when the app is opened.
    func finishBackgroundDelivery(timeout: Duration = .seconds(8)) async {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.activationState != .activated {
            if session.delegate !== self { session.delegate = self }
            session.activate()
        }
        let clock = ContinuousClock()
        let deadline = clock.now.advanced(by: timeout)
        while clock.now < deadline {
            let idle = session.activationState == .activated && !session.hasContentPending && locked({ working == 0 })
            if idle { return }
            try? await Task.sleep(for: .milliseconds(100))
        }
    }

    private func cancelQueuedAsks() {
        for transfer in WCSession.default.outstandingUserInfoTransfers where PairingAsk.isAsk(transfer.userInfo) {
            transfer.cancel()
        }
    }

    private func receive(_ payload: [String: Any]) {
        // Decoded here, on WatchConnectivity's queue: only the Sendable command crosses.
        guard let command = PhoneCommand(payload: payload) else { return }
        locked { working += 1 }
        let handler = self.handler
        Task { @MainActor in
            await handler(command)
            self.locked { self.working -= 1 }
        }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        guard activationState == .activated else { return }
        let (current, ask) = locked { (status, openAsk) }
        try? session.updateApplicationContext(current.payload)
        // userInfo the phone queued while the app was closed arrives via didReceiveUserInfo.
        if let ask, !current.hasSession { send(ask) }
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        receive(userInfo)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        receive(message)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        receive(message)
        replyHandler(["ok": true])
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        // The phone came into range: a message wakes the iPhone app, where the queued
        // userInfo would wait for it to be opened.
        guard session.isReachable, let ask = locked({ status.hasSession ? nil : openAsk }) else { return }
        send(ask)
    }
}
