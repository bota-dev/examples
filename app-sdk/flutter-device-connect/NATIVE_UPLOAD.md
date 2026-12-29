# Install the Flutter upload authorizer

Use these registration hooks with the [matching local source build](README.md#optional-local-sdk-preview).
The published Flutter beta.28 does not contain them. Only apps using encrypted
v2 transfers need this native integration. A Flutter engine needs its own
authorizer. Without one the upload stops before the SDK starts transferring.

## What the host supplies

Authenticate the current user on your server and keep project keys there.
Your authorizer receives a `BotaFlutterUploadScope` with the exact device ID,
serial, binding generation, native catalog entry, operation UUID and
`localWifi` selection. Recheck the project and current ownership, the selected
recording UUID, generation, digest and size, and whether a competing transfer
is active. Throw on mismatch.

Return a `BotaFlutterUploadAuthorization` with the native v2 profile provider.
That provider receives the SDK's live recording, capability, checkpoint and
nonce reader. It returns the exact `EncryptedUploadV2Material` for that
selection, including native staging and finalization callbacks. For local Wi-Fi
also provide the control-grant callback. Forward its request JSON to the
authenticated backend for the local Wi-Fi action (permission bit `0x08`) and
return its response JSON unchanged. Use the matching native SDK and Rust
build. Keep those
values, ciphertext files, signed authorizations, manifests and receipts native.
The example binding backend supplies neither upload service.

### Marked recordings

Use the normal upload authorizer with BLE retained. If
`scope.recording.markersRequired` is true, your native material must include
the marker-enabled authorization and `submitMarkers`. Submit the exact ordered
marker documents and completion evidence to the authorized upload session.
Verify the service's acknowledgement before returning. Keep markers native,
even for an empty set. Never strip the marker flag or retry through handover.

### Offline handover

Add the optional `delivery` callback below only for an ordinary managed BATCH.
The SDK checks firmware support. The authenticated backend must support
`offline_delivery_v1`. This path needs a durable native host journal in addition
to the [Dart operation index](scripts/local_delivery.dart.in).

1. On start, `BotaFlutterDeliveryScope.selection` contains the fresh catalog
   entry. Reserve the operation UUID for this exact project, account, serial,
   device ID, binding generation and capture before issuing any authority.
   Preserve the entry, owner revision, upload session, original accepted
   material and operation in protected native storage. Fail on conflicting
   ownership, a changed capture, a marked entry or an uncertain earlier write.
2. On resume and confirm, `selection` is absent. Resolve the original recording
   through the authenticated journal. Reject an unknown operation or stale
   account. Never create another upload. Pending confirmation can hide the
   recording from a new catalog. Supply fresh context and receipt callbacks.
3. Return `BotaFlutterDeliveryAuthorization(handover, recording, provider)`.
   Construct `LocalWiFiHandover` with the same stable opaque `scope` for
   every invocation, excluding credentials. Its synchronous `isCurrent`
   checks authority without relying on a Bluetooth connection. The SDK owns
   hotspot admission, Bluetooth release, encrypted files and durable evidence.
4. The native `grant` callback receives JSON. Route a request containing
   `handover_version` to the authorized device's `handover-grant` endpoint.
   Otherwise use its `control-grant` endpoint. Return the matching JSON.
   The `request` callback receives method, path relative to the authorized
   upload-session collection, optional JSON, optional ciphertext and headers.
   Validate the exact session and path, consume the bytes before returning,
   then return the successful response JSON. Reject redirects or failures.
   Never send these callback arguments through Dart.
5. The optional native `onState` observer receives `pending` and `active`.
   Do not disconnect manually. Preserve the owner when BLE disappears. Remove
   the callbacks only after cancellation and cleanup on account changes.

## Android engine

In [MainActivity](android/app/src/main/kotlin/dev/bota/examples/bota_connect/MainActivity.kt),
after `super.configureFlutterEngine(flutterEngine)`, install your host's provider
on the registered plugin. This helper accepts your authenticated implementation.
Use the returned cleanup closure before detaching the engine.

```kotlin
import dev.bota.sdk.EncryptedUploadV2ProfileProvider
import dev.bota.sdk.EncryptedUploadV2Recording
import dev.bota.sdk.LocalWiFiHandover
import dev.bota.sdk.flutter.BotaFlutterDeliveryAuthorization
import dev.bota.sdk.flutter.BotaFlutterDeliveryAuthorizer
import dev.bota.sdk.flutter.BotaFlutterDeliveryScope
import dev.bota.sdk.flutter.BotaFlutterSdkPlugin
import dev.bota.sdk.flutter.BotaFlutterUploadAuthorization
import dev.bota.sdk.flutter.BotaFlutterUploadAuthorizer
import dev.bota.sdk.flutter.BotaFlutterUploadScope
import io.flutter.embedding.engine.FlutterEngine

// Pass this function's result as delivery. The application implements both
// callbacks using its authenticated journal and session-specific HTTP client.
fun deliveryAuthorizer(
    reserveOrRestore: suspend (BotaFlutterDeliveryScope) ->
        Pair<EncryptedUploadV2Recording, EncryptedUploadV2ProfileProvider>,
    callbacks: (BotaFlutterDeliveryScope) -> LocalWiFiHandover,
) = BotaFlutterDeliveryAuthorizer { request ->
    val (original, provider) = reserveOrRestore(request)
    check(!original.markersRequired)
    BotaFlutterDeliveryAuthorization(callbacks(request), original, provider)
}

fun installUploads(
    engine: FlutterEngine,
    authorize: suspend (BotaFlutterUploadScope) -> EncryptedUploadV2ProfileProvider,
    localGrant: suspend (BotaFlutterUploadScope, String) -> String,
    delivery: BotaFlutterDeliveryAuthorizer? = null,
): () -> Unit {
    val plugin = checkNotNull(
        engine.plugins.get(BotaFlutterSdkPlugin::class.java) as? BotaFlutterSdkPlugin
    )
    val authorizer = BotaFlutterUploadAuthorizer { scope ->
        val profile = authorize(scope)
        val control: (suspend (String) -> String)? =
            if (scope.localWifi) ({ request -> localGrant(scope, request) }) else null
        BotaFlutterUploadAuthorization(profile, control)
    }
    plugin.uploadAuthorizer = authorizer
    plugin.deliveryAuthorizer = delivery
    return {
        if (delivery != null && plugin.deliveryAuthorizer === delivery) plugin.deliveryAuthorizer = null
        if (plugin.uploadAuthorizer === authorizer) plugin.uploadAuthorizer = null
    }
}
```

For local transfer use Android 10 or later. Declare Internet, Wi-Fi state,
network state and change permissions. Request Nearby Wi-Fi Devices on Android
13+ for a modern target, or fine location where required. Keep the app in
the foreground for the system network prompt.

## iOS engine

In [AppDelegate](ios/Runner/AppDelegate.swift), call this helper with
`engineBridge.pluginRegistry` after `GeneratedPluginRegistrant.register`.
Keep the returned cleanup closure with the owning engine.

```swift
import Foundation
import Flutter
import BotaAppSDK
import bota_app_sdk

// Pass this function's result as delivery. Preserve the same native journal
// and scope across Flutter engine recreation.
func deliveryAuthorizer(
  reserveOrRestore: @escaping @Sendable (BotaFlutterDeliveryScope) async throws
      -> (EncryptedUploadV2Recording, EncryptedUploadV2ProfileProvider),
  callbacks: @escaping @Sendable (BotaFlutterDeliveryScope) -> LocalWiFiHandover
) -> BotaFlutterDeliveryAuthorizer {
  { request in
    let (original, provider) = try await reserveOrRestore(request)
    guard !original.markersRequired else { throw CocoaError(.featureUnsupported) }
    return BotaFlutterDeliveryAuthorization(
      handover: callbacks(request), recording: original, provider: provider)
  }
}

@MainActor
func installUploads(
  registry: FlutterPluginRegistry,
  authorize: @escaping @Sendable (BotaFlutterUploadScope) async throws
      -> EncryptedUploadV2ProfileProvider,
  localGrant: @escaping @Sendable (BotaFlutterUploadScope, Data) async throws -> Data,
  delivery: BotaFlutterDeliveryAuthorizer? = nil
) throws -> @MainActor () -> Void {
  guard let plugin = registry.valuePublished(byPlugin: "BotaFlutterSdkPlugin")
      as? BotaFlutterSdkPlugin else {
    throw CocoaError(.featureUnsupported)
  }
  plugin.uploadAuthorizer = { scope in
    let profile = try await authorize(scope)
    if scope.localWifi {
      return BotaFlutterUploadAuthorization(provider: profile) { request in
        try await localGrant(scope, request)
      }
    }
    return BotaFlutterUploadAuthorization(provider: profile)
  }
  plugin.deliveryAuthorizer = delivery
  return { [weak plugin] in
    plugin?.deliveryAuthorizer = nil
    plugin?.uploadAuthorizer = nil
  }
}
```

For local transfer enable Hotspot Configuration for the signed app and supply
a Local Network usage description. Keep BLE connected and the app visible.

## Start and stop

For retained BLE call [syncEncrypted](scripts/current_sdk.dart.in#L195) with one selected entry
and an operation UUID reserved in your durable journal. A successful return
means the native workflow completed its receipt and confirmation path. Refresh
the catalog. Never confirm a second time or fall back automatically.

For offline delivery use [LocalDelivery](scripts/local_delivery.dart.in)
with the same private operation index after restart. Only `confirmed`
completes the receipt and confirmation path. Keep the index and protected
host journal after all other outcomes.

On cancellation or account change, invalidate the owner, stop new requests,
await `client.recordings.cancelCurrentOperation()` and drain the pending
transfer. Reconcile an uncertain confirmation with the same journal. Invoke
the cleanup closure before registering another account. Await disconnection
and client destruction before replacing the engine. A failed cleanup blocks
reuse.
