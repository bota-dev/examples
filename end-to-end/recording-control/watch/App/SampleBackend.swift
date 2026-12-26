import BotaWatchControl
import Foundation

/// Answers like the backend, without a network or a device. The device confirms on the second look.
actor SampleBackend: WatchHTTPTransport {
  private(set) var sent = 0
  private var recording = false
  private var command: [String: Any]?
  private var requestID: String?
  private var looks = 0
  private var lostAnswers: Int

  init(lostAnswers: Int = 0) { self.lostAnswers = lostAnswers }

  func send(_ request: URLRequest) async throws -> WatchHTTPResponse {
    let path = request.url?.path ?? ""
    if path.hasSuffix("/devices") {
      return try answer(["data": [["id": "dev_sample", "name": "Sample device"]], "has_more": false])
    }
    if path.hasSuffix("/state") {
      return try answer([
        "device_id": "dev_sample", "battery_percent": 80,
        "last_heartbeat_at": Date.now.formatted(.iso8601),
        "recording_state": ["device_state": recording ? "recording" : "idle"],
      ])
    }
    if request.httpMethod == "POST" {
      let body = try JSONSerialization.jsonObject(with: request.httpBody ?? Data()) as? [String: Any]
      let id = body?["idempotency_key"] as? String
      if id != requestID {
        sent += 1
        looks = 0
        requestID = id
        command = [
          "id": "cmd_\(sent)", "device_id": "dev_sample", "status": "pending",
          "type": body?["type"] ?? "", "params": ["metadata": ["watch_request_id": id ?? ""]],
        ]
      }
      if lostAnswers > 0 {
        lostAnswers -= 1
        throw URLError(.networkConnectionLost)
      }
      return try answer(command ?? [:])
    }
    looks += 1
    if looks > 1, command?["status"] as? String == "pending" {
      command?["status"] = "executed"
      recording = command?["type"] as? String == "start_recording"
    }
    if path.hasSuffix("/commands") { return try answer(["data": [command].compactMap { $0 }]) }
    return try answer(command ?? [:])
  }

  private func answer(_ value: [String: Any]) throws -> WatchHTTPResponse {
    WatchHTTPResponse(statusCode: 200, data: try JSONSerialization.data(withJSONObject: value))
  }
}
