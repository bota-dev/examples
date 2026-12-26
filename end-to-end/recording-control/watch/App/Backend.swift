import BotaWatchControl
import Foundation

enum Backend {
  /// Uses your backend if Local.xcconfig names one, or sample data if not.
  static func client(bundle: Bundle = .main) -> WatchCloudClient {
    let host = bundle.object(forInfoDictionaryKey: "BackendHost") as? String ?? ""
    let token = bundle.object(forInfoDictionaryKey: "AccessToken") as? String ?? ""
    if !host.isEmpty, let url = URL(string: "https://\(host)"), let configuration = try? configuration(url) {
      // Replace this shared token with your own sign-in. Never put a Bota API key in an app.
      return WatchCloudClient(
        configuration: configuration, requestHeaders: { ["Authorization": "Bearer \(token)"] })
    }
    return WatchCloudClient(
      configuration: try! configuration(URL(string: "https://sample.invalid")!),
      transport: SampleBackend())
  }

  static func configuration(_ url: URL) throws -> WatchConfiguration {
    try WatchConfiguration(baseURL: url, devicesPath: "/api/devices", commandLookup: .detail)
  }
}
