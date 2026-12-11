import Foundation
import Capacitor
import WatchConnectivity

/// The iPhone's side of WatchConnectivity with the MATCH watch app
/// (ios/App/MatchWatch/App/PhoneLink.swift). The web app drives it from
/// src/lib/watchBridge.ts:
///   status()                       -> is a watch paired, the watch app installed, signed in, as whom,
///                                     and any ask from the watch that hasn't been answered
///   sendPairing({tokenHash, userId}) a one-time sign-in token from the watch-api edge function
///   signOut()                      the phone signed out: sign the watch out too
/// Events: "needsPairing" {askedAt, failedTokenHash?} (the watch has no session, or the token
/// it got was refused), "statusChanged" (the status() payload).
///
/// Everything to the watch goes as userInfo, which is queued, delivered in order and
/// delivered even when the watch app isn't running.
@objc(WatchBridgePlugin)
public class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin {

    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendPairing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
    ]

    private let hub = WatchSessionHub.shared

    override public func load() {
        hub.attach(self)
        hub.activate()
        // An ask that came in before the web app existed (e.g. the watch woke the phone
        // app in the background): held until a "needsPairing" listener is added.
        if let ask = hub.pendingAsk() { emitAsk(ask) }
    }

    func emitAsk(_ ask: [String: Any]) {
        notifyListeners("needsPairing", data: ask, retainUntilConsumed: true)
    }

    func emitStatus() {
        notifyListeners("statusChanged", data: hub.statusPayload())
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(hub.statusPayload())
    }

    @objc func sendPairing(_ call: CAPPluginCall) {
        guard let tokenHash = call.getString("tokenHash"), !tokenHash.isEmpty else {
            call.reject("tokenHash is required")
            return
        }
        guard hub.canTransfer else {
            call.reject("No MATCH watch app to pair with")
            return
        }
        var info: [String: Any] = ["type": "pair", "tokenHash": tokenHash]
        if let userId = call.getString("userId"), !userId.isEmpty { info["userId"] = userId }
        guard hub.transfer(info, replacing: "pair") else {
            call.reject("Couldn't send the pairing to the watch")
            return
        }
        hub.noteTokenSent()
        call.resolve(["queued": true])
    }

    @objc func signOut(_ call: CAPPluginCall) {
        call.resolve(["queued": hub.signOutWatch()])
    }
}

/// Owns the phone's WCSession. A singleton rather than the plugin itself, so it can be
/// activated as early as possible (the plugin's `load()`, or `WatchSessionHub.shared
/// .activate()` from the app delegate) and outlive any one bridge: iOS can wake the
/// app in the background for a watch message before the web view exists. What must not
/// be lost (an unanswered ask, a sign-out that couldn't be sent yet) is kept in
/// UserDefaults until it's handled.
final class WatchSessionHub: NSObject, WCSessionDelegate {
    static let shared = WatchSessionHub()

    private let lock = NSLock()
    private weak var plugin: WatchBridgePlugin?
    /// activationDidComplete(.activated) arrived and the session hasn't gone inactive
    /// since. `isPaired` / `isWatchAppInstalled` are only meaningful while this is true.
    private var activationCompleted = false
    private let defaults = UserDefaults.standard
    private let pendingAskKey = "matchWatch.pendingAsk"
    private let lastAskKey = "matchWatch.lastAskAt"
    private let pendingSignOutKey = "matchWatch.pendingSignOut"

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    func attach(_ plugin: WatchBridgePlugin) {
        locked { self.plugin = plugin }
    }

