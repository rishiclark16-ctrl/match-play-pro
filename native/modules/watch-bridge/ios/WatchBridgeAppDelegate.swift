import ExpoModulesCore
import UIKit

/// Activates WatchConnectivity at launch, before React Native or JS exist: iOS can wake
/// the app in the background for a message from the watch (the Capacitor app did this
/// from its AppDelegate). Activation is idempotent; the module's OnCreate calls it again.
public class WatchBridgeAppDelegate: ExpoAppDelegateSubscriber {
    public func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        WatchSessionHub.shared.activate()
        return true
    }
}
