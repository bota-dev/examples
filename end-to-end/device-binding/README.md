# Bind a device to a user

Pair a Bota device with a user, deliver the signed project country and set up
Wi-Fi. The backend keeps the Bota API key. The phone passes an encrypted
credential to the device without reading its contents. If you already have
a pairing, go straight to [Wi-Fi setup](#wi-fi-setup).

- [app](app) — React Native app for Android and iOS. It finds the device, checks its
  serial number, pairs it and manages Wi-Fi over Bluetooth.
- [backend](backend) — small Node.js server that keeps the API key and decides who gets
  the device.

## How it works

| Step | App | Backend | Bota API |
| --- | --- | --- | --- |
| 1 | Connect, then read the serial number and public key from the device | Register the device, or find it, and prepare the binding | [Register](https://docs.bota.dev/api-reference/devices/create), [List](https://docs.bota.dev/api-reference/devices/list), [Bind](https://docs.bota.dev/api-reference/devices/bind) |
| 2 | Pass the encrypted credential to the device with the App SDK and wait until the device has stored it | | |
| 3 | Report success | Confirm the same attempt | [Confirm](https://docs.bota.dev/api-reference/devices/confirm-binding) |
| 4 | Pass the confirmation to the Wi-Fi session. Wait for the device to apply the signed project country | Pass through only the scoped country fields | [Heartbeat](https://docs.bota.dev/api-reference/devices/heartbeat) |
| 5 | Read the Wi-Fi version and nonce, then submit credentials through the SDK | Request a fresh grant for this user and device | [Wi-Fi v2/v3](https://github.com/bota-dev/app-sdk/blob/v2.0.0-beta.28/protocol/wifi-config-v2.md#authority-and-capability) |
| If step 2 fails | Report the failure | Cancel the attempt | [Abort](https://docs.bota.dev/api-reference/devices/abort-binding) |
| Unpair | Ask the device to clear its pairing, then report success | Issue the grant the device needs, then unbind | [Deprovision grant](https://docs.bota.dev/api-reference/devices/deprovision-grant), [Unbind](https://docs.bota.dev/api-reference/devices/unbind) |

The user owns the device only after step 3. A prepared binding ends after 10 minutes.
Unpairing keeps the recordings and is **not** a factory reset.

## Run the backend

You need Node.js **22.23.2 or newer**, a test project, an existing
[end user](https://docs.bota.dev/api-reference/end-users/create) and an API key.
A restricted key needs `devices:read` and `devices:write`; see
[Authentication](https://docs.bota.dev/authentication). There is nothing to install.

```sh
cd end-to-end/device-binding/backend
cp .env.example .env   # then fill in the values
npm start
```

It listens on `http://127.0.0.1:8788`.

## Run the app

You need a Bota Pin or Note, a phone and Android Studio
with JDK 17, or a Mac with Xcode. Android 8 or iOS 16.4 is the minimum. Expo Go does not
work, because the app includes the Bota SDK's native code.

```sh
cd end-to-end/device-binding/app
npm ci
adb reverse tcp:8788 tcp:8788   # Android phone on USB: reach the backend on your computer
npm run android                 # or: npm run ios
```

In the app, enter the backend address, your `APP_ACCESS_TOKEN` and the serial number
printed on the device. Then **Search**, **Connect** and **Pair**. Your phone may ask you to
accept a Bluetooth request. For a device already paired with the configured user,
skip **Pair** and open the Wi-Fi controls. Keep the current pairing.

A real iPhone cannot use `127.0.0.1`. Put the backend behind HTTPS and enter that address.

The app connects through the SDK's secure Bluetooth option, which stops if the link is not
encrypted. If you see an error about Bluetooth security support, update the device firmware.
The app uses `@bota.dev/react-native-app-sdk@2.0.0-beta.28`.

## Wi-Fi setup

Start with [wifi.ts](app/wifi.ts) and [binding.mjs](backend/binding.mjs). Set the
country in your Bota project to the device's deployment country. Use a test network
and firmware that supports signed country configuration and secure Wi-Fi v2 or v3.
The phone needs internet access to the backend and a protected Bluetooth link to the
device. Close other apps that hold the device.

1. **Connect to your device.** The app automatically checks the project country
   after confirmation or reconnect. Look for the two-letter code and revision
   marked **applied**. No country selection or separate sync action is needed.
2. **Scan Wi-Fi** on the device, or type the exact network name. Enter the password
   and tap **Join Wi-Fi**. For an open network leave the password blank. To reuse
   stored credentials tap **Reconnect** on a saved scan result. The example checks
   the project country again before each scan and join.
3. **Read Wi-Fi status** until the device reports `connected` to the intended network.
   A write receipt alone does not establish network access. If the outcome is unknown,
   check status before initiating another operation.
4. **Saved networks** asks the firmware for a fresh list. Forget only a removable
   personal profile from that list. **Disconnect Wi-Fi** keeps saved profiles.
   **Disconnect Bluetooth** releases the phone connection and keeps the binding.

### Integrate the session

The [phone app](app/App.tsx) creates a session after checking ownership. Keep
one per authenticated binding and Bluetooth connection. Give the session your
[authenticated backend](app/backend.ts) and a callback that detects a retired
account or connection. Close it on disconnect, sign-out or a binding change.

```ts
const setup = wifiFor(devices, backend, connected, owner, onApplied, isCurrent, setupSession);
if (confirmation) await setup.onBound(confirmation);
else await setup.onReconnect();

// From a later button press, with or without an earlier scan
await setup.connect({ ssid, password });
const observed = await setup.status();
```

[The runtime adapter](app/bota.ts) selects the SDK session when available.
The pinned beta.28 package uses the [compatibility implementation](app/legacyWifi.ts)
with individual SDK controls. The session API is a local preview. Its
implementation can be exercised against a packed SDK in the backend tests.
There is no retry through the compatibility implementation if a session fails.

- [Pairing](app/pairing.ts) sends the observed firmware version. The server
  includes `country_protocol_version: 1` on bind. Confirmation can supply a
  newer signed `country_config` than the earlier preview.
- The session delivers that document or requests one from the server through
  a forced heartbeat. After a reconnect or lost response keep the binding.
  The SDK can scan offline if the device allows it. Both direct entry and
  saved credentials require fresh device confirmation before authorization.
- The server receives only an actual device result. A timeout leaves the
  outcome unknown. Keep request IDs and revisions as decimal strings.
- The authenticated backend verifies the user and current generation before
  issuing a one-shot grant. Network names, passwords and saved profile
  references stay on the phone and device. Never log or save the grant,
  its key or the country document.

### If the country is missing

| Observation | Where to check |
| --- | --- |
| No document in the confirm response | Verify the bind request included the observed firmware version and country opt-in. Request a forced heartbeat for the confirmed binding. |
| Heartbeat returns a stale binding or no usable document | Verify the active user, device ID, generation and project settings on the backend. Stop on a binding change. A join always needs a fresh matching result. |
| The phone has a document but no device result | Check the secure runtime, encrypted Bluetooth link, ATT MTU of at least 67 and firmware support for signed blob kind 8. A Bluetooth write alone cannot confirm application. |
| Device rejects a revision | Preserve the numeric result. Check firmware support and the project's deployment country. Keep the current pairing. |
| Country applied but the device did not connect | Read Wi-Fi status. Check the provisioning version, grant expiry and reported password error separately. |

### Other mobile SDKs

The published beta.28 [Kotlin](../../app-sdk/android-device-connect/README.md),
[Swift](../../app-sdk/apple-device-connect/README.md) and
[Flutter](../../app-sdk/flutter-device-connect/README.md) examples read status and
scan on a configured device. Their guides include optional local previews of
automatic setup against the same backend. Start with a verified existing
binding. Close the other app's Bluetooth connection before switching apps.

### If something goes wrong

| What happened | What to do |
| --- | --- |
| The device lost its connection while pairing | Connect and pair again. If it kept the unfinished credential, the app clears it with a grant from your backend. |
| "The backend did not answer" after the device was ready | Press **Finish pairing**. Nothing is cancelled, because the backend may have finished. |
| The app closed before it finished | Pair again. The unfinished pairing ends by itself. |
| "This device may hold recordings from someone else" | [Factory reset](https://docs.bota.dev/api-reference/devices/reset) the device, then pair again. |
| Country missing after confirmation | Check the observed firmware, binding generation and the heartbeat response. Reconnect or try setup again without rebinding. |
| Country rejected or unsupported | Check the device result, firmware support and protected link. Finish any transfer before retrying. |
| Join failed or the answer was lost | Read status. On a new attempt, get a new nonce and grant. Never downgrade versions. |
| Unpairing stopped halfway | Connect and press **Unpair** again. |

## Backend routes

Every request needs `Authorization: Bearer <APP_ACCESS_TOKEN>`.

| Route | Body | Result |
| --- | --- | --- |
| `GET /api/devices?serial_number=` | | `state` is `available`, `yours` or `unavailable`. Only the owner receives the ID and generation |
| `POST /api/pairings` | `serial_number`, `model`, `pk_d`, `has_credential`, optional `firmware_version` | `pairing_id`, `credential_envelope`, `expires_at` |
| `POST /api/pairings/{id}/confirm` | | `state: "paired"`, `device_id`, `binding_generation`, optional `country_config` |
| `POST /api/pairings/{id}/abort` | | `cancelled`, or `paired` if the confirm had already worked |
| `POST /api/pairings/{id}/grant` | `nonce_d` | `grant_blob` to clear a credential left by an unfinished pairing |
| `POST /api/devices/{id}/grant` | `nonce_d` | `grant_blob` to unpair |
| `POST /api/devices/{id}/country-sync` | `binding_generation`, `firmware_version`, `force: true` to fetch or `state` to report | `country_sync_result`, optional `country_config` |
| `POST /api/devices/{id}/wifi-config/grant` | `binding_generation`, `protocol_version`, `auth_nonce` and `action` | One-use authorization for `set`, `disconnect`, `list_saved` or `forget` |
| `POST /api/devices/{id}/unpair` | | `state: "unpaired"` |

If a pairing answer is lost, retry the same pairing step. Never replay a Wi-Fi write.
A repeated confirm does not bind twice, and a new pairing replaces an unfinished one.
The backend saves each attempt in SQLite, so a restart does not lose a pairing. It
does not save the credential.

## Before you use it in your product

- **Replace the sign-in.** This example has one shared app token and one fixed end user.
  Take the end user from your own signed-in user, never from the request.
- **Unpairing keeps the recordings on the device.** Factory reset a device before you give
  it to another person. The backend refuses to clear a pairing it did not create for the
  same user, but it cannot see recordings left on a device that is already unpaired.
- **Run it behind HTTPS.** This server listens only on your own computer.
- **Projects with factory verification** need a proof this example does not collect.
  See `factory_proof` in [Bind Device](https://docs.bota.dev/api-reference/devices/bind).
- The database belongs to one running backend. With several servers, use your own database
  and a lock per device.

Copy [binding.mjs](backend/binding.mjs) for the API calls, [server.mjs](backend/server.mjs)
for the routes, [bota.ts](app/bota.ts) for the SDK setup and [pairing.ts](app/pairing.ts)
for the steps in the app.

## Checks

```sh
cd end-to-end/device-binding/backend
npm run check
npm test

cd ../app
npm run typecheck
npm test
npm run export
npm run export:ios
```

One test runs the phone modules against the local HTTP server and SQLite,
with a simulated Bota API and device. It checks that neither server receives the
network name or password and that a device rejection blocks the grant and join.
The pinned compatibility flow also blocks scanning on refusal. To exercise the
same test against a local SDK archive, extract it and set
`BOTA_SDK_CANDIDATE_PACKAGE_JSON` to its absolute `package/package.json` path.
From `backend`, run `NODE_PATH=../app/node_modules npm test` after installing
the phone dependencies. This changes no package pins.
The other tests use the same offline approach. They cover expired and replaced
attempts, lost answers, a restart, a device that did not store the credential, and devices
that belong to someone else. CI also builds the Android app and the iOS simulator app.

**Tested:** mocked pairing, country delivery and Wi-Fi operations, local backend tests,
type checking, Android/iOS bundle exports and an arm64 Android debug build. The live API, physical Bluetooth,
firmware application and network association still need a device test.
