import Foundation
import WatchConnectivity

/// The watch's side of WatchConnectivity with the MATCH iPhone app.
///
/// Phone → watch, always as userInfo: queued, delivered in order (so a sign-out can't
/// overtake a later pairing) and even when the watch app isn't running:
///   ["type": "pair", "tokenHash": String, "userId": String]  sign in as this user
///   ["type": "signOut"]                                        the phone signed out
/// Watch → phone:
///   application context ["hasSession": Bool, "userId": String] (the phone reads it to
///   decide whether to pair), and the message ["type": "needsPairing"] when the phone is
///   reachable, so an open phone app pairs straight away.
///
/// Matches ios/App/App/WatchBridgePlugin.swift.
final class PhoneLink: NSObject, WCSessionDelegate {
    private let onPair: (String, String?) -> Void
    private let onSignOut: () -> Void
    private var status: [String: Any] = ["hasSession": false]

    init(onPair: @escaping (String, String?) -> Void, onSignOut: @escaping () -> Void) {
        self.onPair = onPair
        self.onSignOut = onSignOut
        super.init()
    }

    func activate(hasSession: Bool, userId: String?) {
        guard WCSession.isSupported() else { return }
        status = Self.status(hasSession: hasSession, userId: userId)
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func reportStatus(hasSession: Bool, userId: String?) {
        status = Self.status(hasSession: hasSession, userId: userId)
        let session = WCSession.default
        guard session.activationState == .activated else { return }
        try? session.updateApplicationContext(status)
        if !hasSession { requestPairing() }
    }

    func requestPairing() {
        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable else { return }
        session.sendMessage(["type": "needsPairing"], replyHandler: nil, errorHandler: nil)
    }

    private static func status(hasSession: Bool, userId: String?) -> [String: Any] {
        var s: [String: Any] = ["hasSession": hasSession]
        if let userId { s["userId"] = userId }
        return s
    }

    private func handle(_ payload: [String: Any]) {
        switch payload["type"] as? String {
        case "pair":
            guard let tokenHash = payload["tokenHash"] as? String, !tokenHash.isEmpty else { return }
            let userId = payload["userId"] as? String
            DispatchQueue.main.async { self.onPair(tokenHash, userId) }
        case "signOut":
            DispatchQueue.main.async { self.onSignOut() }
        default:
            break
        }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        guard activationState == .activated else { return }
        try? session.updateApplicationContext(status)
        // userInfo the phone queued while the app was closed arrives via didReceiveUserInfo.
        if (status["hasSession"] as? Bool) != true { requestPairing() }
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        handle(userInfo)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        handle(message)
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        if session.isReachable, (status["hasSession"] as? Bool) != true { requestPairing() }
    }
}
