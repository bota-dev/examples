// Build a separate consumer. Never edit a published dependency or the sample lockfile.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.length !== 3) throw new Error('Usage: node scripts/local-preview.mjs /path/to/app-sdk');
const source = dirname(dirname(fileURLToPath(import.meta.url)));
const sdk = realpathSync(process.argv[2]);
const root = mkdtempSync(join(tmpdir(), 'bota-flutter-preview-'));
const app = join(root, 'app');
const plugin = join(root, 'plugin');
const apple = join(sdk, 'platforms/apple');

function copyCheckout(from, to) {
  // Copy working files in the index, without build output or local configuration.
  const files = execFileSync('git', ['ls-files', '-z', '--', '.'], { cwd: from, encoding: 'utf8' });
  for (const file of files.split('\0').filter(Boolean)) {
    const target = join(to, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(from, file), target);
  }
}

function replace(file, pattern, replacement) {
  const original = readFileSync(file, 'utf8');
  if (!pattern.test(original)) throw new Error('Unexpected project layout in ' + file);
  writeFileSync(file, original.replace(pattern, () => replacement));
}

copyCheckout(source, app);
copyCheckout(join(sdk, 'frameworks/flutter/bota_app_sdk'), plugin);
copyFileSync(join(plugin, 'example/lib/main.dart'), join(app, 'lib/sdk_console.dart'));
copyFileSync(join(source, 'scripts/preview.dart.in'), join(app, 'lib/preview.dart'));
copyFileSync(join(source, 'scripts/current_sdk.dart.in'), join(app, 'lib/scenarios/current_sdk.dart'));
copyFileSync(join(source, 'scripts/local_delivery.dart.in'), join(app, 'lib/scenarios/local_delivery.dart'));
copyFileSync(join(source, 'scripts/current_sdk_test.dart.in'), join(app, 'test/current_sdk_test.dart'));
writeFileSync(join(app, 'pubspec_overrides.yaml'), 'dependency_overrides:\n  bota_app_sdk:\n    path: ../plugin\n');

// Both native resolvers must use the same local sources as Dart.
replace(join(app, 'android/build.gradle.kts'), /repositories \{/, `repositories {
        exclusiveContent {
            forRepository { maven { url = uri(${JSON.stringify(join(sdk, 'target/android-m2'))}) } }
            filter { includeGroup("dev.bota") }
        }`);
replace(join(plugin, 'ios/bota_app_sdk/Package.swift'), /\.package\(\s*url: "[^"]+",\s*exact: "[^"]+"\s*\)/,
  `.package(name: "app-sdk", path: ${JSON.stringify(apple)})`);
replace(join(app, 'ios/Podfile'), /target 'Runner' do/,
  `target 'Runner' do\n  pod 'BotaAppSDK', :path => ${JSON.stringify(apple)}`);
console.log(app);
