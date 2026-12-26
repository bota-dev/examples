import BotaWatchControl
import SwiftUI

struct RecorderView: View {
  @Bindable var model: RecorderModel
  @Environment(\.scenePhase) private var scenePhase

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(spacing: 8) {
          if model.devices.count > 1 {
            Picker("Device", selection: $model.selectedID) {
              ForEach(model.devices) { Text($0.displayName).tag(Optional($0.id)) }
            }
            .pickerStyle(.navigationLink)
            .disabled(model.isBusy)
          } else if let device = model.devices.first {
            Text(device.displayName).font(.footnote).foregroundStyle(.secondary)
          }
          Text(model.stateLabel).font(.title3.bold())
          if let seen = model.state?.observedAt {
            (Text("Reported ") + Text(seen, style: .relative) + Text(" ago"))
              .font(.caption2).foregroundStyle(.secondary)
          }
          Button(model.isRecording ? "Stop" : "Start") {
            let action = model.mainAction
            Task { await model.send(action) }
          }
          .buttonStyle(.borderedProminent)
          .tint(model.isRecording ? .red : .blue)
          .disabled(!model.canSend)
          .botaPrimaryHandGesture(isEnabled: model.canSend)
          if !model.message.isEmpty {
            Text(model.message).font(.footnote).multilineTextAlignment(.center)
          }
        }
        .frame(maxWidth: .infinity)
      }
    }
    .task(id: scenePhase) { if scenePhase == .active { await model.run() } }
  }
}
