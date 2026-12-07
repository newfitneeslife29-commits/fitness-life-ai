import Capacitor
import FacebookCore

// Tells Meta that someone created an account (the standard "Complete
// registration" event), so the ads can count registrations and not only
// installs. Does nothing when the build has no Meta client token (SDK off).
@objc(MetaEventsPlugin)
public class MetaEventsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MetaEventsPlugin"
    public let jsName = "MetaEvents"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "registered", returnType: CAPPluginReturnPromise)
    ]

    @objc func registered(_ call: CAPPluginCall) {
        let token = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String ?? ""
        if !token.isEmpty && !token.hasPrefix("$(") {
            AppEvents.shared.logEvent(.completedRegistration, parameters: [.registrationMethod: call.getString("method") ?? "email"])
        }
        call.resolve()
    }
}
