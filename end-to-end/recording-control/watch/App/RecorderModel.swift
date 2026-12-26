import BotaWatchControl
import Foundation
import Observation

@MainActor @Observable
final class RecorderModel {
  private(set) var devices: [WatchDevice] = []
  private(set) var state: WatchDeviceState?
  private(set) var message = ""
  private(set) var isBusy = false
  var selectedID: String? {
    didSet { if selectedID != oldValue { state = nil; message = "" } }
  }

  private var refreshFailed = false
  private let client: WatchCloudClient
  private let store: UserDefaults
  private let pause: @Sendable () async throws -> Void

  init(
    client: WatchCloudClient, store: UserDefaults = .standard,
    pause: @escaping @Sendable () async throws -> Void = { try await Task.sleep(for: .seconds(2)) }
  ) {
    self.client = client
    self.store = store
    self.pause = pause
  }

  private var deviceState: String? { state?.recordingState?.deviceState }
  var isRecording: Bool { deviceState == "recording" || deviceState == "paused" }
  var mainAction: RecordingAction { isRecording ? .stopRecording : .startRecording }
  var canSend: Bool { state != nil && !isBusy }
  var stateLabel: String {
    switch deviceState {
    case "recording": "Recording"
    case "paused": "Paused"
    case "idle", "standby": "Not recording"
    case "syncing": "Uploading"
    default: state == nil ? "Loading…" : "Unknown"
    }
  }

  /// Runs while the app is on screen.
  func run() async {
    while !Task.isCancelled {
      await resume()
      if !isBusy { await refresh() }
      do { try await pause() } catch { return }
    }
  }

  func refresh() async {
    do {
      if devices.isEmpty {
        var cursor: String?
        var found: [WatchDevice] = []
        repeat {
          let page = try await client.devices(cursor: cursor)
          found += page.data
          cursor = page.hasMore == true ? page.nextCursor : nil
        } while cursor != nil
        devices = found
        if selectedID == nil { selectedID = found.first?.id }
      }
      guard let id = selectedID else {
        message = "No device is paired with you."
        return
      }
      let latest = try await client.state(deviceID: id)
      if id == selectedID { state = latest }
      if refreshFailed { message = "" }
      refreshFailed = false
    } catch is CancellationError {
    } catch {
      message = Self.text(for: error)
      refreshFailed = true
    }
  }

  func send(_ action: RecordingAction) async {
    guard canSend, let id = selectedID else { return }
    do {
      let intent = try client.makeIntent(deviceID: id, action: action)
      saved = intent
      await follow(intent, command: nil)
    } catch { message = Self.text(for: error) }
  }

  /// The system can stop the app while it waits. Look for the saved request again, but never send it again.
  func resume() async {
    guard !isBusy, let intent = saved else { return }
    guard Date.now < Self.giveUp(intent) else {
      saved = nil
      return
    }
    do {
      if let command = try await client.recover(intent) {
        selectedID = intent.deviceID
        await follow(intent, command: command)
      } else {
        saved = nil
      }
    } catch is CancellationError {
    } catch { message = Self.text(for: error) }
  }

  private func follow(_ intent: RecordingIntent, command known: WatchCommand?) async {
    isBusy = true
    refreshFailed = false
    defer { isBusy = false }
    message = "Sending…"
    var command = known
    while true {
      do {
        if let id = command?.id {
          command = try await client.command(deviceID: intent.deviceID, commandID: id)
        } else {
          // Repeating the same intent never starts a second recording.
          command = try await client.submit(intent)
        }
        if let command {
          message = Self.text(for: command)
          if command.status != .pending && command.status != .delivered { break }
        }
      } catch is CancellationError {
        return
      } catch where Self.canRepeat(error) {
        message = "No answer yet. Asking again…"
      } catch WatchControlError.requestExpired {
        message = Self.unconfirmed
        break
      } catch {
        message = Self.text(for: error)
        break
      }
      if Date.now >= Self.giveUp(intent) {
        message = Self.unconfirmed
        break
      }
      do { try await pause() } catch { return }
    }
    saved = nil
    await refresh()
  }

  private var saved: RecordingIntent? {
    get { store.data(forKey: "request").flatMap { try? JSONDecoder().decode(RecordingIntent.self, from: $0) } }
    set { store.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "request") }
  }

  private static let unconfirmed = "No confirmation. Check the device before you try again."

  /// Bota needs a moment after the deadline to mark a command as expired.
  private static func giveUp(_ intent: RecordingIntent) -> Date { intent.expiresAt.addingTimeInterval(30) }

  private static func canRepeat(_ error: any Error) -> Bool {
    switch error as? WatchControlError {
    case .networkUnavailable: true
    case .http(let status): status == 429 || status >= 500
    default: false
    }
  }

  private static func text(for error: any Error) -> String {
    switch error as? WatchControlError {
    case .networkUnavailable: "The backend did not answer."
    case .http(401): "Check the access token."
    case .http(404): "This device is not paired with you."
    case .http(409): "The device cannot do this now. Check that it is on and online."
    default: "The request failed."
    }
  }

  /// `delivered` means Bota handed the command over. Only `executed` means the device did it.
  private static func text(for command: WatchCommand) -> String {
    let start = command.type == RecordingAction.startRecording.rawValue
    return switch command.status {
    case .pending: "Waiting for the device…"
    case .delivered: "Sent. Waiting for the device…"
    case .executed: start ? "The device started recording." : "The device stopped recording."
    case .failed: start ? "The device could not start." : "The device could not stop."
    case .expired: "The device did not answer in time."
    case .cancelled: "The command was cancelled."
    }
  }
}
