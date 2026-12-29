# Bota examples

Working code for apps that use the [Bota API](https://docs.bota.dev) and the Bota App
SDK. [Browse all examples](#example-catalog).

## Mobile SDK

Choose your language once. Each guide covers device setup, Wi-Fi, recordings,
firmware and diagnostics. Start with the connection sample or jump to a task.
Under **Local Wi-Fi transfer**, keep Bluetooth connected for marked recordings.
For an eligible ordinary recording, follow the offline handover, upload
recovery and device confirmation steps. Check the source preview requirements
in your guide.

- [**Kotlin**](app-sdk/android-device-connect/SCENARIOS.md) · Android
- [**Swift**](app-sdk/apple-device-connect/SCENARIOS.md) · iOS and macOS
- [**Dart**](app-sdk/flutter-device-connect/SCENARIOS.md) · Flutter
- [**TypeScript**](app-sdk/react-native-device-connect/SCENARIOS.md) · React Native

## Which one should I start with?

| I want to | Start with |
| --- | --- |
| Upload an audio file and get a transcript | [Node.js](api/upload-and-transcribe-node/README.md) or [Python](api/upload-and-transcribe-python/README.md) |
| See a complete recording app | [Web app](end-to-end/web-reference/README.md); it has a demo mode that needs no key |
| Connect my app to a Bota device | [Mobile SDK](#mobile-sdk), [Web](app-sdk/web-device-connect/README.md) or [Electron](app-sdk/electron-device-connect/README.md) |
| Pair a device with a user | [Phone app and backend](end-to-end/device-binding/README.md) |
| Start and stop a recording from a web page or an Apple Watch | [Recording control](end-to-end/recording-control/README.md) |
| Set up Wi-Fi and deliver the signed project country | [Choose your language](#mobile-sdk) or [run the pairing app and server](end-to-end/device-binding/README.md#wi-fi-setup) |
| Get an event when a transcript is ready | [Node.js](api/webhook-receiver-node/README.md) or [Python](api/webhook-receiver-python/README.md) |

Each folder has its own guide and installs on its own. Exceptions: the
[recording apps](end-to-end/recordings/README.md) share one backend, so keep the whole
repository when you run them.

**Desktop:** use the [Electron example](app-sdk/electron-device-connect/README.md) on
Windows, macOS and Linux, or the [SwiftUI example](app-sdk/apple-device-connect/README.md)
on macOS. There is no separate Bota SDK for Windows or Electron.

## Before you copy

- **Keep your Bota API key on your server.** Never put it in a web page or an app. Your
  backend decides which user may see which recording or device.
- **Do not send a failed request again without checking.** The first one may have worked.
  The examples show how to look first.
- **Use a test project and test audio.** Get consent before you record people.
- **Install with scripts enabled.** Some React Native examples patch their dependencies
  during `npm ci`. [Dependency security](DEPENDENCY_SECURITY.md) explains why.
- **Read the "Tested" line in each guide.** Many API examples have only been checked for
  correct syntax. CI uses no live API key and no device.

Using an AI coding tool? Give it this [guide](docs/using-examples-with-ai.md).

## Example catalog

### Apps

| Example | What it does |
| --- | --- |
| [Integrated Recordings sample](end-to-end/recordings/README.md) | Bota Recordings: shared backend plus React Native, Flutter, Android and Apple apps for a user's recordings |
| [Bota Recordings web sample](end-to-end/web-reference/README.md) | Bota Recordings in the browser: import, play, read the transcript and summary, ask questions |
| [Mobile recording apps](end-to-end/react-native-recording-sync/README.md) | Backend and setup for the mobile recording apps, including encrypted sync from a device on Android |
| [Bind a device to a user](end-to-end/device-binding/README.md) | Pair, apply the signed project country, set up Wi-Fi and unpair from a phone |
| [Start and stop a recording remotely](end-to-end/recording-control/README.md) | Start and stop a recording from a web page or an Apple Watch, through your backend |

### Connect to a device

| Example | What it does |
| --- | --- |
| [Web connect](app-sdk/web-device-connect/README.md) | Find a device from Chrome or Edge, check its serial number and read its status |
| [Electron connect](app-sdk/electron-device-connect/README.md) | The same in a desktop app for Windows, macOS and Linux |
| [React Native connect](app-sdk/react-native-device-connect/README.md) | Connect a device and explore binding, Wi-Fi, recordings and maintenance in TypeScript |
| [Flutter connect](app-sdk/flutter-device-connect/README.md) | Connect a device and explore binding, Wi-Fi, recordings and maintenance in Dart |
| [Android connect](app-sdk/android-device-connect/README.md) | Connect a device and explore binding, Wi-Fi, recordings and maintenance in Kotlin |
| [Apple connect](app-sdk/apple-device-connect/README.md) | Connect a device and explore binding, Wi-Fi, recordings and maintenance in Swift |
| [Android recording catalog](app-sdk/android-recording-catalog/README.md) | List the recordings stored on a device, in Kotlin |
| [Apple recording catalog](app-sdk/apple-recording-catalog/README.md) | List the recordings stored on a device, in SwiftUI |

### Upload and transcribe

| Example | What it does |
| --- | --- |
| [Upload and transcribe (Node.js)](api/upload-and-transcribe-node/README.md) | Upload an audio file and get its transcript |
| [Upload and transcribe (Python)](api/upload-and-transcribe-python/README.md) | Upload an audio file and get its transcript |
| [Transcribe an existing recording (Node.js)](api/transcribe-existing-node/README.md) | Transcribe a recording that is already in Bota |
| [Watch a transcription (Python)](api/watch-transcription-python/README.md) | Wait for a transcription that is already running |
| [Recording pipeline snapshot (Node.js)](api/recording-pipeline-node/README.md) | Show how far a recording is: upload, transcript and summary |
| [Watch encrypted upload (Node.js)](api/watch-encrypted-upload-node/README.md) | Follow one encrypted upload |
| [Webhook receiver (Node.js)](api/webhook-receiver-node/README.md) | Receive Bota events, check their signature and store each one once |
| [Webhook receiver (Python)](api/webhook-receiver-python/README.md) | Receive Bota events, check their signature and store each one once |

### Recordings

| Example | What it does |
| --- | --- |
| [List recordings (Node.js)](api/list-recordings-node/README.md) | List recordings page by page |
| [List recordings (Python)](api/list-recordings-python/README.md) | List a user's recordings page by page |
| [Download a recording (Node.js)](api/download-recording-node/README.md) | Download the original audio file |
| [Download a recording (Python)](api/download-recording-python/README.md) | Download the original audio file |
| [Recording integrity metadata (Python)](api/inspect-recording-integrity-python/README.md) | Read the result of the server's file hash check |

### Transcripts

| Example | What it does |
| --- | --- |
| [Transcription directory (Node.js)](api/list-transcriptions-node/README.md) | List the transcriptions of a recording |
| [Search transcript excerpts (Node.js)](api/search-transcripts-node/README.md) | Search the text of transcripts and get timestamps |
| [Search transcript excerpts (Python)](api/search-transcripts-python/README.md) | Search the text of transcripts and get timestamps |
| [Export transcript text (Python)](api/export-transcription-python/README.md) | Save a transcript as plain text |
| [Export subtitles (Node.js)](api/export-transcription-node/README.md) | Save a transcript as SRT subtitles |
| [Export WebVTT (Python)](api/export-transcription-vtt-python/README.md) | Save a transcript as WebVTT subtitles |
| [Export transcript HTML (Python)](api/export-transcription-html-python/README.md) | Save a transcript as an HTML page |
| [Export transcript CSV (Python)](api/export-transcription-csv-python/README.md) | Save a transcript as CSV |
| [Transcript JSON export (Node.js)](api/export-transcription-json-node/README.md) | Save a transcript as JSON |
| [Export transcript NDJSON (Node.js)](api/export-transcription-ndjson-node/README.md) | Save a transcript as NDJSON, one line per segment |

### Summaries

| Example | What it does |
| --- | --- |
| [Structured summaries (Node.js)](api/summarize-transcription-node/README.md) | Create a structured summary of a transcript |
| [Custom summary (Python)](api/custom-summary-python/README.md) | Create a summary with your own prompt |
| [Summary directory (Python)](api/list-summaries-python/README.md) | List the summaries of a transcription |
| [Summary metadata snapshot (Python)](api/inspect-summary-python/README.md) | Read the details of one summary, without its text |
| [Watch a summary (Node.js)](api/watch-summary-node/README.md) | Wait for a summary that is already running |
| [Export summary notes (Node.js)](api/export-summary-node/README.md) | Save a summary as Markdown |
| [Export a summary (Python)](api/export-summary-python/README.md) | Save a summary as JSON |

### Ask questions about a recording

| Example | What it does |
| --- | --- |
| [Ask about a recording (Node.js)](api/ask-recording-node/README.md) | Ask one question about a recording |
| [Create an empty Ask session (Python)](api/create-ask-session-python/README.md) | Create a conversation about a recording |
| [Ask session directory (Python)](api/list-ask-sessions-python/README.md) | List a user's conversations |
| [Inspect an Ask session (Python)](api/inspect-ask-session-python/README.md) | Read the details of one conversation, without its messages |
| [Read Ask history (Node.js)](api/read-ask-history-node/README.md) | Read the messages of a conversation |
| [Rename an Ask session (Node.js)](api/rename-ask-session-node/README.md) | Rename a conversation |
| [Export Ask history (Node.js)](api/export-ask-markdown-node/README.md) | Save a conversation as Markdown |

### Users

| Example | What it does |
| --- | --- |
| [Create an end user (Node.js)](api/create-end-user-node/README.md) | Create an end user for a user of your app |
| [Look up an end user (Node.js)](api/lookup-end-user-node/README.md) | Find an end user by your own ID |
| [End-user directory (Node.js)](api/list-end-users-node/README.md) | List end users page by page |

### Devices

| Example | What it does |
| --- | --- |
| [Device inventory (Node.js)](api/list-devices-node/README.md) | List a user's devices |
| [Cloud device status (Node.js)](api/device-status-node/README.md) | Read a device's last reported battery, storage and recording state |
| [Rename a device (Python)](api/rename-device-python/README.md) | Change the name of a device |
| [Fleet health (Node.js)](api/fleet-health-node/README.md) | Read totals for all devices in a project |
| [Device command history (Python)](api/list-device-commands-python/README.md) | List recent commands sent to a device |
| [Watch a device command (Node.js)](api/watch-device-command-node/README.md) | Follow one device command |

### Firmware

| Example | What it does |
| --- | --- |
| [Firmware catalog (Python)](api/list-firmware-python/README.md) | List the firmware versions available for a device |
| [Firmware release details (Node.js)](api/firmware-detail-node/README.md) | Read the details of one firmware version |
| [Download firmware (Python)](api/download-firmware-python/README.md) | Download a firmware file and check its hash |
| [OTA history (Python)](api/list-ota-history-python/README.md) | List a device's firmware updates |
| [Watch an OTA assignment (Node.js)](api/watch-ota-node/README.md) | Follow one firmware update |

### Settings

| Example | What it does |
| --- | --- |
| [Configuration schema (Node.js)](api/config-schema-node/README.md) | List all settings groups and the levels where you can set them |
| [Processing configuration (Python)](api/processing-config-python/README.md) | Read a device's processing settings |
| [End-user processing settings (Python)](api/end-user-processing-config-python/README.md) | Read a user's processing settings |
| [Project processing settings (Node.js)](api/project-processing-config-node/README.md) | Read a project's processing settings |
| [Upload settings (Node.js)](api/upload-config-node/README.md) | Read a device's upload settings |
| [End-user upload settings (Python)](api/end-user-upload-config-python/README.md) | Read a user's upload settings |
| [Project upload settings (Node.js)](api/project-upload-config-node/README.md) | Read a project's upload settings |
| [Upload-security policy (Python)](api/upload-security-config-python/README.md) | Read a device's encrypted upload settings |
| [Project upload-security policy (Node.js)](api/project-upload-security-node/README.md) | Read a project's encrypted upload settings |
| [Connection settings (Python)](api/connection-config-python/README.md) | Read a device's connection settings |
| [End-user connection settings (Node.js)](api/end-user-connection-config-node/README.md) | Read a user's connection settings |
| [Project connection settings (Node.js)](api/project-connection-config-node/README.md) | Read a project's connection settings |
| [OTA settings (Python)](api/ota-config-python/README.md) | Read a device's firmware update settings |
| [End-user OTA settings (Python)](api/end-user-ota-config-python/README.md) | Read a user's firmware update settings |
| [Project OTA settings (Python)](api/project-ota-config-python/README.md) | Read a project's firmware update settings |

### Service status

| Example | What it does |
| --- | --- |
| [API health probe (Python)](api/api-health-python/README.md) | Check that the API answers, without a key |

## App SDK versions

Each example names its exact version in its manifest. The npm tag `latest` still points to
an old beta, so install the version that the example names.

| Example | App SDK 2.0.0 |
| --- | --- |
| [Pairing and Wi-Fi](end-to-end/device-binding/README.md) and the [React Native](app-sdk/react-native-device-connect/README.md), [Flutter](app-sdk/flutter-device-connect/README.md), [Android](app-sdk/android-device-connect/README.md) and [Apple](app-sdk/apple-device-connect/README.md) connect examples | beta.28 |
| [Flutter recording app](end-to-end/recordings/clients/flutter/README.md) | beta.21 |
| All other device examples | beta.27 |

The [Android](end-to-end/recordings/clients/android-kotlin/README.md) and
[Apple](end-to-end/recordings/clients/apple-swift/README.md) recording readers use only
HTTP and no App SDK.

## Old example

The [React Native app](apps/react-native/README.md) and [backend](apps/backend/README.md)
in `apps/` are **retired**. Their way of pairing a device no longer works, and the backend
has no sign-in. Use [device binding](end-to-end/device-binding/README.md) instead.

## Change this repository

See [CONTRIBUTING.md](CONTRIBUTING.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## License

Bota's sample code uses the [MIT license](LICENSE). Dependencies and files in `vendor`
folders keep their own licenses.
