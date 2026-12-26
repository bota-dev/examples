const ACTIVE = ['recording', 'paused'];
const INACTIVE = ['idle', 'standby'];

/** What the user can do now. An unknown state allows both, and the device decides. */
export function controls(state, busy) {
  const device = state?.recording_state?.device_state;
  return { start: !busy && Boolean(state) && !ACTIVE.includes(device), stop: !busy && Boolean(state) && !INACTIVE.includes(device) };
}

export function describeState(state, now = Date.now()) {
  const labels = { recording: 'Recording', paused: 'Paused', idle: 'Not recording', standby: 'Not recording', syncing: 'Uploading' };
  const label = labels[state.recording_state?.device_state] ?? 'Unknown';
  const seen = Date.parse(state.last_heartbeat_at ?? '');
  if (!Number.isFinite(seen)) return { label, seen: 'This device has not reported yet.' };
  const seconds = Math.max(0, Math.round((now - seen) / 1000));
  if (seconds < 60) return { label, seen: `Reported ${seconds} s ago` };
  const age = seconds < 3600 ? `${Math.floor(seconds / 60)} min` : `${Math.floor(seconds / 3600)} h`;
  return { label, seen: `Last report ${age} ago. The device takes commands only while it is online.` };
}

export const isFinished = (command) => !['pending', 'delivered'].includes(command.status);

/** `delivered` means Bota handed the command over. Only `executed` means the device did it. */
export function describeCommand({ type, status }) {
  const start = type === 'start_recording';
  return {
    pending: 'Waiting for the device…',
    delivered: 'Sent. Waiting for the device to confirm…',
    executed: start ? 'The device started recording.' : 'The device stopped recording.',
    failed: start ? 'The device could not start recording.' : 'The device could not stop recording.',
    expired: 'The device did not answer in time. Check the device before you try again.',
    cancelled: 'The command was cancelled.',
  }[status];
}

/** Sends one request and follows it to the end. Lost answers are repeated with the same key. */
export async function runCommand(api, deviceId, type, { onUpdate, wait, now = Date.now, key = crypto.randomUUID(), ttlSeconds = 60 }) {
  const deadline = now() + ttlSeconds * 1000;
  // Bota needs a moment after the deadline to mark a command as expired.
  const giveUp = deadline + 30_000;
  let command = null;
  for (;;) {
    try {
      command = command
        ? await api('GET', `/api/devices/${deviceId}/commands/${command.id}`)
        : await api('POST', `/api/devices/${deviceId}/commands`, { type, idempotency_key: key, ttl_seconds: ttlSeconds });
      onUpdate(describeCommand(command));
      if (isFinished(command)) return command;
    } catch (error) {
      if (!error.retry) throw error;
      onUpdate('No answer yet. Asking again…');
    }
    if (now() >= (command ? giveUp : deadline)) throw new Error('No confirmation. Check the device before you try again.');
    await wait(2000);
  }
}
