import 'dart:convert';

import 'package:bota_app_sdk/bota_app_sdk.dart';

import 'connection.dart';

/// Authenticated HTTPS JSON for the device-binding example backend. Throw on
/// non-2xx responses. Never forward project keys, log bodies or retry writes.
typedef AppRequest =
    Future<Map<String, dynamic>> Function(
      String method,
      String path,
      Map<String, Object>? body,
    );
typedef SaveStep = Future<void> Function(String step, String? pairingId);

String _hex(List<int> bytes, int length) {
  if (bytes.length != length ||
      bytes.every((v) => v == 0) ||
      bytes.any((v) => v < 0 || v > 255)) {
    throw StateError('Unexpected device material');
  }
  return bytes.map((v) => v.toRadixString(16).padLeft(2, '0')).join();
}

final _pairingId = RegExp(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$');

Future<Map<String, dynamic>> _lookup(
  DeviceTarget target,
  AppRequest request,
) async {
  target.check();
  final serial = Uri.encodeQueryComponent(target.device.serialNumber);
  final result = await request(
    'GET',
    '/api/devices?serial_number=$serial',
    null,
  );
  target.check();
  return result;
}

/// Register provisioningMaterial once via BotaApplicationCallbacks before
/// connecting. This flow handles new, independently verified empty devices only.
final class Pairing {
  BotaProvisioningMaterialCallback? _provider;
  bool _busy = false;

  Future<BotaProvisioningMaterial> provisioningMaterial(
    BotaProvisioningMaterialRequest input,
  ) async {
    final issue = _provider;
    _provider = null;
    if (issue == null) throw StateError('No active pairing');
    return issue(input);
  }

  Future<Map<String, dynamic>> bind(
    DeviceTarget target,
    AppRequest request, {
    required Future<bool> Function() readHasCredential,
    required SaveStep save,
  }) async {
    if (_busy) throw StateError('Pairing in progress');
    _busy = true;
    try {
      final device = target.device;
      final model = switch (device.deviceType) {
        BotaDeviceType.botaPin || BotaDeviceType.botaPin4G => 'bota_pin',
        BotaDeviceType.botaNote => 'bota_note',
        _ => throw StateError('Unknown device model'),
      };
      final owner = await _lookup(target, request);
      target.check();
      if (owner['state'] != 'available' || await readHasCredential()) {
        throw StateError('Reconcile the existing pairing first');
      }
      target.check();
      await save('prepare', null);
      target.check();
      String? attempt;
      _provider = (input) async {
        target.check();
        if (input.serialNumber != device.serialNumber ||
            input.requestId.isEmpty) {
          throw StateError('Wrong provisioning request');
        }
        final reply = await request('POST', '/api/pairings', {
          'serial_number': device.serialNumber,
          'model': model,
          'pk_d': _hex(input.devicePublicKey, 64),
          'has_credential': false,
          'firmware_version': device.firmwareVersion,
        });
        final id = reply['pairing_id'];
        if (id is! String || !_pairingId.hasMatch(id)) {
          throw StateError('Invalid attempt');
        }
        // Save only in this attempt's original scope, even after a disconnect.
        await save('prepared', id);
        target.check();
        final text = reply['credential_envelope'];
        final expires = reply['expires_at'];
        if (text is! String ||
            !RegExp(r'^[A-Za-z0-9_-]{1,2048}$').hasMatch(text) ||
            expires is! String ||
            DateTime.tryParse(expires)?.isAfter(DateTime.now()) != true) {
          throw StateError('Missing or expired device envelope');
        }
        final List<int> envelope;
        try {
          envelope = base64Url.decode(text);
        } on FormatException {
          throw StateError('Invalid device envelope');
        }
        attempt = id;
        return BotaProvisioningMaterial(
          requestId: input.requestId,
          apiEndpoint: const [1], // Production, as in the binding backend.
          credentialEnvelope: envelope,
          deviceToken: const [],
          mtu: device.mtu,
        );
      };
      try {
        await target.client.provisioning.provision(device);
      } on BotaSdkException catch (error) {
        // Only a definitive refusal permits aborting this exact attempt.
        if (error.code == BotaErrorCode.protocolRejected && attempt != null) {
          target.check();
          await request('POST', '/api/pairings/$attempt/abort', null);
        }
        rethrow;
      } finally {
        _provider = null;
      }
      final id = attempt;
      if (id == null) throw StateError('Missing provisioning attempt');
      await save('deviceAccepted', id);
      target.check();
      return await confirmAccepted(target, request, id);
    } finally {
      _busy = false;
    }
  }

  /// Recovery only for the same journaled deviceAccepted attempt and owner.
  Future<Map<String, dynamic>> confirmAccepted(
    DeviceTarget target,
    AppRequest request,
    String id,
  ) async {
    target.check();
    if (!_pairingId.hasMatch(id)) throw StateError('Invalid attempt');
    final reply = await request('POST', '/api/pairings/$id/confirm', null);
    target.check();
    final generation = reply['binding_generation'];
    final deviceId = reply['device_id'];
    if (reply['state'] != 'paired' ||
        deviceId is! String ||
        !RegExp(r'^dev_[A-Za-z0-9]+$').hasMatch(deviceId) ||
        generation is! int ||
        generation <= 0 ||
        generation > 9007199254740991) {
      throw StateError('Pairing not confirmed');
    }
    return reply;
  }
}

/// Resolve a fresh, one-use deprovision grant. Never reuse a provisioning nonce.
Future<void> unbind(
  BoundTarget bound,
  AppRequest request, {
  required bool userConfirmed,
  required Future<List<int>> Function() readNonce,
}) async {
  if (!userConfirmed) throw StateError('Unpair confirmation required');
  final target = bound.target;
  Future<void> checkOwner() async {
    final owner = await _lookup(target, request);
    if (owner['state'] != 'yours' ||
        owner['device_id'] != bound.deviceId ||
        owner['binding_generation'] != bound.generation) {
      throw StateError('Binding changed');
    }
  }

  await bound.prepare('unbind', bound.deviceId);
  await checkOwner();
  target.check();
  final nonce = await readNonce();
  target.check();
  final path = '/api/devices/${bound.deviceId}';
  final reply = await request('POST', '$path/grant', {
    'nonce_d': _hex(nonce, 16),
  });
  target.check();
  final grant = reply['grant_blob'];
  if (grant is! String || grant.isEmpty) throw StateError('Missing grant');
  final result = await target.client.provisioning.deprovision(
    target.device,
    grantBlob: grant,
  );
  if (!result.success) throw StateError('Deprovision failed');
  await bound.persistIntent('deviceCleared', bound.deviceId);
  await checkOwner();
  target.check();
  final unpaired = await request('POST', '$path/unpair', null);
  target.check();
  if (unpaired['state'] != 'unpaired') throw StateError('Check server binding');
}
