import type { ConnectedDevice, CountryConfigurationResult } from '@bota.dev/react-native-app-sdk';
import type { BotaReactNativeJsRuntime } from '@bota.dev/react-native-app-sdk/runtime';
import type { Backend, CountryConfig, Ownership, WiFiAction } from './backend.ts';
import type { Setup } from './wifi.ts';
import { WiFiError } from './wifiError.ts';

type Devices = BotaReactNativeJsRuntime['client']['devices'];

// Only used with packages that expose individual operations. Remove once the minimum SDK has a setup session.
/** One verified connection. A reconnect to the same serial is still a new connection. */
export function legacySetup(devices: Devices, backend: Backend, device: ConnectedDevice, owner: Ownership,
  onApplied: (value: CountryConfigurationResult) => void, isCurrent: () => boolean): Setup {
  let closed = false;
  function check() {
    if (closed || !isCurrent() || !devices.getConnectedDevices().includes(device)) throw new WiFiError('Connection lost. Reconnect to check status.');
    if (owner.state !== 'yours' || !owner.device_id || !Number.isSafeInteger(owner.binding_generation)
      || owner.binding_generation <= 0) throw new WiFiError('Check the pairing before Wi-Fi setup.');
    if (!device.capabilities?.wifiUpload) throw new WiFiError('This device does not advertise Wi-Fi.');
    return owner;
  }

  async function ready() {
    check();
    if (!await devices.isProvisioned(device)) throw new WiFiError('The device could not confirm pairing.');
    check();
    const status = await devices.getStatus(device);
    check();
    if (status.flags.syncActive || ['ota', 'syncing', 'uploading'].includes(status.state)) {
      throw new WiFiError('Wait for the device transfer or update to finish.');
    }
  }

  // Confirm may supply the document once. Reconnects and lost answers use heartbeat.
  async function sync(initial?: CountryConfig) {
    await ready();
    const { device_id, binding_generation } = check();
    const scope = { binding_generation, firmware_version: device.firmwareVersion };
    if (!scope.firmware_version) throw new WiFiError('Reconnect to read the firmware version.');
    let config = initial;
    if (!config) {
      const response = await backend.syncCountry(device_id, { ...scope, force: true });
      check();
      if (response.country_sync_result === 'accepted') config = response.country_config;
    }
    if (!config || config.protocol_version !== 1 || config.binding_generation !== binding_generation
      || config.expected_firmware_version !== device.firmwareVersion || !/^[A-Z]{2}$/.test(config.country_alpha2)
      || typeof config.country_revision !== 'string' || !/^[1-9][0-9]*$/.test(config.country_revision)
      || config.document?.format !== 'bota-country-config-v1' || config.document.encoding !== 'base64url'
      || !config.document.data) {
      throw new WiFiError('Missing or mismatched project country. Reconnect and sync again.');
    }

    let applied: CountryConfigurationResult;
    try {
      applied = await devices.applyCountryConfiguration(device, {
        protocolVersion: config.protocol_version, bindingGeneration: binding_generation,
        countryAlpha2: config.country_alpha2, countryRevision: config.country_revision,
        expectedFirmwareVersion: config.expected_firmware_version, document: config.document,
      });
    } catch (error) {
      check();
      const { protocolStatus, code } = (error ?? {}) as { protocolStatus?: number; code?: string };
      if (code === 'protocol_rejected' && protocolStatus && Number.isInteger(protocolStatus) && protocolStatus > 0 && protocolStatus <= 65535) {
        // A timeout has no device result. Never invent one or report a failed revision as applied.
        await backend.syncCountry(device_id, { ...scope,
          state: { status: 'failed', attempted_revision: config.country_revision, result: protocolStatus },
        }).catch(() => {});
        throw new WiFiError(`Device rejected the project country (result ${protocolStatus}). Sync again before setup.`);
      }
      if (code === 'country_configuration_unsupported') throw new WiFiError('Update firmware to support project country delivery.');
      throw new WiFiError('Country result unknown. Reconnect and sync before setup.');
    }
    check();
    if (applied.result !== 0 || applied.bindingGeneration !== binding_generation ||
      applied.countryAlpha2 !== config.country_alpha2 || applied.countryRevision !== config.country_revision) {
      throw new WiFiError('Country result did not match this request.');
    }
    onApplied(applied);
    const report = await backend.syncCountry(device_id, { ...scope,
      state: { status: 'applied', country_alpha2: applied.countryAlpha2, country_revision: applied.countryRevision },
    });
    check();
    if (report.country_sync_result !== 'accepted' || (report.country_config &&
      (report.country_config.country_revision !== applied.countryRevision ||
       report.country_config.country_alpha2 !== applied.countryAlpha2))) {
      throw new WiFiError('The project or pairing changed. Sync the country again.');
    }
  }

  // Do not send a network name, password or saved profile identifier to the backend.
  async function grant<A extends WiFiAction>(action: A) {
    const { device_id, binding_generation } = check();
    const version = await devices.readWiFiProvisioningVersion(device.id);
    check();
    if (version !== 2 && version !== 3) throw new WiFiError('Secure Wi-Fi is unsupported on this firmware.');
    const nonce = await devices.readAuthNonce(device);
    check();
    if (!nonce || !/^[0-9a-f]{32}$/.test(nonce) || /^0+$/.test(nonce)) throw new WiFiError('Could not read a fresh device nonce.');
    const g = await backend.wifiGrant(device_id, {
      action, auth_nonce: nonce, binding_generation, protocol_version: version,
    });
    check();
    const expiresAt = new Date(g.expires_at);
    if (g.format !== `bota-wifi-config-v${version}` || g.serial_number !== device.serialNumber ||
      g.binding_generation !== binding_generation || g.action !== action || g.auth_nonce !== nonce ||
      !g.request_id || !g.key_base64 || !g.envelope_base64 || !(expiresAt.getTime() > Date.now())) {
      throw new WiFiError('Expired or mismatched grant. Reconnect and request a new grant.');
    }
    return { grantBlob: g.envelope_base64, keyBase64: g.key_base64, format: g.format, expiresAt,
      requestId: g.request_id, authNonce: nonce, serialNumber: g.serial_number, action, bindingGeneration: binding_generation };
  }

  async function change(ssid: string, password?: string) {
    await sync();
    const authorization = await grant('set');
    check();
    return password === undefined ? devices.connectSavedWiFi(device.id, ssid, authorization)
      : devices.configureSecureWiFi(device.id, { ssid, password }, authorization);
  }

  return {
    onBound: confirmation => sync(confirmation.country_config),
    onReconnect: () => sync(),
    async scan() {
      await sync();
      check();
      return devices.scanWiFiNetworks(device);
    },
    connect: (ssid, password) => change(ssid, password),
    connectSaved: ssid => change(ssid),
    async disconnect() {
      await ready();
      const authorization = await grant('disconnect');
      check();
      return devices.configureSecureWiFi(device.id, { ssid: '', password: '' }, authorization);
    },
    async status() {
      check();
      return devices.getWiFiStatus(device.id);
    },
    async listSaved() {
      await ready();
      const authorization = await grant('list_saved');
      check();
      return devices.listSavedWiFi(device.id, authorization);
    },
    async forget(target) {
      await ready();
      const authorization = await grant('forget');
      check();
      return devices.forgetWiFi(device.id, target, authorization);
    },
    close() { closed = true; },
  };
}
