import 'dart:async';
import 'dart:convert';

import 'package:bota_app_sdk/bota_app_sdk.dart';
// The SDK exposes forTesting with this platform boundary.
// ignore: implementation_imports
import 'package:bota_app_sdk/src/platform.dart';
import 'package:bota_connect/scenarios/administration.dart';
import 'package:bota_connect/scenarios/binding.dart';
import 'package:bota_connect/scenarios/connection.dart';
import 'package:bota_connect/scenarios/recordings.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late FakePlatform host;
  late BotaDeviceClient client;
  late DeviceTarget target;
  late BoundTarget bound;
  bool current = true;

  setUp(() {
    current = true;
    host = FakePlatform();
    client = BotaDeviceClient.forTesting(host);
    target = DeviceTarget(client, device, () => current);
    bound = BoundTarget(
      target,
      deviceId: 'dev_example',
      generation: 7,
      verifyAccess: () async {
        host.calls.add('authorize');
      },
      persistIntent: (action, id) async {
        host.calls.add('save $action $id');
      },
    );
  });

  test(
    'reconnect runs only on unexpected loss and verifies the serial',
    () async {
      final recovery = AutoReconnect(
        client.devices,
        device.serialNumber,
        () => current,
      );
      expect(await recovery.onConnection(device), isNull);
      expect(
        (await recovery.onConnection(null))?.serialNumber,
        device.serialNumber,
      );
      await recovery.stop();
      expect(await recovery.onConnection(null), isNull);
      expect(host.calls, ['reconnect ${device.serialNumber}']);
    },
  );

  test('late results cannot publish to a new account', () async {
    final pending = deviceStatus(target);
    current = false;
    await expectLater(pending, throwsStateError);
  });

  test(
    'stopping a single pending reconnect discards its late result',
    () async {
      host.waitForReconnect = Completer<void>();
      final recovery = AutoReconnect(
        client.devices,
        device.serialNumber,
        () => current,
      );
      final first = recovery.onConnection(null);
      expect(await recovery.onConnection(null), isNull);
      final stopped = recovery.stop();
      host.waitForReconnect!.complete();
      await stopped;
      expect(await first, isNull);
      expect(host.calls, ['reconnect ${device.serialNumber}', 'disconnect']);
    },
  );

  test('Wi-Fi monitor cancels and diagnostics omit messages', () async {
    expect((await wifiStatus(target).first).state, BotaWifiState.connected);
    expect(host.calls, ['wifi canceled']);
    expect(await logCounts(target).toList(), [
      (live: 0, backlog: 1),
      (live: 1, backlog: 1),
    ]);
  });

  test('heartbeat sends only current SDK presence and status', () async {
    await heartbeat(bound, (id, generation, context, battery, state) async {
      expect(
        [id, generation, context.sequence, battery, state],
        ['dev_example', 7, 1, 90, 'idle'],
      );
      host.calls.add('send');
    });
    expect(host.calls, ['authorize', 'status', 'presence local', 'send']);
    host.presence = null;
    await expectLater(
      heartbeat(bound, (_, _, _, _, _) async => fail('missing presence')),
      throwsStateError,
    );
  });

  final pairing = Pairing();
  final admin = Administration();
  Future<void> configure() => client.configure(
    admin.configuration(pairing: pairing.provisioningMaterial),
  );
  Future<void> save(String step, String? id) async {
    host.calls.add(step);
  }

  const id = '00000000-0000-4000-8000-000000000001';
  Future<Map<String, dynamic>> request(
    String method,
    String path,
    Map<String, Object>? body,
  ) async {
    host.calls.add('$method $path');
    return switch (path) {
      '/api/devices?serial_number=EXAMPLE0001' =>
        host.owned
            ? {
                'state': 'yours',
                'device_id': 'dev_example',
                'binding_generation': host.generation,
              }
            : {'state': 'available', 'device_id': null},
      '/api/pairings' => () {
        expect(body!['has_credential'], isFalse);
        expect(body['model'], 'bota_pin');
        expect(body['pk_d'], '0a' * 64);
        return {
          'pairing_id': id,
          'credential_envelope': base64Url.encode(List.filled(231, 1)),
          'expires_at': '2099-01-01T00:00:00Z',
        };
      }(),
      '/api/pairings/$id/confirm' => {
        'state': 'paired',
        'device_id': 'dev_example',
        'binding_generation': 7,
      },
      '/api/pairings/$id/abort' => {'state': 'cancelled'},
      '/api/devices/dev_example/grant' => () {
        expect(body!['nonce_d'], '0b' * 16);
        return {'grant_blob': 'fixture'};
      }(),
      '/api/devices/dev_example/unpair' => {'state': 'unpaired'},
      _ => fail('unexpected route'),
    };
  }

  test(
    'provision only protected material and confirm after device acceptance',
    () async {
      await configure();
      final result = await pairing.bind(
        target,
        request,
        readHasCredential: () async => false,
        save: save,
      );
      expect(result['binding_generation'], 7);
      expect(host.calls, [
        'GET /api/devices?serial_number=EXAMPLE0001',
        'prepare',
        'POST /api/pairings',
        'prepared',
        'provision',
        'deviceAccepted',
        'POST /api/pairings/$id/confirm',
      ]);
      await expectLater(
        pairing.provisioningMaterial(host.materialRequest),
        throwsStateError,
      );
    },
  );

  test(
    'an existing credential prevents prepare even if snapshot is false',
    () async {
      await configure();
      await expectLater(
        pairing.bind(
          target,
          request,
          readHasCredential: () async => true,
          save: save,
        ),
        throwsStateError,
      );
      expect(host.calls, ['GET /api/devices?serial_number=EXAMPLE0001']);
    },
  );

  test('only definitive protocol refusal aborts a prepared pairing', () async {
    await configure();
    host.refusal = const BotaSdkException(
      code: BotaErrorCode.protocolRejected,
      operation: BotaOperation.provision,
      retryable: false,
      detail: 'fixture',
    );
    await expectLater(
      pairing.bind(
        target,
        request,
        readHasCredential: () async => false,
        save: save,
      ),
      throwsA(isA<BotaSdkException>()),
    );
    expect(host.calls.last, 'POST /api/pairings/$id/abort');
    host.refusal = TimeoutException('unknown outcome');
    await expectLater(
      pairing.bind(
        target,
        request,
        readHasCredential: () async => false,
        save: save,
      ),
      throwsA(isA<TimeoutException>()),
    );
    expect(host.calls.last, 'provision');
  });

  test(
    'device clear must precede cloud unpair and never triggers reset',
    () async {
      host.owned = true;
      await unbind(
        bound,
        request,
        userConfirmed: true,
        readNonce: () async => List.filled(16, 11),
      );
      expect(
        host.calls,
        containsAllInOrder([
          'POST /api/devices/dev_example/grant',
          'deprovision',
          'GET /api/devices?serial_number=EXAMPLE0001',
          'POST /api/devices/dev_example/unpair',
        ]),
      );
      expect(host.calls, isNot(contains('reset')));
    },
  );

  test('new owner generation blocks deprovision before nonce', () async {
    host.owned = true;
    host.generation++;
    await expectLater(
      unbind(
        bound,
        request,
        userConfirmed: true,
        readNonce: () async => fail('stale grant'),
      ),
      throwsStateError,
    );
    expect(host.calls, isNot(contains('deprovision')));
  });

  const reset = BotaFactoryResetCommand(
    commandId: 'command',
    bindingGeneration: 7,
  );
  test(
    'reset journals result before acknowledgment and retires callback',
    () async {
      await configure();
      final completed = await admin.reset(
        bound,
        reset,
        confirmedEraseAll: true,
        issueGrant: (input) async {
          host.calls.add('issue');
          return [1];
        },
        storeResult: (result) async {
          host.calls.add('durable');
        },
      );
      expect(completed.commandId, reset.commandId);
      expect(
        host.calls,
        containsAllInOrder([
          'save factoryReset command',
          'issue',
          'reset',
          'durable',
          'ack',
        ]),
      );
      await expectLater(
        host.callbacks.persistFactoryResetResult!(host.resetResult),
        throwsStateError,
      );
    },
  );

  test(
    'reset refuses changed generation and failed result storage cannot ACK',
    () async {
      await configure();
      Future<BotaFactoryResetCompletion> run(BotaFactoryResetCommand command) =>
          admin.reset(
            bound,
            command,
            confirmedEraseAll: true,
            issueGrant: (_) async => [1],
            storeResult: (_) async => throw StateError('storage unavailable'),
          );
      await expectLater(
        run(
          const BotaFactoryResetCommand(
            commandId: 'command',
            bindingGeneration: 6,
          ),
        ),
        throwsStateError,
      );
      expect(host.calls, isEmpty);
      await expectLater(run(reset), throwsStateError);
      expect(host.calls.last, 'reset');
    },
  );

  test('receipt recovery never obtains a grant or reissues reset', () async {
    await configure();
    final completion = await admin.resumeReceipt(
      target,
      reset,
      verifyJournal: (serial, command) async {
        expect(serial, device.serialNumber);
        expect(command, reset);
        host.calls.add('journal');
      },
      storeResult: (_) async {
        host.calls.add('durable');
      },
    );
    expect(completion?.commandId, reset.commandId);
    expect(host.calls, ['journal', 'resume', 'durable']);
  });

  const assignment = {
    'id': 'ota_example',
    'device_id': 'dev_example',
    'firmware_release_id': 'fw_example',
    'status': 'pending',
  };
  Future<FirmwareAssignment> queue(String version) => FirmwareAssignment.queue(
    bound,
    releaseId: 'fw_example',
    version: version,
    assign: (deviceId, generation, release) async {
      expect([deviceId, generation, release], ['dev_example', 7, 'fw_example']);
      host.calls.add('assign');
      return assignment;
    },
  );
  test(
    'network OTA waits for exact assignment and verifies reconnected version',
    () async {
      final delivery = await queue(device.firmwareVersion);
      expect(
        host.calls,
        containsAllInOrder([
          'save firmware fw_example',
          'status',
          'assign',
          'save assigned ota_example',
        ]),
      );
      await client.devices.disconnect();
      Future<bool> poll(String status, {String id = 'ota_example'}) =>
          delivery.reportedApplied(
            sameOwner: () => current,
            latest: (deviceId, generation) async {
              expect([deviceId, generation], ['dev_example', 7]);
              return {
                'data': {...assignment, 'status': status, 'id': id},
              };
            },
          );
      expect(await poll('delivered'), isFalse);
      await expectLater(poll('applied', id: 'ota_replaced'), throwsStateError);
      await expectLater(poll('failed'), throwsStateError);
      expect(await poll('applied'), isTrue);
      final fresh = await client.devices.reconnect(device.serialNumber);
      await delivery.verifyVersion(
        BoundTarget(
          DeviceTarget(client, fresh, () => current),
          deviceId: bound.deviceId,
          generation: bound.generation,
          verifyAccess: bound.verifyAccess,
          persistIntent: bound.persistIntent,
        ),
      );
    },
  );
  test(
    'network OTA blocks busy status and rejects unexpected firmware',
    () async {
      host.busy = true;
      await expectLater(queue('2.0.1'), throwsStateError);
      expect(host.calls, isNot(contains('assign')));
      host.busy = false;
      final delivery = await queue('2.0.1');
      await expectLater(delivery.verifyVersion(bound), throwsStateError);
    },
  );

  test('read modify verify changes streaming alone', () async {
    final previous = host.settings;
    final result = await setStreaming(bound, false);
    expect(result.streamingEnabled, isFalse);
    expect(result.heartbeatUnknownMask, previous.heartbeatUnknownMask);
    expect(result.uploadNetworkPreference, previous.uploadNetworkPreference);
    expect(
      host.calls,
      containsAllInOrder(['read', 'save streaming false', 'write', 'read']),
    );
  });

  test('start and stop check fresh state and selected recording', () async {
    Future<String> issue(RecordingAction action, String? id) async {
      host.calls.add('grant ${action.name}');
      return 'fixture';
    }

    final started = await changeRecording(
      bound,
      RecordingAction.start,
      authorize: issue,
    );
    expect(started.active, isTrue);
    await expectLater(
      changeRecording(
        bound,
        RecordingAction.stop,
        recordingId: 'wrong',
        authorize: issue,
      ),
      throwsStateError,
    );
    final stopped = await changeRecording(
      bound,
      RecordingAction.stop,
      recordingId: started.recordingId,
      authorize: issue,
    );
    expect(stopped.active, isFalse);
    expect(host.calls.where((value) => value.startsWith('grant')), [
      'grant start',
      'grant stop',
    ]);
  });

  Future<void> transfer() => syncLegacyEncrypted(
    bound,
    recording,
    sinkId: 'sink',
    admit: (selected, sink) => requireFallback(
      bound,
      recordingId: selected.recordingId,
      uploadId: 'upload',
      destinationId: 'destination',
    ),
    uploadNativeFile: (path, metadata) async {
      expect(metadata.isE2EEncrypted, isTrue);
      host.calls.add('upload');
    },
  );
  test(
    'encrypted batch ownership, metadata and upload preserve device copy',
    () async {
      expect((await catalog(bound)).single, recording);
      expect(host.calls, ['authorize', 'list']);
      await transfer();
      expect(
        host.calls,
        containsAllInOrder([
          'list',
          'ownership',
          'status',
          'sync',
          'metadata sink',
          'upload',
        ]),
      );
      expect(host.calls, isNot(contains('confirm')));
    },
  );

  test('preserved ownership and busy status both stop BLE transfer', () async {
    final fallback = host.ownership;
    host.ownership = const BotaDeviceUploadPreserved(uploadId: 'upload');
    await expectLater(transfer(), throwsStateError);
    host.ownership = fallback;
    host.busy = true;
    await expectLater(transfer(), throwsStateError);
    expect(host.calls, isNot(contains('sync')));
  });

  test('unencrypted evidence blocks upload and deletion', () async {
    host.encrypted = false;
    await expectLater(transfer(), throwsStateError);
    expect(host.calls.last, 'metadata sink');
  });
}

