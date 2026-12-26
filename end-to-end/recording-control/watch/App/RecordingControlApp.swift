import SwiftUI

@main
struct RecordingControlApp: App {
  @State private var model = RecorderModel(client: Backend.client())

  var body: some Scene {
    WindowGroup { RecorderView(model: model) }
  }
}
