import 'package:bota_app_sdk/bota_app_sdk.dart';

/// Create after a serial-verified connection. Invalidate on account, project,
/// BLE connection, binding or selection changes, including same-serial reconnect.
final class DeviceTarget {
  DeviceTarget(this.client, this.device, this.isCurrent);
  final BotaDeviceClient client;
  final BotaConnectedDevice device;
  final bool Function() isCurrent;

  void check() {
    if (!isCurrent() ||
        device.serialNumber.trim().isEmpty ||
        device.connectionState != BotaConnectionState.connected) {
      throw StateError('Device session changed');
    }
  }
}

/// Capture the same immutable scope in both callbacks. verifyAccess must throw
/// unless live device pairing and server ownership/generation are confirmed.
/// persistIntent durably reserves one action and rejects unresolved duplicates.
final class BoundTarget {
  BoundTarget(
    this.target, {
    required this.deviceId,
    required this.generation,
    required this.verifyAccess,
    required this.persistIntent,
  });
  final DeviceTarget target;
  final String deviceId;
  final int generation;
  final Future<void> Function() verifyAccess;
  final Future<void> Function(String action, String id) persistIntent;

  Future<void> verify() async {
    target.check();
    if (!RegExp(r'^dev_[a-zA-Z0-9]+$').hasMatch(deviceId) ||
        generation <= 0 ||
        generation > 9007199254740991) {
      throw StateError('Invalid binding');
    }
    await verifyAccess();
    target.check();
  }

  Future<void> prepare(String action, String id) async {
    await verify();
    await persistIntent(action, id);
    target.check();
  }
}

/// Give this helper exclusive use of the client after an unexpected loss.
/// Await stop() before explicit disconnect or handing the client to another user.
final class AutoReconnect {
  AutoReconnect(this.devices, this.serial, this.stillWanted);
  final BotaDeviceManager devices;
  final String serial;
  final bool Function() stillWanted;
  bool _stopped = false;
  Future<BotaConnectedDevice?>? _pending;

  Future<BotaConnectedDevice?> onConnection(BotaConnectedDevice? latest) async {
    if (latest != null || _stopped || !stillWanted() || _pending != null) {
      return null;
    }
    if (serial.trim().isEmpty) throw StateError('Missing verified serial');
    try {
      return await (_pending = _recover());
    } finally {
      _pending = null;
    }
  }

  Future<BotaConnectedDevice?> _recover() async {
    for (var attempt = 0; ; attempt++) {
      if (_stopped || !stillWanted()) return null;
      final BotaConnectedDevice device;
      try {
        device = await devices.reconnect(serial);
      } on BotaSdkException catch (error) {
        if (!error.retryable || attempt == 2) rethrow;
        await Future<void>.delayed(Duration(seconds: 1 << attempt));
        continue;
      }
      if (_stopped ||
          !stillWanted() ||
          device.serialNumber != serial ||
          device.connectionState != BotaConnectionState.connected) {
        await devices.disconnect();
        return null;
      }
      return device;
    }
  }

  Future<void> stop() async {
    _stopped = true;
    await _pending;
  }
}

Future<BotaDeviceStatus> deviceStatus(DeviceTarget target) async {
  target.check();
  final status = await target.client.devices.readStatus();
  target.check();
  return status;
}

Future<void> requireIdle(DeviceTarget target) async {
  final status = await deviceStatus(target);
  if (status.state != BotaDeviceState.idle || status.flags.syncActive) {
    throw StateError('Wait for idle and reconcile active transfers');
  }
}

Stream<BotaWifiStatus> wifiStatus(DeviceTarget target) {
  target.check();
  return target.client.wifi.status(target.device).map((status) {
    target.check();
    return status;
  });
}

/// Call on a host heartbeat tick. Forward only the fields your server needs.
Future<void> heartbeat(
  BoundTarget bound,
  Future<void> Function(
    String deviceId,
    int generation,
    SdkClientContext context,
    int batteryLevel,
    String state,
  )
  send,
) async {
  await bound.verify();
  final target = bound.target;
  final status = await deviceStatus(target);
  target.check();
  final context = await target.client.clientPresence.nextReport(
    target.device.id,
  );
  target.check();
  if (context == null) throw StateError('No active SDK presence');
  await send(
    bound.deviceId,
    bound.generation,
    context,
    status.batteryLevel,
    status.state.name,
  );
  target.check();
}

/// Publish aggregate counts only. Never copy the free-form message to telemetry.
Stream<({int live, int backlog})> logCounts(DeviceTarget target) {
  target.check();
  var live = 0;
  var backlog = 0;
  return target.client.logs.stream(target.device).map((line) {
    target.check();
    if (line.isBacklog) {
      backlog++;
    } else {
      live++;
    }
    return (live: live, backlog: backlog);
  });
}
