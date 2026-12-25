# Bind a device to a user

Pair a Bota device with one of your users: register it, bind it with an encrypted
credential, and unpair it again. Your backend keeps the Bota API key. The app never
sees the key and cannot read the credential it passes to the device.

- [app](app) — React Native app for Android and iOS. It finds the device, checks its
  serial number, pairs it and can unpair it.
- [backend](backend) — small Node.js server that keeps the API key and decides who gets
  the device.

## How it works

| Step | App | Backend | Bota API |
| --- | --- | --- | --- |
| 1 | Connect, then read the serial number and public key from the device | Register the device, or find it, and prepare the binding | [Register](https://docs.bota.dev/api-reference/devices/create), [List](https://docs.bota.dev/api-reference/devices/list), [Bind](https://docs.bota.dev/api-reference/devices/bind) |
| 2 | Pass the encrypted credential to the device with the App SDK and wait until the device has stored it | | |
| 3 | Report success | Confirm the same attempt | [Confirm](https://docs.bota.dev/api-reference/devices/confirm-binding) |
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

You need a Bota Pin or Note that is not paired with anyone, a phone, and Android Studio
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
accept a Bluetooth request.

A real iPhone cannot use `127.0.0.1`. Put the backend behind HTTPS and enter that address.

The app connects through the SDK's secure Bluetooth option, which stops if the link is not
encrypted. If you see an error about Bluetooth security support, update the device firmware.
The app uses `@bota.dev/react-native-app-sdk@2.0.0-beta.27`.

### If something goes wrong

| What happened | What to do |
| --- | --- |
| The device lost its connection while pairing | Connect and pair again. If it kept the unfinished credential, the app clears it with a grant from your backend. |
| "The backend did not answer" after the device was ready | Press **Finish pairing**. Nothing is cancelled, because the backend may have finished. |
| The app closed before it finished | Pair again. The unfinished pairing ends by itself. |
| "This device may hold recordings from someone else" | [Factory reset](https://docs.bota.dev/api-reference/devices/reset) the device, then pair again. |
| Unpairing stopped halfway | Connect and press **Unpair** again. |

## Backend routes

Every request needs `Authorization: Bearer <APP_ACCESS_TOKEN>`.

| Route | Body | Result |
| --- | --- | --- |
| `GET /api/devices?serial_number=` | | `state` is `available`, `yours` or `unavailable` |
| `POST /api/pairings` | `serial_number`, `model`, `pk_d`, `has_credential`, optional `firmware_version` | `pairing_id`, `credential_envelope`, `expires_at` |
| `POST /api/pairings/{id}/confirm` | | `state: "paired"` |
| `POST /api/pairings/{id}/abort` | | `cancelled`, or `paired` if the confirm had already worked |
| `POST /api/pairings/{id}/grant` | `nonce_d` | `grant_blob` to clear a credential left by an unfinished pairing |
| `POST /api/devices/{id}/grant` | `nonce_d` | `grant_blob` to unpair |
| `POST /api/devices/{id}/unpair` | | `state: "unpaired"` |

If an answer is lost, the error code is `outcome_unknown`. **Repeat the same step.**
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

The tests use a local fake Bota API and a fake device. They cover expired and replaced
attempts, lost answers, a restart, a device that did not store the credential, and devices
that belong to someone else. CI also builds the Android app and the iOS simulator app.

**Not tested yet:** the live API, a real device and a real iPhone.
