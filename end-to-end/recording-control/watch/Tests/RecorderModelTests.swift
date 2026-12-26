import BotaWatchControl
import Foundation
import Testing

@testable import RecordingControl

private struct Refusing: WatchHTTPTransport {
  let sample = SampleBackend()
  func send(_ request: URLRequest) async throws -> WatchHTTPResponse {
    if request.httpMethod == "POST" { return WatchHTTPResponse(statusCode: 409, data: Data("{}".utf8)) }
    return try await sample.send(request)
  }
}

@MainActor
struct RecorderModelTests {
  let store = UserDefaults(suiteName: "test-\(UUID().uuidString)")!

  func client(_ transport: any WatchHTTPTransport) throws -> WatchCloudClient {
    WatchCloudClient(
      configuration: try Backend.configuration(URL(string: "https://example.invalid")!), transport: transport)
  }

  func model(_ transport: any WatchHTTPTransport) throws -> RecorderModel {
    RecorderModel(client: try client(transport), store: store, pause: { await Task.yield() })
  }

  @Test func startsAndStopsOnlyAfterTheDeviceConfirms() async throws {
    let model = try model(SampleBackend())
    #expect(!model.canSend)
    await model.refresh()
    #expect(model.stateLabel == "Not recording")
    await model.send(model.mainAction)
    #expect(model.message == "The device started recording.")
    #expect(model.isRecording)
    await model.send(model.mainAction)
    #expect(model.message == "The device stopped recording.")
    #expect(!model.isRecording)
  }

  @Test func aLostAnswerDoesNotSendASecondCommand() async throws {
    let backend = SampleBackend(lostAnswers: 2)
    let model = try model(backend)
    await model.refresh()
    await model.send(.startRecording)
    #expect(model.isRecording)
    #expect(await backend.sent == 1)
  }

  @Test func aRefusalIsNotShownAsSuccess() async throws {
    let model = try model(Refusing())
    await model.refresh()
    await model.send(.startRecording)
    #expect(model.message.contains("cannot do this now"))
    #expect(!model.isRecording && !model.isBusy)
  }

  @Test func aRestartFindsTheRequestAgain() async throws {
    let backend = SampleBackend()
    let intent = try client(backend).makeIntent(deviceID: "dev_sample", action: .startRecording)
    _ = try await client(backend).submit(intent)
    store.set(try JSONEncoder().encode(intent), forKey: "request")
    let model = try model(backend)
    await model.resume()
    #expect(model.message == "The device started recording.")
    #expect(store.data(forKey: "request") == nil)
    #expect(await backend.sent == 1)
  }

  @Test func anOldRequestIsNotShownAsNew() async throws {
    let backend = SampleBackend()
    let intent = try client(backend).makeIntent(
      deviceID: "dev_sample", action: .startRecording, now: .now.addingTimeInterval(-3600))
    store.set(try JSONEncoder().encode(intent), forKey: "request")
    let model = try model(backend)
    await model.resume()
    #expect(model.message.isEmpty)
    #expect(store.data(forKey: "request") == nil)
  }

  @Test func aRestartNeverSendsAnUnknownRequest() async throws {
    let backend = SampleBackend()
    let intent = try client(backend).makeIntent(deviceID: "dev_sample", action: .startRecording)
    store.set(try JSONEncoder().encode(intent), forKey: "request")
    let model = try model(backend)
    await model.resume()
    #expect(store.data(forKey: "request") == nil)
    #expect(await backend.sent == 0)
  }
}
