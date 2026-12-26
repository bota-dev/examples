# Dependency security remediation

Current migration checkpoint: the [App SDK migration](docs/app-sdk-migration.md)
aligns Expo 57 with React Native 0.86.3 and React 19.2.3. The historical versions
and export limitations below describe their dated checks. The decoder/Xcode
overrides and guarded adapter remain required; the existing security tests
must pass against the new consumer graph before release.

The [October 20 iOS/mobile review](docs/design-reviews/2026-10-20-ios-mobile-recording-flows.md)
adds public Expo 57 media packages and Flutter file selector/audio/cache packages.
Exact registry versions, publication dates, archive integrity and licenses are
recorded in the [RN provenance](end-to-end/recordings/clients/react-native/media-dependencies.json)
and [Flutter provenance](end-to-end/recordings/clients/flutter/dependency-provenance.json).
Frozen installs retain the existing signing, Metro, source-map and license gates.
Eight existing SDK install roots retain public beta.19. The Flutter recording
app now pins beta.20, published October 21 and older than seven days at the
October 28 update review. The React Native recording app selects the same
reviewed beta.20 npm/Maven pair while retaining its qualified Expo 57 patch
cohort. The
[remaining SDK adoption review](docs/design-reviews/2026-10-20-sdk19-catalog-ios.md)
records unchanged non-SDK locks and independent consumer checks. This latest-SDK
request permits the beta.19 release younger than the usual seven-day age floor;
it does not waive that floor for unrelated dependencies. Native builds and
actual decoder behavior remain separate evidence.

## css-select and zod overrides

The override `"css-select@5": "7.0.0"` moves react-native-svg's CSS helper to a release that uses the
fixed domutils 4.1.x. Overriding domutils alone does not work: css-select 5 calls functions that
domutils 4 no longer exports.

The override `"zod@3": "4.6.7"` covers Expo's command-line tool, the only package here that asks for
zod 3. It uses zod in two development-server schema files, which give the same results with both
versions. Remove it with the first `@expo/cli` that no longer depends on zod (57.0.35 does not). The two
standalone React Native clients carry the same zod override, and the example backend uses zod 4 directly.

## Development lint matcher boundaries

The independent `end-to-end/recordings` and `end-to-end/web-reference` install
roots keep a fixed matcher for
[minimatch globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249)
and its follow-up [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw):
minimatch **11.0.15** with `@isaacs/nonrecursive-glob-match` **1.1.4**. Both are
permissively licensed. Since `eslint@10.17.0`, `@eslint/config-array@0.23.7` and
`@typescript-eslint/typescript-estree@8.76.0`, the lint parents admit this matcher
themselves. A root on those parents needs no override; the frozen lock selects the
exact releases. A root still on `eslint@10.13.0` keeps its parent-specific overrides,
which cross that parent's declared 10.x range, until it is updated.

Each install root keeps its own mandatory regression suite in its existing test
chain. Backend lint-tool fixtures live in `scripts/test-eslint-globs.mjs`, outside
portable `contracts/` discovery; the all-source integration job needs only the Web
install. Web lint-tool fixtures stay in its installed server-test graph. Tests cover
actual parent resolution, bounded advisory expansion, ordinary glob/brace
selection, ignores and re-inclusion, and real ESLint errors. Web also exercises
TypeScript's public project-service allow/deny behavior. The existing compiler,
license, integration, Windows and source workflow gates still apply. Remove an
override when its owning parent admits a fixed matcher, then repeat the same
frozen install and consumer checks.

The override scope is development lint tooling. The separate Expo glob and
minimatch findings in the legacy and React Native roots require their own parent
compatibility review; these overrides establish no closure for those findings.
Source checks, exact-head hosted results and default-branch scanner closure
remain separate evidence.

## Native reader HTTP parser limits