final recording = BotaDeviceRecording(
  recordingId: 'recording',
  startedAt: DateTime.utc(2026),
  duration: const Duration(seconds: 10),
  fileSizeBytes: 1024,
  codec: BotaAudioCodec.opus16k,
  isEncrypted: true,
);

const device = BotaConnectedDevice(
  id: 'local',
  serialNumber: 'EXAMPLE0001',
  deviceType: BotaDeviceType.botaPin,
  firmwareVersion: '1.0.19',
  isProvisioned: false,
  connectionState: BotaConnectionState.connected,
  mtu: 247,
);

class FakePlatform implements BotaPlatform {
  final calls = <String>[];
  late BotaApplicationCallbacks callbacks;
  Completer<void>? waitForReconnect;
  Object? refusal;
  bool owned = false;
  int generation = 7;
  bool busy = false;
  bool encrypted = true;
  final materialRequest = BotaProvisioningMaterialRequest(
    requestId: 'provider',
    serialNumber: device.serialNumber,
    nonce: List.filled(16, 1),
    devicePublicKey: List.filled(64, 10),
  );
  final resetResult = const BotaFactoryResetResultRequest(
    requestId: 'result',
    commandId: 'command',
    bindingGeneration: 7,
    localRecordingsDeleted: 0,
  );
  SdkClientContext? presence = const SdkClientContext(
    schemaVersion: 1,
    sessionId: 'session',
    sequence: 1,
    platform: 'android',
    sdkPackage: 'bota_app_sdk',
    sdkVersion: '2.0.0-beta.28',
  );
  BotaConnectionSettings settings = BotaConnectionSettings(
    enabledConnections: const BotaEnabledConnections(
      wifi: true,
      cellular: false,
    ),
    heartbeatUnknownMask: 16,
    uploadNetworkPreference: const [BotaConnectionType.wifi],
  );
  BotaRecordingState recordingStateValue = const BotaRecordingState(
    active: false,
  );
  BotaUploadOwnershipResult ownership = const BotaBluetoothFallback(
    recordingId: 'recording',
    uploadId: 'upload',
    destinationId: 'destination',
  );

