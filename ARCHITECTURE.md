# Architecture

These examples teach the public Bota API and App SDK. Everything needed to run them is in
this repository or in public packages.

```text
phone app or web page ── your sign-in ──► your backend ── API key ──► Bota API
        │                                      ▲
        └── App SDK over Bluetooth             └── signed events (webhooks) from Bota
                    │
               Bota device
```

- **Backend.** It holds the API key, knows the signed-in user and checks that a recording
  or device belongs to this user before it returns or changes anything.
- **App.** It never sees the API key. It talks to a device only through the published App SDK.
- **Device.** An app identifies it by the serial number that the SDK reads from it, not by its
  Bluetooth name.

## Folders

| Folder | What is in it |
| --- | --- |
| `api/` | One API task per folder, in Node.js or Python. Each installs on its own. |
| `app-sdk/` | One device task per folder for web, React Native, Flutter, Android and Apple. No backend needed. |
| `end-to-end/device-binding/` | Phone app and backend that pair a device with a user. |
| `end-to-end/recording-control/` | Backend, web page and Apple Watch app that start and stop a recording. |
| `end-to-end/recordings/` | Shared backend features and the mobile recording apps. |
| `end-to-end/web-reference/` | Web recording app and its server. |
| `end-to-end/react-native-recording-sync/` | Mobile backend for the recording apps. |
| `apps/` | Retired example. It stays until the device binding example has passed its test with a real device. |
| `vendor/` | Patched build tools. See [Dependency security](DEPENDENCY_SECURITY.md). |

## Recording apps

Web, React Native and Flutter offer the same basics: import audio, play it, read the
transcript and summary, and ask questions. The Android (Kotlin) and Apple (Swift) readers only
read recordings and existing results.

All of them can use one [combined server](end-to-end/recordings/README.md). The web app signs
in with a cookie and the mobile apps with a token. The server accepts one of the two, never
both in one request.

The server saves what it is about to do before it sends a request that could cost money or
change data. After a crash or a lost answer it looks up the saved request instead of
sending it again. These files are called **journals**; there are three:

| Journal | What it remembers |
| --- | --- |
| Web | Uploads, processing and questions from the web app |
| Mobile | Processing and questions from the mobile apps |
| Device upload | Recordings that a phone copies from a device |

Do not merge, move or delete journals to get past an error. The backend address is part of a
saved device upload, so keep the address as well. The safeguards work inside one server
process. They do not coordinate several servers.

A recording may be deleted from a device only after Bota has confirmed the upload in the way
that the SDK checks. An uploaded file or a finished transcript is not enough.

## More detail

- [Rules for changing the integration code](docs/example-contracts.md)
- [Web app](end-to-end/web-reference/ARCHITECTURE.md)
- [Mobile apps and device sync](end-to-end/react-native-recording-sync/ARCHITECTURE.md)
- [Shared backend](end-to-end/recordings/ARCHITECTURE.md)