The [Kotlin cloud reader](end-to-end/recordings/clients/android-kotlin/README.md)
pins public Apache HttpCore 5.3.6 because 5.4.4's default socket setup calls a
JDK method unavailable on Android 29. The 5.3.6 coordinate remains affected by
[CVE-2026-54399](https://github.com/advisories/GHSA-hf6x-8p5f-cgmf).
Its sole HTTP/1 requester explicitly configures 100 headers and 8192 bytes per
line, matching [Apache's finite-defaults fix](https://github.com/apache/httpcomponents-core/commit/d96a00f).
Keep these supported configuration limits and the actual-client malformed
header/trailer regressions when copying or changing the transport. This is a
configured-path mitigation; the upstream artifact is unchanged and the scanner
identity remains open. No suppression or license exception is used. Adopt a
patched, Android-compatible public release after its actual runtime checks pass.

The [platform review](docs/design-reviews/2026-10-20-native-cloud-web-device.md)
records JVM/native evidence, the resolved-module and bundled-license gate, and
remaining qualification. Swift has zero third-party dependencies. The optional
Web recording-app device feature pins public beta.20 under the owner's latest-SDK
request; it does not waive the age floor
for unrelated dependencies.

## Scope and choice (2026-09-26)

Dependabot #100/#101 concern image-size 1.2.1 parser loops:
[ICNS](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr) and
[JXL/HEIF](https://github.com/advisories/GHSA-5p2g-fcmc-qvqq).

Supported patch updates replace React Native's Metro 0.83.3 with **0.83.8**
within `^0.83.1`, and @expo/metro 56.0.0 with **56.0.2** within `~56.0.0`.
The wrapper pins its aligned Metro family to **0.84.5**. Metro releases were
published August 19, 2026; the wrapper August 21, beyond the seven-day age floor.
These parents remove image-size rather than forcing its incompatible 2.x API
under old Metro, which still passes file paths to the parser.

The lock changes 74 entries, including Metro-family hoisting/nesting and their
Hermes, HTTP content-negotiation and parser/helper dependencies. New/changed
entries declare MIT. React Native 0.81.5, Expo 57.0.4, React 19.1.0, workspace
dependency ranges and example source are unchanged. Expo Metro is now hoisted;
the React Native CLI resolves its own nested 0.83.8 family. Tests resolve from
the actual consumers so hoisting cannot silently hide an affected path.

## Verification and boundaries

On Node 22.23.2:

```sh
npm ci
npm test
npm run typecheck
npm run build
npm ls metro @expo/metro
```

All 11 checks pass: lock safety, each consumer's bounded ICNS/JXL rejection,
malformed HEIF rejection, PNG/SVG dimensions, invalid/non-image handling and
file-based @2x asset metadata. Five checks failed before (one lock check and
four ICNS/JXL regressions); six compatibility checks passed before and after.
The synchronous append budget safely bounds the old loops. Tests are original
examples-repo fixtures against installed upstream consumers, not copied private
application helpers. They are representative, not exhaustive format validation.

Clean install, both workspace typechecks and the backend TypeScript build pass.
The repository previously had no test script or CI workflow; the new read-only
CI repeats frozen install, tests, typechecks and backend build on main/PRs.
Its successful backend build is not a successful mobile build. iOS Hermes export
fails before and after because `hermes-compiler/package.json` is absent, with
1,427 modules processed. The existing mixed Expo/native baseline and deprecated
SDK/tooling warnings remain separate; no dependency bypass or audit suppression
is used. There is no lint or license-gate script; inspected MIT metadata is not
a full transitive license-policy review. Android/native/device operation is
unverified.

Conformance: scoped supported-parent removal and exercised Metro asset contracts
match the remediation requirements. Hosted CI and scanner closure must be
verified separately after the push. No tag, publication, OTA, app deployment,
AWS mutation or compliance-control approval occurs.

Keep the lock and tests together; rerun both consumer paths on future upgrades.
Rollback restores affected dependencies and reopens review.

## UUID / Xcode follow-up (2026-09-26)

Dependabot #56 / [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq)
is addressed with an exact `xcode@3.0.1` override to UUID **11.1.1**. This is
a deliberate cross-major resolution scoped to the only UUID consumer; Xcode
uses CommonJS `uuid.v4()` without output buffers. The patched MIT release was
published April 29, 2026, beyond the seven-day age floor. Exactly one lock entry
changes, from UUID 7.0.3; workspace dependencies and application code stay fixed.

`npm test` now includes the UUID suite in CI. Its lock/advisory check and
undersized, negative-offset and overflowing-buffer regressions fail before the
fix; Xcode project group generation and serialization pass before and after.
The three UUID tests plus the eleven Metro tests pass after a frozen `npm ci`;
both workspace typechecks, backend build and `npm ls uuid` pass on Node 22.23.2.
These checks match the scoped remediation and actual Xcode consumer contracts.
Native builds, the existing Hermes export gap, hosted CI and scanner closure
remain separate verification gates; no native/device qualification is claimed.

Remove the override when Xcode supports a patched UUID in its own dependency
range, then repeat frozen install and the actual-consumer tests. An ESM-only
UUID release must not be substituted without reviewing Xcode's CommonJS usage.

## Express query parser follow-up (2026-09-26)

Dependabot #72 / [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx)
and #87 / [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g)
both require **qs 6.16.0**. Supported patches Express **4.22.3** and body-parser
**1.20.8** admit that version; exactly these three lock entries change within
existing parent/workspace ranges. Their releases are September 14, September 8
and August 29 respectively, beyond the seven-day age floor. Express/body-parser
are MIT and qs is BSD-3-Clause. No override or application-source change is needed.

The installed Express and body-parser consumers each reject bracketed comma
arrays above the configured limit and safely stringify attacker-controlled
`constructor.isBuffer` data. All four regressions fail before and pass after.
A loopback HTTP test verifies nested query/form values, Unicode, repeated values
and body-parser parameter-limit rejection before and after. The example app
currently uses JSON middleware; the form check covers the installed parser's
contract, not an additional application endpoint or a reachability claim.

On Node 22.23.2, frozen install, all 19 tests, both typechecks and the backend
build pass. The supported-parent update and exercised middleware contracts
match the scoped acceptance criteria. Hosted CI/scanner closure and deployed
backend behavior remain separate verification gates. Keep the lock and tests
together on future dependency updates.

## URL decoder follow-up (2026-09-26)

This dated 0.5.0 qualification is historical. The October 30 follow-up below
selects 0.5.1 for the later quadratic-replacement advisory.

Dependabot #69 / [GHSA-vcc3-ghjq-m6fr](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr)
is addressed by a `query-string@7.1.3`-scoped **decode-uri-component 0.5.0**
override. This MIT release was published June 29, 2026. Both Expo Router 56.2.15
and React Navigation core 7.21.5 resolve the same query-string copy. The decoder
is ESM, so `scripts/patch-query-string.mjs` adapts its single import to
`require('decode-uri-component').default` at postinstall. Complete original and
patched source SHA-256 hashes plus an exact consumer-version check reject
unexpected source; repeated application is harmless. This uses no additional
dependencies. The lock changes one package entry plus root install-script and
engine metadata. Node >=20.19.4 matches the README's existing supported minimum
and supports the synchronous ESM import; verification uses Node 22.23.2.

Run normal `npm ci` with lifecycle scripts enabled. If installation intentionally
disables scripts, run `npm run postinstall` before using the app or testing.
Do not remove the override or adapter independently: an unadapted CommonJS
consumer receives an ESM namespace rather than a callable decoder. Remove both
when upstream query-string and both router consumers support a patched decoder,
then rerun frozen install, router regressions and platform exports. A new nested
query-string copy fails the lock test and requires a fresh compatibility review.

Two deterministic regression checks previously required 258/259 native decoder
calls for 36 malformed characters and failed their linear work budget. Both
now pass through the actual Expo and React Navigation route parsers. Unicode,
repeated/empty values, literal plus, malformed bytes and encode/decode behavior
pass before and after. Patch repeatability/drift rejection and lock coverage are
also checked. All **25 tests**, frozen install, both typechecks and backend build
pass; `npm audit` reports **zero vulnerabilities** at this checkpoint.

Metro exports JavaScript for iOS (1,425 modules) and Android (1,517 modules) with
`expo export --platform ios --platform android --no-bytecode`. This establishes
bundler compatibility, not Hermes bytecode/native/device qualification; the
missing Hermes compiler noted above remains a separate baseline issue. The
scoped decoder replacement, guarded interop and exercised route contracts match
the acceptance criteria. Hosted CI and scanner closure must still be confirmed
after push, independently of this source and local-audit evidence.

<a id="node-forge-open-advisory"></a>
## Open node-forge advisory (2026-10-02)

Current October 12 source replaces Forge in all three owning roots using the
[self-contained native signing tools](docs/native-expo-signing-replacement.md),
with ordinary installs and unchanged public SDK/Expo tuples. Hosted/native and
exact scanner readbacks remain separate gates. The October 2 investigation and
October 7 [parser guard](docs/node-forge-parser-mitigation.md) below are historical;
no advisory-published fixed version or advisory-wide withdrawal is claimed.

Dependabot [#108](https://github.com/bota-dev/examples/security/dependabot/108),
[#109](https://github.com/bota-dev/examples/security/dependabot/109) and
[#110](https://github.com/bota-dev/examples/security/dependabot/110) remain open for
[GHSA-86w9-cpqp-85rv / CVE-2026-85393](https://github.com/advisories/GHSA-86w9-cpqp-85rv).
This high-severity RSA signature-verification issue affects node-forge through
1.4.0, including the latest version returned by the
[npm registry](https://registry.npmjs.org/node-forge) on this date. The advisory
lists no patched version; [upstream fix #1152](https://github.com/digitalbazaar/forge/pull/1152)
is still unmerged. The earlier zero-vulnerability audit above is historical.

The recording-sync app lock resolves `expo@57.0.4` → `@expo/cli@57.0.27` →
`node-forge@1.4.0`, both directly and through
`@expo/code-signing-certificates@0.0.6`. The current CLI is already the latest
stable release. The newer certificates package 0.0.7 still uses node-forge 1.4.0
and its verification functions, so that update does not fix this advisory.

Inspected consumers are Expo's Node signing tools, including certificate/CSR
verification. No direct node-forge use was found in the example app/backend,
native upload adapter, or public RN SDK source. The app does not configure
Expo update signing. These observations do not prove the vulnerability
unreachable or qualify the dependency as safe.

No lockfile override, local crypto patch, audit suppression or alert dismissal
was applied. Keep the alerts open; adopt a reviewed patched upstream release
when available, then verify the actual Expo signing consumers and scanner
results. Current build/test success does not remediate this dependency finding.

## October 7 scoped braces source guard

The legacy root and both independent React Native apps retain their existing
query-string/signing-tool hooks and add standalone mandatory guarded `braces` 3.0.3
installation. Locks/public SDKs/device and HTTP code remain unchanged. Root
`npm test` and each independent app test chain require 16 installer/parser/actual
micromatch controls. Source qualification, scanner identity, hosted native builds
and physical installation remain separate. See [review](docs/braces-depth-mitigation.md).

## October 7 new build-dependency fixes

Four independent locks select source-map-js 1.2.2; the legacy root also selects
shell-quote 1.11.0 and a qualified parent-scoped selector-parser 7.1.6 override.
Each install root has required public-consumer tests; Web CI now runs `npm test`.
See the [source compatibility review](docs/build-dependency-remediation.md) for aged tarballs, tests and
bundled-parser limits. Hosted/scanner and physical acceptance remain separate.

## October 11 braces data-array guard

The legacy root, independent React Native connection app and recording-sync
app now carry the reviewed six-file source guard. Only exact known
pristine/previous/current assets can migrate; mandatory verification requires
all six final hashes before consumers continue. Existing postinstall/test
chains, manifests, locks, public SDK pins and native/device/HTTP code are
retained. The fixed direct AST/value-array limits and accessor refusals are an
explicit caller input policy; generic iterative flatten retains wide output.
Package 3.0.3 remains affected and #111/#112/#113 stay open. Exact-source hosted
native builds and physical installation remain separate from local checks.
See [scope and evidence](docs/braces-depth-mitigation.md#october-11-six-file-migration).

## October 13 prospective independent Metro matching removal

The two independent RN roots locally qualify public Metro parent adaptations
for alerts #111/#112. Each preserves its exact public SDK/Expo/runtime and all
current native-signing guards; only the internal literal `.some` matcher uses
the same picomatch without the unused braces closure. Ordinary owning checks,
matching/watcher and exports are recorded in [the current scope](docs/metro-public-matching-removal.md).
Legacy root #113 and its six-asset parser guard remain unchanged. Source
admission, first-push/native results, scanner closure and physical acceptance
are separate; this prospective local evidence claims no published fix.

## October 13 current legacy public-parent replacement

The prospective current4e05 legacy root replaces its six actual Braces/Micromatch
parent profiles and the actual owning Metro-config/Metro bundle. Current normal
and frozen source checks qualify local Braces/Micromatch absence, seven exact
parent archives and the 20-case actual-parent suite. The old six-file guard and
22 cases remain historical source; they are not package-removal evidence.
All other roots/locks, SDK/runtime, guards and workflows are conserved. Read
[full current source, resolver/output scopes and pending delivery gates](docs/legacy-public-parent-matching-removal.md).
The exact post-delivery readback marks original #113 fixed at
`2026-10-13T19:30:37Z` after main source `17c292e92b577a8096f6306ab14b96a075dc9513`.
That scanner closure is separate from hosted, native and deployment acceptance;
no advisory-wide withdrawal, dismissal or inherited approval is claimed.


October 13 Chokidar public-boundary correction: the original maintained parent
nomination remains historical and held. The corrected 3.6.0 archive preflights
selected normalized brace selectors before public watch/add state or async work,
with prospective full-array ignore ordering and unchanged literal/non-glob paths.
Run the required public-boundary cases through `npm run test:braces-security`;
independent shared component clearance does not replace current-owner source,
normal/frozen, hosted/native/scanner or production gates. See [the bounded review](docs/legacy-public-parent-matching-removal.md#october-13-public-chokidar-boundary-correction).

The exact `17c292e` Linux verification job passed normal frozen installation but
failed one of 110 tests: the `disableGlobbing` control used a 403-character
literal component, producing filesystem `ENAMETOOLONG`. Typecheck, build and
all-platform export were skipped. Its Android native example and two catalog
jobs passed, giving three successes and one failure. The fixture now distributes the
same balanced depth-200 string across 100/203/100-character components and
asserts that removing the separators reproduces the original string. All
enabled-glob rejection inputs and zero-error assertions remain intact. Runtime,
archives, locks and workflows are unchanged. This fixture-only successor still
requires its own fresh hosted results.

## URL decoder quadratic-replacement follow-up (2026-10-30)

The root [Dependabot update](https://github.com/bota-dev/examples/actions/runs/40928749746)
failed because the existing exact `query-string@7.1.3` override retained
decode-uri-component 0.5.0, while new High alert #142 requires 0.5.1 for
[GHSA-qr28-fpjm-wq7f](https://github.com/SamVerschueren/decode-uri-component/security/advisories/GHSA-qr28-fpjm-wq7f).
This is separate from the September exponential-decoding advisory and its
historical 0.5.0 qualification above.

The same scoped override now selects public MIT 0.5.1, with no new dependencies.
Official npm metadata dates its publication to `2026-10-23T12:48:46.830Z`, more
than seven full days before the October 30 review. Both original and candidate
tarballs match npm SHA-512 integrity; the candidate archive SHA-256 is
`68747a955bbb6a700d758155cf5ff15595c0dfa38504d385abdb249c688bfb15`.
The normal npm lock-only operation changes only the decoder entry's version,
tarball and integrity. Query-string and its exact-source ESM interop guard,
all public SDK/Expo pins, other install roots and mandatory lifecycle hooks
retain their existing identities.

The new actual Expo Router 57.0.23 regression uses 64 distinct encoded runs and
one malformed suffix. Before the update it scans 24,733 replacement-input
characters for a 475-character path, failing the deterministic 7,600-character
budget. React Navigation 7.22.1 already uses its own query parser and passes
the same control. After a fresh candidate install both route paths pass, along
with Unicode, repeated/empty values, malformed bytes, BOM, truncated-byte,
escaped-percent and encode/decode controls. This budget characterizes the
exercised route case; it is not a universal parser-resource proof.

On Node 22.23.2/npm 11.17.0, a fresh frozen install with
`--min-release-age=7` retains all existing postinstall guards. All eight focused
decoder cases and the complete 113-case root suite pass, both workspace
typechecks and the backend build pass, and catalog verification passes nine
cases and 539 file links. Only the one generated decoder lock entry changes;
the installed package and scoped override both resolve 0.5.1. These checks do
not establish native/application or physical acceptance.

| Requirement | Evidence and limit | Status |
| --- | --- | --- |
| Select the mature published fix within the existing scoped override | Verified registry age, MIT identity and public archive integrity; one lock entry changes | matched |
| Preserve consumer compatibility and existing source guards | Actual route red/green regression and unchanged hash-guarded query-string adapter; normal frozen install retains every lifecycle guard | matched locally |
| Confirm current-main scanner closure and native/application delivery | Fresh hosted checks, default-branch alert readback and installed-app qualification require separate evidence | pending |