  @override
  Future<void> configure(BotaConfiguration configuration) async {
    callbacks = configuration.callbacks;
  }

  @override
  Future<BotaConnectedDevice> reconnect(
    String serialNumber, {
    BotaReconnectHint hint = const BotaReconnectHint(),
  }) async {
    calls.add('reconnect $serialNumber');
    await waitForReconnect?.future;
    return device;
  }

  @override
  Future<void> disconnect() async {
    calls.add('disconnect');
  }

  @override
  Future<BotaDeviceStatus> readStatus() async {
    calls.add('status');
    return BotaDeviceStatus(
      batteryLevel: 90,
      storageTotalMegabytes: 60,
      storageUsedMegabytes: 20,
      state: BotaDeviceState.idle,
      pendingRecordings: 0,
      flags: BotaDeviceFlags(
        charging: false,
        lowBattery: false,
        storageFull: false,
        wifiConnected: true,
        lteConnected: false,
        syncActive: busy,
      ),
      timestamp: 1,
      lteState: BotaLteState.off,
    );
  }

  @override
  Stream<BotaWifiStatus> wifiStatus(BotaConnectedDevice device) async* {
    try {
      yield const BotaWifiStatus(state: BotaWifiState.connected);
    } finally {
      calls.add('wifi canceled');
    }
  }

