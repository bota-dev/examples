import 'package:bota_app_sdk/bota_app_sdk.dart';

import 'connection.dart';

enum RecordingAction { start, stop }

/// Resolve a fresh command-specific grant in the authorized host. For stop,
/// pin the active ID shown to the user instead of stopping a newer recording.
Future<BotaRecordingState> changeRecording(
  BoundTarget bound,
  RecordingAction action, {
  String? recordingId,
  required Future<String> Function(RecordingAction action, String? recordingId)
  authorize,
}) async {
  final target = bound.target;
  final controls = target.client.controls;
  final starting = action == RecordingAction.start;
  if (starting ? recordingId != null : (recordingId ?? '').isEmpty) {
    throw StateError('Check the selected recording');
  }
  await bound.verify();
  if (starting) await requireIdle(target);
  target.check();
  final before = await controls.readRecordingState(target.device);
  target.check();
  if (before.active == starting ||
      (!starting && before.recordingId != recordingId)) {
    throw StateError('Recording state changed');
  }
  await bound.persistIntent(action.name, recordingId ?? bound.deviceId);
  target.check();
  final grant = await authorize(action, recordingId);
  target.check();
  if (grant.isEmpty) throw StateError('Missing recording grant');
  if (starting) {
    await controls.startRecording(target.device, grantBlob: grant);
  } else {
    await controls.stopRecording(target.device, grantBlob: grant);
  }
  target.check();
  final after = await controls.readRecordingState(target.device);
  target.check();
  if (after.active != starting) throw StateError('Reconcile recording state');
  return after;
}

/// Metadata only. Do not infer upload eligibility from isEncrypted.
Future<List<BotaDeviceRecording>> catalog(BoundTarget bound) async {
  await bound.verify();
  final target = bound.target;
  target.check();
  final rows = await target.client.recordings.list(target.device);
  target.check();
  return List.unmodifiable(rows);
}

/// A device-owned upload must explicitly yield the exact transfer to BLE.
/// Completed, preserved and unknown outcomes all block this fallback.
Future<void> requireFallback(
  BoundTarget bound, {
  required String recordingId,
  required String uploadId,
  required String destinationId,
}) async {
  if ([recordingId, uploadId, destinationId].any((id) => id.isEmpty)) {
    throw StateError('Incomplete upload identity');
  }
  await bound.verify();
  final target = bound.target;
  target.check();
  final events = target.client.recordings.observeUploadOwnership(
    target.device,
    recordingId: recordingId,
    uploadId: uploadId,
    destinationId: destinationId,
  );
  final expected = BotaBluetoothFallback(
    recordingId: recordingId,
    uploadId: uploadId,
    destinationId: destinationId,
  );
  BotaUploadOwnershipResult? result;
  await for (final event in events) {
    target.check();
    if (event is BotaUploadOwnershipResolved) {
      if (result != null) throw StateError('Ambiguous ownership');
      result = event.result;
    }
  }
  target.check();
  if (result != expected) throw StateError('BLE fallback not authorized');
}

/// Only for a separately authorized legacy encrypted batch. An application
/// with a device-owned transfer must also call requireFallback during admission.
/// Encrypted Upload v2 needs a different SDK facade.
Future<void> syncLegacyEncrypted(
  BoundTarget bound,
  BotaDeviceRecording selected, {
  required String sinkId,
  required Future<void> Function(BotaDeviceRecording row, String sinkId) admit,
  required Future<void> Function(
    String path,
    BotaRecordingTransferMetadata metadata,
  )
  uploadNativeFile,
}) async {
  final target = bound.target;
  final recordings = target.client.recordings;
  if (!selected.isEncrypted ||
      selected.recordingId.isEmpty ||
      selected.fileSizeBytes <= 0 ||
      sinkId.isEmpty) {
    throw StateError('Missing encrypted recording or destination');
  }
  final rows = (await catalog(
    bound,
  )).where((row) => row.recordingId == selected.recordingId);
  target.check();
  if (rows.length != 1 || rows.single != selected) {
    throw StateError('Refresh recording selection');
  }
  await admit(selected, sinkId);
  target.check();
  await bound.prepare('encryptedBatch', sinkId);
  await requireIdle(target);
  target.check();
  String? localPath;
  await for (final event in recordings.sync(
    target.device,
    selected,
    sinkId: sinkId,
    confirmOnCompletion: false,
  )) {
    target.check();
    if (event is BotaRecordingSyncCompleted) {
      if (localPath != null) throw StateError('Duplicate completion');
      localPath = event.localPath;
    }
  }
  target.check();
  final metadata = await recordings.takeTransferMetadata(sinkId);
  target.check();
  if (localPath == null ||
      localPath.isEmpty ||
      metadata == null ||
      !metadata.isE2EEncrypted) {
    throw StateError('Incomplete encrypted handoff');
  }
  await bound.verify();
  target.check();
  await uploadNativeFile(localPath, metadata);
  target.check();
  // Always retain the device copy. A file handoff supplies no v2 receipt.
}
