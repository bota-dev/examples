import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const catalog = JSON.parse(read('examples.json')).examples;
const home = read('README.md').split('## Mobile SDK\n')[1]?.split('\n## ')[0] ?? '';
const tasks = [
  'Scan and connect', 'Bind a device', 'Unbind a device', 'Auto reconnect', 'Device status', 'Factory reset',
  'Scan Wi-Fi', 'Join Wi-Fi', 'Saved networks', 'Wi-Fi status',
  'Recording controls', 'Recording catalog', 'BLE sync', 'Local Wi-Fi transfer', 'Delete recordings',
  'Firmware update', 'Device settings', 'Heartbeat', 'Logs and diagnostics',
];
const platforms = ['android', 'apple', 'flutter', 'react-native'];
const sourceByLanguage = {
  Kotlin: /\.kt$/,
  Swift: /\.swift$/,
  Dart: /\.dart(?:\.in)?$/,
  TypeScript: /\.tsx?$/,
};
const fenceByLanguage = { Kotlin: 'kotlin', Swift: 'swift', Dart: 'dart', TypeScript: 'ts' };
const entries = platforms.map(platform => catalog.find(item => item.id === platform + '-device-connect'));

test('the mobile index offers one direct entry per language', () => {
  const links = [...home.matchAll(/\[\*\*(.+?)\*\*\]\((.+?)\)/g)];
  assert.deepEqual(links.map(([, language, guide]) => [language, guide]),
    entries.map(entry => [entry.language, entry.scenario_reference]));
  assert.doesNotMatch(home, /SCENARIOS\.md#|^\| Task \|/m);
});

for (const entry of entries) {
  test(entry.language + ' keeps all tasks in one guide and other languages in the appendix', () => {
    const guide = entry.scenario_reference;
    assert.equal(guide, entry.path + '/SCENARIOS.md');
    assert.match(read(entry.readme), /\]\((?:\.\/)?SCENARIOS\.md\)/);
    const contents = read(guide);
    const [body, appendix, duplicate] = contents.split('## Appendix · Other languages\n');
    assert.ok(appendix && duplicate === undefined);
    assert.doesNotMatch(appendix, /^#/m);
    assert.ok(body.startsWith('# ' + entry.language + ' examples'));
    assert.doesNotMatch(body, /\.\.\/[\w-]+-device-connect\//);
    const others = entries.filter(other => other !== entry);
    assert.deepEqual([...appendix.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map(([, title, link]) => [title, link]),
      others.map(other => [other.language, '../' + other.id + '/SCENARIOS.md']));
    const fences = [...body.matchAll(/^```(\w+)/gm)].map(([, tag]) => tag);
    assert.ok(fences.includes(fenceByLanguage[entry.language]), guide + ' needs an inline example');
    for (const tag of fences) {
      assert.ok([fenceByLanguage[entry.language], 'sh', 'json', 'text'].includes(tag), guide + ' includes ' + tag);
    }
    const index = body.split('## Integration setup\n')[0];
    const rows = index.split('\n').filter(row => row.startsWith('| ') && row.includes('](#'));
    assert.deepEqual(rows.map(row => row.split('|')[1].trim()),
      ['Devices', 'Wi-Fi', 'Recordings', 'Firmware and operations']);
    const links = rows.flatMap(row => [...row.matchAll(/\[([^\]]+)\]\(#([^)]+)\)/g)]);
    assert.deepEqual(links.map(([, title]) => title), tasks);
    const sections = body.split(/^## /m).slice(1);
    for (const [, title, anchor] of links) {
      const target = guide + '#' + title.toLowerCase().replaceAll(' ', '-');
      assert.equal(guide + '#' + anchor, target);
      const matches = sections.filter(section => section.startsWith(title + '\n'));
      assert.equal(matches.length, 1, target);
      const sources = [...matches[0].matchAll(/\]\((?!https?:)([^()\s]+\.(?:swift|kt|tsx?|dart|dart\.in))(?:#L\d+)?\)/g)];
      assert.ok(sources.length, target + ' needs a link to working code');
      for (const [, file] of sources) {
        assert.match(file, sourceByLanguage[entry.language], target + ' links to ' + file);
      }
    }
    // The general catalog validator checks paths. Also catch truncated files and stale heading links here.
    for (const [, file, anchor] of contents.matchAll(/\]\((?!https?:)([^()#\s]*)#([^)\s]+)\)/g)) {
      const source = file ? read(new URL(file, new URL(guide, root))) : contents;
      if (/^L\d+/.test(anchor)) {
        const line = Number(anchor.slice(1));
        assert.ok(line > 0 && line <= source.trimEnd().split('\n').length, file + '#' + anchor);
      } else {
        const headings = [...source.matchAll(/^#+ (.+)$/gm)]
          .map(([, text]) => text.toLowerCase().replace(/[^a-z0-9 -]/g, '').replaceAll(' ', '-'));
        assert.ok(headings.includes(anchor), file + '#' + anchor);
      }
    }
  });
}

// All four language guides should take the reader from the selected capture
// to a deferred confirmation without requiring a second language guide.
const nativeDelivery = ['syncLocalWiFiRecordingV2', 'syncLocalWiFiHandoverV2',
  'resumeLocalWiFiDelivery', 'confirmLocalWiFiDelivery'];
const deliveryCalls = {
  Kotlin: nativeDelivery,
  Swift: nativeDelivery,
  Dart: ['syncEncryptedRecordingV2', 'startLocalWifiHandover', 'resumeLocalWifiDelivery', 'confirmLocalWifiDelivery'],
  TypeScript: ['supportsLocalWifiHandoff', 'onHandoverState', 'resumeLocalWifiDeliveries', 'confirmDelivery'],
};
for (const entry of entries) {
  test(entry.language + ' links to marked transfer and offline capture, recovery and confirmation', () => {
    const guide = new URL(entry.scenario_reference, root);
    const section = read(guide).split('## Local Wi-Fi transfer\n')[1]?.split('\n## ')[0] ?? '';
    assert.match(section, /\bmarked\b/i);
    assert.match(section, /\boffline\b/i);
    assert.match(section, /\bactive\b/i);
    assert.match(section, /pending_?confirmation/i);
    const files = new Set([...section.matchAll(/\]\(([^()#\s]+)(?:#L\d+)?\)/g)]
      .map(([, file]) => file).filter(file => sourceByLanguage[entry.language].test(file)));
    const source = [...files].map(file => read(new URL(file, guide))).join('\n');
    for (const method of deliveryCalls[entry.language]) {
      assert.ok(source.includes(method), 'Missing example source for ' + method);
    }
  });
}
