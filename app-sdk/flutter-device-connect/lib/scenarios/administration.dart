import 'package:bota_app_sdk/bota_app_sdk.dart';

import 'connection.dart';

/// Register the dispatchers once before connecting. Keep privileged providers
/// scoped to the single active command and resolve authority on your server.
final class Administration {
  BotaFactoryResetGrantCallback? _grant;
  BotaFactoryResetResultCallback? _persist;

  BotaConfiguration configuration({
    BotaProvisioningMaterialCallback? pairing,
    BotaFirmwareCallback? firmware,
  }) => BotaConfiguration(
    callbacks: BotaApplicationCallbacks(
      provisioningMaterial: pairing,
      firmware: firmware,
      factoryResetGrant: (request) async {
        final grant = _grant;
        if (grant == null) throw StateError('No active reset');
        _grant = null;
        return grant(request);
      },
      persistFactoryResetResult: (request) async {
        final persist = _persist;
        if (persist == null) throw StateError('No matching reset journal');
        return persist(request);
      },
    ),
  );

  /// Only a new, explicitly approved reset. Never replay reset on lost replies.
  Future<BotaFactoryResetCompletion> reset(
    BoundTarget bound,
    BotaFactoryResetCommand command, {
    required bool confirmedEraseAll,
    required Future<List<int>> Function(BotaFactoryResetGrantRequest)
    issueGrant,
    required Future<void> Function(BotaFactoryResetResultRequest) storeResult,
  }) async {
    final target = bound.target;
    if (!confirmedEraseAll ||
        command.commandId.trim().isEmpty ||
        command.bindingGeneration != bound.generation) {
      throw StateError('Reset not approved for this binding');
    }
    await bound.prepare('factoryReset', command.commandId);
    await requireIdle(target);
    target.check();
    if (_persist != null) throw StateError('Busy');
    _grant = (input) async {
      target.check();
      if (input.serialNumber != target.device.serialNumber ||
          input.commandId != command.commandId ||
          input.bindingGeneration != bound.generation ||
          input.requestId.isEmpty ||
          input.nonce.length != 16) {
        throw StateError('Unexpected reset request');
      }
      final bytes = await issueGrant(input);
      target.check();
      if (bytes.isEmpty) throw StateError('Missing reset grant');
      return BotaFactoryResetGrant(requestId: input.requestId, grant: bytes);
    };
    final completion = await _withReceipt(
      command,
      storeResult,
      () => target.client.factoryReset.reset(target.device, command),
    );
    if (completion == null) throw StateError('Check reset journal');
    return completion;
  }

  /// The host checks the original owner, project, command and generation.
  /// Receipt recovery does not request another grant or send a second reset.
  Future<BotaFactoryResetCompletion?> resumeReceipt(
    DeviceTarget target,
    BotaFactoryResetCommand command, {
    required Future<void> Function(
      String serial,
      BotaFactoryResetCommand command,
    )
    verifyJournal,
    required Future<void> Function(BotaFactoryResetResultRequest) storeResult,
  }) async {
    target.check();
    if (command.commandId.trim().isEmpty || command.bindingGeneration <= 0) {
      throw StateError('Missing journaled command');
    }
    await verifyJournal(target.device.serialNumber, command);
    target.check();
    if (_persist != null) throw StateError('Busy');
    return _withReceipt(
      command,
      storeResult,
      () => target.client.factoryReset.resumePending(
        target.device,
        currentBindingGeneration: command.bindingGeneration,
      ),
    );
  }

  Future<BotaFactoryResetCompletion?> _withReceipt(
    BotaFactoryResetCommand command,
    Future<void> Function(BotaFactoryResetResultRequest) storeResult,
    Future<BotaFactoryResetCompletion?> Function() perform,
  ) async {
    _persist = (result) async {
      if (result.commandId != command.commandId ||
          result.bindingGeneration != command.bindingGeneration ||
          result.requestId.isEmpty) {
        throw StateError('Unexpected reset result');
      }
      // This journal is scoped to the original command even if the device rebooted.
      await storeResult(result);
      return BotaFactoryResetResultAcknowledgement(requestId: result.requestId);
    };
    try {
      final result = await perform();
      if (result == null) return null;
      if (result.commandId != command.commandId ||
          result.bindingGeneration != command.bindingGeneration) {
        throw StateError('Check reset journal');
      }
      return result;
    } finally {
      _grant = null;
      _persist = null;
    }
  }
}