  @override
  Stream<BotaDeviceLogLine> streamLogs(BotaConnectedDevice device) async* {
    yield const BotaDeviceLogLine(message: 'ignored', isBacklog: true);
    yield const BotaDeviceLogLine(message: 'ignored', isBacklog: false);
  }

  @override
  Future<SdkClientContext?> nextClientPresence(String deviceId) async {
    calls.add('presence $deviceId');
    return presence;
  }

  @override
  Future<void> provision(BotaConnectedDevice device) async {
    final response = await callbacks.provisioningMaterial!(materialRequest);
    expect(response.requestId, materialRequest.requestId);
    expect(response.apiEndpoint, [1]);
    expect(response.deviceToken, isEmpty);
    expect(response.credentialEnvelope, hasLength(231));
    calls.add('provision');
    if (refusal != null) throw refusal!;
  }

  @override
  Future<BotaDeprovisionResult> deprovision(
    BotaConnectedDevice device, {
    required String grantBlob,
  }) async {
    expect(grantBlob, 'fixture');
    calls.add('deprovision');
    return const BotaDeprovisionResult(success: true);
  }

  @override
  Future<BotaFactoryResetCompletion> reset(
    BotaConnectedDevice device,
    BotaFactoryResetCommand command,
  ) async {
    final grant = await callbacks.factoryResetGrant!(
      BotaFactoryResetGrantRequest(
        requestId: 'grant',
        serialNumber: device.serialNumber,
        nonce: List.filled(16, 1),
        commandId: command.commandId,
        bindingGeneration: command.bindingGeneration,
      ),
    );
    expect(grant.requestId, 'grant');
    calls.add('reset');
    final ack = await callbacks.persistFactoryResetResult!(resetResult);
    expect(ack.requestId, 'result');
    calls.add('ack');
    return BotaFactoryResetCompletion(
      commandId: command.commandId,
      bindingGeneration: command.bindingGeneration,
    );
  }

