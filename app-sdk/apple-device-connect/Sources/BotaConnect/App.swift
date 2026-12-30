import BotaAppSDK
import SwiftUI

@main
struct BotaConnectApp: App {
    var body: some Scene {
        WindowGroup {
            ConnectView()
                #if os(macOS)
                .frame(minWidth: 500, minHeight: 420)
                #endif
        }
    }
}

@MainActor
struct ConnectView: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var model = ConnectModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Connect to Bota").font(.largeTitle)
                Text("Discover your device and read its status.")
                TextField("Exact serial printed on the device", text: $model.serial)
                    .textFieldStyle(.roundedBorder)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    #endif
                    .disabled(model.busy || model.connected != nil)
                Button("Scan for 10 seconds") { model.scan() }
                    .disabled(!model.ready || model.busy || model.connected != nil)
                ForEach(model.devices, id: \.id) { candidate in
                    Button("\(candidate.name ?? "Bota device") · \(candidate.rssi) dBm") {
                        model.connect(candidate, serial: model.serial)
                    }
                    .disabled(!model.ready || model.busy || model.connected != nil || model.serial.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                if let device = model.connected {
                    Text("Serial: \(device.serialNumber)")
                    Text("Firmware: \(device.firmwareVersion) · MTU \(device.mtu)")
                    HStack {
                        Button("Read status") { model.readStatus() }
                        Button("Disconnect") { model.disconnect() }
                    }.disabled(model.busy || !model.ready)
                }
                if let status = model.status {
                    Text("Battery: \(status.batteryLevel)%")
                    Text("Storage: \(status.storageUsedMb) / \(status.storageTotalMb) MB")
                    Text("Pending recordings: \(status.pendingRecordings)")
                }
                if model.connected != nil {
                    Divider()
                    #if BOTA_LOCAL_WIFI
                    if let device = model.connected, let client = model.previewClient {
                        WiFiPreviewPanel(preview: model.preview, model: model, client: client, device: device)
                    }
                    #else
                    Text("Device Wi-Fi").font(.headline)
                    Text("Use the Swift source preview to deliver the signed country and set up Wi-Fi. Status cannot verify the country.")
                    Button("Disconnect for Wi-Fi setup") { model.disconnect(forSetup: true) }
                        .disabled(model.busy || !model.ready)
                    Button("Read Wi-Fi status") { model.readWiFi() }
                        .disabled(model.busy || !model.ready)
                    Toggle("I confirmed country delivery during setup", isOn: $model.countryApplied)
                        .disabled(model.busy || !model.ready)
                    Button("Scan Wi-Fi on device") { model.scanWiFi() }
                        .disabled(!model.countryApplied || model.busy || !model.ready)
                    if let wifi = model.wifi { Text(wifi) }
                    #endif
                }
                Text(model.message).textSelection(.enabled)
            }
            .padding(24)
        }
        .onAppear { model.setActive(scenePhase == .active) }
        .onChange(of: scenePhase) { phase in model.setActive(phase == .active) }
        .onDisappear { model.setActive(false) }
    }
}