    /// Idempotent. Call as early as possible.
    func activate() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate !== self { session.delegate = self }
        if session.activationState != .activated { session.activate() }
    }

    private var isReady: Bool {
        WCSession.isSupported() && locked({ activationCompleted }) && WCSession.default.activationState == .activated
    }

    /// Activated, a watch paired and the MATCH watch app on it.
    var canTransfer: Bool {
        guard isReady else { return false }
        let session = WCSession.default
        return session.isPaired && session.isWatchAppInstalled
    }

    func statusPayload() -> [String: Any] {
        guard WCSession.isSupported() else { return ["supported": false] }
        let session = WCSession.default
        let ready = isReady
        // The watch reports {hasSession, userId} in its application context.
        let context = session.receivedApplicationContext
        var payload: [String: Any] = [
            "supported": true,
            "activated": ready,
            "paired": ready && session.isPaired,
            "watchAppInstalled": ready && session.isWatchAppInstalled,
            "reachable": ready && session.isReachable,
            "watchHasSession": context["hasSession"] as? Bool ?? false,
            "watchUserId": context["userId"] as? String ?? "",
        ]
        if let ask = pendingAsk() { payload["pendingAsk"] = ask }
        return payload
    }

    // MARK: Sending

    /// Queues `info` for the watch (in order, delivered even if the watch app isn't
    /// running), first cancelling queued transfers of type `replacing`. Strips nulls and
    /// anything that isn't a property-list value: WatchConnectivity rejects those.
    @discardableResult
    func transfer(_ info: [String: Any], replacing type: String? = nil) -> Bool {
        guard isReady, let clean = Self.propertyListSafe(info) as? [String: Any],
              PropertyListSerialization.propertyList(clean, isValidFor: .binary) else { return false }
        let session = WCSession.default
        if let type {
            for queued in session.outstandingUserInfoTransfers where queued.userInfo["type"] as? String == type {
                queued.cancel()
            }
        }
        session.transferUserInfo(clean)
        return true
    }

    /// A token went to the watch: it answers any open ask, and supersedes a sign-out
    /// that was waiting to be sent.
    func noteTokenSent() {
        defaults.removeObject(forKey: pendingAskKey)
        defaults.removeObject(forKey: pendingSignOutKey)
    }

    /// Signs the watch out. Before activation completes, it's remembered and sent then.
    /// Returns whether it's queued for the watch (now or on activation).
    func signOutWatch() -> Bool {
        defaults.removeObject(forKey: pendingAskKey)
        guard WCSession.isSupported() else { return false }
        guard isReady else {
            defaults.set(true, forKey: pendingSignOutKey)
            activate()
            return true
        }
        defaults.removeObject(forKey: pendingSignOutKey)
        guard WCSession.default.isWatchAppInstalled else { return false }
        // A pairing that hasn't arrived yet must not sign it back in.
        for queued in WCSession.default.outstandingUserInfoTransfers where queued.userInfo["type"] as? String == "pair" {
            queued.cancel()
        }
        return transfer(["type": "signOut"])
    }

    /// Plain property-list values only, nulls dropped (recursively).
    static func propertyListSafe(_ value: Any) -> Any? {
        switch value {
        case is NSNull:
            return nil
        case let string as String:
            return string
        case let number as NSNumber:
            return number
        case let date as Date:
            return date
        case let data as Data:
            return data
        case let array as [Any]:
            return array.compactMap(propertyListSafe)
        case let dict as [String: Any]:
            return dict.compactMapValues(propertyListSafe)
        default:
            return nil
        }
    }

    // MARK: Asks from the watch

    /// The watch's latest unanswered ask, if any.
    func pendingAsk() -> [String: Any]? {
        defaults.dictionary(forKey: pendingAskKey)
    }

    private func receiveAsk(_ payload: [String: Any]) {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let askedAt = (payload["askedAt"] as? NSNumber)?.int64Value ?? now
        // The same ask can come twice (message, then queued userInfo): handle it once.
        let isNew: Bool = locked {
            let last = (defaults.object(forKey: lastAskKey) as? NSNumber)?.int64Value ?? 0
            guard askedAt > last else { return false }
            defaults.set(NSNumber(value: askedAt), forKey: lastAskKey)
            return true
        }
        guard isNew else { return }
        var ask: [String: Any] = ["askedAt": NSNumber(value: askedAt)]
        if let failed = payload["failedTokenHash"] as? String, !failed.isEmpty { ask["failedTokenHash"] = failed }
        defaults.set(ask, forKey: pendingAskKey)
        DispatchQueue.main.async {
            // No plugin yet: `load()` delivers it from UserDefaults.
            self.locked { self.plugin }?.emitAsk(ask)
        }
    }

    private func receive(_ payload: [String: Any]) {
        if payload["type"] as? String == "needsPairing" { receiveAsk(payload) }
    }

    private func statusChanged() {
        if WCSession.isSupported(), WCSession.default.receivedApplicationContext["hasSession"] as? Bool == true {
            defaults.removeObject(forKey: pendingAskKey) // the watch is signed in: nothing to answer
        }
        DispatchQueue.main.async { self.locked { self.plugin }?.emitStatus() }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        locked { activationCompleted = activationState == .activated }
        if activationState == .activated, defaults.bool(forKey: pendingSignOutKey) {
            _ = signOutWatch()
        }
        statusChanged()
    }

    func sessionDidBecomeInactive(_ session: WCSession) {
        // Switching watches: transfers already queued still go out, but don't start new
        // ones or trust isPaired / isWatchAppInstalled until the new watch activates.
        locked { activationCompleted = false }
        statusChanged()
    }

    func sessionDidDeactivate(_ session: WCSession) {
        locked { activationCompleted = false }
        statusChanged()
        // Activate for the newly selected watch (multi-watch support).
        WCSession.default.activate()
    }

    func sessionWatchStateDidChange(_ session: WCSession) {
        statusChanged()
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        statusChanged()
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        statusChanged()
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        receive(message)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        receive(message)
        replyHandler(["ok": true])
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        receive(userInfo)
    }
}
