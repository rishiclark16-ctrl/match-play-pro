import Foundation
import Capacitor
import WatchConnectivity

/// The iPhone's side of WatchConnectivity with the MATCH watch app
/// (ios/App/MatchWatch/App/PhoneLink.swift). The web app drives it from
/// src/lib/watchBridge.ts:
///   status()                       -> is a watch paired, the watch app installed, signed in, as whom
///   sendPairing({tokenHash, userId}) a one-time sign-in token from the watch-api edge function
///   signOut()                      the phone signed out: sign the watch out too
/// Events: "needsPairing" (the watch app is open and not signed in), "statusChanged".
///
/// Everything to the watch goes as userInfo, which is queued, delivered in order and
/// delivered even when the watch app isn't running.
@objc(WatchBridgePlugin)
public class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {

    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendPairing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private func statusPayload() -> [String: Any] {
        guard WCSession.isSupported() else { return ["supported": false] }
        let session = WCSession.default
        let activated = session.activationState == .activated
        // The watch reports {hasSession, userId} in its application context.
        let context = session.receivedApplicationContext
        return [
            "supported": true,
            "activated": activated,
            "paired": activated && session.isPaired,
            "watchAppInstalled": activated && session.isWatchAppInstalled,
            "watchHasSession": context["hasSession"] as? Bool ?? false,
            "watchUserId": context["userId"] as? String ?? "",
        ]
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(statusPayload())
    }

    @objc func sendPairing(_ call: CAPPluginCall) {
        guard let tokenHash = call.getString("tokenHash"), !tokenHash.isEmpty else {
            call.reject("tokenHash is required")
            return
        }
        let session = WCSession.default
        guard WCSession.isSupported(), session.activationState == .activated, session.isWatchAppInstalled else {
            call.reject("No MATCH watch app to pair with")
            return
        }
        cancelOutstanding(type: "pair")
        var info: [String: Any] = ["type": "pair", "tokenHash": tokenHash]
        if let userId = call.getString("userId") { info["userId"] = userId }
        session.transferUserInfo(info)
        call.resolve(["queued": true])
    }

    @objc func signOut(_ call: CAPPluginCall) {
        let session = WCSession.default
        guard WCSession.isSupported(), session.activationState == .activated, session.isWatchAppInstalled else {
            call.resolve(["queued": false])
            return
        }
        cancelOutstanding(type: "pair") // a pairing that hasn't arrived yet must not sign it back in
        session.transferUserInfo(["type": "signOut"])
        call.resolve(["queued": true])
    }

    private func cancelOutstanding(type: String) {
        for transfer in WCSession.default.outstandingUserInfoTransfers where transfer.userInfo["type"] as? String == type {
            transfer.cancel()
        }
    }

    // MARK: WCSessionDelegate

    public func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        notifyListeners("statusChanged", data: statusPayload())
    }

    public func sessionDidBecomeInactive(_ session: WCSession) {}

    public func sessionDidDeactivate(_ session: WCSession) {
        // Switching to another watch: activate for the new one.
        WCSession.default.activate()
    }

    public func sessionWatchStateDidChange(_ session: WCSession) {
        notifyListeners("statusChanged", data: statusPayload())
    }

    public func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        notifyListeners("statusChanged", data: statusPayload())
    }

    public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        if message["type"] as? String == "needsPairing" {
            notifyListeners("needsPairing", data: [:])
        }
    }
}