/// beta.28 cannot send an opaque OTA grant. Use an authorized network
/// assignment instead. Host callbacks reverify owner, project and generation.
final class FirmwareAssignment {
  FirmwareAssignment._(
    this.id,
    this.releaseId,
    this.version,
    this.deviceId,
    this.generation,
    this.serial,
  );
  final String id, releaseId, version, deviceId, serial;
  final int generation;

  /// Supply the exact promoted release ID and version from the server catalog.
  /// The backend persists its assignment before replying. Never retry a lost POST.
  static Future<FirmwareAssignment> queue(
    BoundTarget bound, {
    required String releaseId,
    required String version,
    required Future<Map<String, dynamic>> Function(
      String deviceId,
      int generation,
      String releaseId,
    )
    assign,
  }) async {
    if (!RegExp(r'^fw_[A-Za-z0-9]+$').hasMatch(releaseId) ||
        version.trim().isEmpty) {
      throw StateError('Select a promoted release');
    }
    final target = bound.target;
    await bound.prepare('firmware', releaseId);
    final status = await deviceStatus(target);
    target.check();
    if (status.state != BotaDeviceState.idle ||
        status.flags.syncActive ||
        status.flags.lowBattery ||
        !(status.flags.wifiConnected || status.flags.lteConnected)) {
      throw StateError('Wait for idle, sufficient power and a network');
    }
    final row = await assign(bound.deviceId, bound.generation, releaseId);
    target.check();
    final id = row['id'];
    if (id is! String ||
        !RegExp(r'^ota_[A-Za-z0-9]+$').hasMatch(id) ||
        row['device_id'] != bound.deviceId ||
        row['firmware_release_id'] != releaseId ||
        row['status'] != 'pending') {
      throw StateError('Reconcile the assignment with the server');
    }
    await bound.persistIntent('assigned', id);
    target.check();
    return FirmwareAssignment._(
      id,
      releaseId,
      version,
      bound.deviceId,
      bound.generation,
      target.device.serialNumber,
    );
  }

  /// Stop auto reconnect and disconnect BLE first so the device can check in.
  /// Call on each bounded poll. Owner validity must outlive the BLE connection.
  Future<bool> reportedApplied({
    required bool Function() sameOwner,
    required Future<Map<String, dynamic>> Function(
      String deviceId,
      int generation,
    )
    latest,
  }) async {
    if (!sameOwner()) throw StateError('Owner changed');
    final reply = await latest(deviceId, generation);
    final row = reply['data'];
    if (!sameOwner() ||
        row is! Map ||
        row['id'] != id ||
        row['device_id'] != deviceId ||
        row['firmware_release_id'] != releaseId) {
      throw StateError('Missing or replaced assignment');
    }
    return switch (row['status']) {
      'pending' || 'delivered' => false,
      'applied' => true,
      _ => throw StateError('Review assignment status'),
    };
  }

  /// Call after the server reports applied and the app reconnects.
  Future<void> verifyVersion(BoundTarget reconnected) async {
    await reconnected.verify();
    reconnected.target.check();
    final device = reconnected.target.device;
    if (reconnected.deviceId != deviceId ||
        reconnected.generation != generation ||
        device.serialNumber != serial ||
        device.firmwareVersion != version) {
      throw StateError('Verify device assignment and firmware version');
    }
  }
}

/// Read, change one setting, preserve the rest and require a read-back.
Future<BotaConnectionSettings> setStreaming(
  BoundTarget bound,
  bool enabled,
) async {
  final target = bound.target;
  await bound.verify();
  target.check();
  final manager = target.client.provisioning;
  final old = await manager.readConnectionSettings(target.device);
  target.check();
  if (old.streamingEnabled == enabled) return old;
  if (target.device.deviceType.rawValue != null ||
      old.uploadNetworkPreference.any((type) => type.rawValue != null)) {
    throw StateError('Unsupported settings');
  }
  final next = BotaConnectionSettings(
    enabledConnections: old.enabledConnections,
    heartbeatEnabledConnections: old.heartbeatEnabledConnections,
    heartbeatUnknownMask: old.heartbeatUnknownMask,
    uploadNetworkPreference: old.uploadNetworkPreference,
    powerManagement: old.powerManagement,
    streamingEnabled: enabled,
    streamingFlushInterval: old.streamingFlushInterval,
  ).normalizedFor(target.device.deviceType);
  await bound.prepare('streaming', enabled.toString());
  target.check();
  await manager.writeConnectionSettings(target.device, next);
  target.check();
  final actual = await manager.readConnectionSettings(target.device);
  target.check();
  if (actual != next) throw StateError('Settings not confirmed');
  return actual;
}