  @override
  Future<BotaFactoryResetCompletion?> resumePending(
    BotaConnectedDevice device, {
    required int currentBindingGeneration,
  }) async {
    calls.add('resume');
    await callbacks.persistFactoryResetResult!(resetResult);
    return BotaFactoryResetCompletion(
      commandId: resetResult.commandId,
      bindingGeneration: currentBindingGeneration,
    );
  }

  @override
  Future<BotaConnectionSettings> readConnectionSettings(
    BotaConnectedDevice device,
  ) async {
    calls.add('read');
    return settings;
  }

  @override
  Future<void> writeConnectionSettings(
    BotaConnectedDevice device,
    BotaConnectionSettings updated,
  ) async {
    calls.add('write');
    settings = updated;
  }

  @override
  Future<BotaRecordingState> readRecordingState(
    BotaConnectedDevice device,
  ) async => recordingStateValue;
  @override
  Future<void> startRecording(
    BotaConnectedDevice device, {
    required String grantBlob,
  }) async {
    recordingStateValue = const BotaRecordingState(
      active: true,
      recordingId: 'recording',
    );
  }

  @override
  Future<void> stopRecording(
    BotaConnectedDevice device, {
    required String grantBlob,
  }) async {
    recordingStateValue = const BotaRecordingState(active: false);
  }

  @override
  Future<List<BotaDeviceRecording>> listRecordings(
    BotaConnectedDevice device,
  ) async {
    calls.add('list');
    return [recording];
  }

  @override
  Stream<BotaUploadOwnershipEvent> observeUploadOwnership(
    BotaConnectedDevice device, {
    required String recordingId,
    required String uploadId,
    required String destinationId,
  }) async* {
    calls.add('ownership');
    yield BotaUploadOwnershipResolved(ownership);
  }

  @override
  Stream<BotaRecordingSyncEvent> syncRecording(
    BotaConnectedDevice device,
    BotaDeviceRecording row, {
    required String sinkId,
    bool confirmOnCompletion = false,
  }) async* {
    expect(row, recording);
    expect(confirmOnCompletion, isFalse);
    calls.add('sync');
    yield const BotaRecordingSyncCompleted(localPath: 'app-private-file');
  }

  @override
  Future<BotaRecordingTransferMetadata?> takeTransferMetadata(
    String sinkId,
  ) async {
    calls.add('metadata $sinkId');
    return BotaRecordingTransferMetadata(isE2EEncrypted: encrypted);
  }

  @override
  Future<void> confirmRecording(
    BotaConnectedDevice device,
    String recordingId,
  ) async {
    calls.add('confirm');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
