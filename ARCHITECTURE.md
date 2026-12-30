# Architecture

These examples teach the public Bota API and App SDK. Default builds use public packages.
Optional Wi-Fi previews require a matching local SDK checkout.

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
| `app-sdk/` | Connection demos and [mobile scenarios](README.md#mobile-sdk) by language. The default connection screens run without a backend. |
| `end-to-end/device-binding/` | Phone app and backend for pairing, signed project country delivery and secure Wi-Fi setup. |
| `end-to-end/recording-control/` | Backend, web page and Apple Watch app that start and stop a recording. |
| `end-to-end/recordings/` | Shared backend features and the mobile recording apps. |
| `end-to-end/web-reference/` | Web recording app and its server. |
| `end-to-end/react-native-recording-sync/` | Mobile backend for the recording apps. |
| `apps/` | Retired example. It stays until the device binding example has passed its test with a real device. |
| `vendor/` | Patched build tools. See [Dependency security](DEPENDENCY_SECURITY.md). |

## Mobile scenarios

Each mobile connection folder keeps its existing build, source, tests and a
`SCENARIOS.md` guide. The homepage links to each language once. Inside a guide,
a task index links to local headings. Links to the other languages belong in
the appendix. The `scenario_reference` field in [examples.json](examples.json) locates each
guide. Keep the language links and any capability limits in sync with the source.

The guides link to the [binding flow](end-to-end/device-binding/README.md) for the
server contract and to the app that implements a complete flow when available.
A host integrating individual functions owns sign-in, authorization, user consent
and durable recovery. The SDK owns Bluetooth, transfer and receipt handling.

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
