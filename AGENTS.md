# Agent instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [ARCHITECTURE.md](ARCHITECTURE.md) first, then the
README and any `AGENTS.md` in the example you change.

## Work

- This repository is public. Never add internal links, unreleased features, customer data,
  keys, signed URLs or real device identifiers.
- Use only public API contracts and published packages. Do not copy private code and do not
  invent SDK methods.
- Install only in the folder you work on. Keep install scripts enabled.
- Do not change a package version, native app ID, port, journal path or journal format as a side
  effect of another change.
- Before a command that changes a real device, read its documentation and get the owner's
  approval. Unpairing is not a factory reset.

## Safeguards that must stay

Read [the integration rules](docs/example-contracts.md) before you change uploads, processing,
Ask, exports, webhooks, commands or device code. In short:

- The server decides who owns a resource. An ID from a client is not a permission.
- Save the intent before a request that must not run twice. After an unclear answer, use GET with
  the saved ID.
- Only the SDK's own upload confirmation allows a recording to be deleted from a device.
- Ignore late answers for an old account, device or selection. Finish native work before
  you open the next session.

## Dependency patches

Read [Dependency security](DEPENDENCY_SECURITY.md) before you change a manifest, lockfile, override
or `vendor` file.

- Keep every `postinstall` step and its tests. They fail on purpose when a patched file changes.
- Do not convert the line endings of files in `vendor`; their hashes are checked.
- Never change an expected hash, suppress a finding or ignore a file error to make a check pass.
- After an SDK update, check that the installed package, manifest and lockfile agree. The root
  `npm test` includes `scripts/test-sdk-resolution.mjs` for this.

## Finish

- Run the checks in [CONTRIBUTING.md](CONTRIBUTING.md) that fit the change.
- Search for the names, settings and paths you changed, and update every guide that mentions them.
- Keep the `Scan` workflow on every pull request, without path or branch filters.
- Say exactly what you ran. A build, a test with fake data, a live API call and a test with a real
  device are different things.
- Deliver through a pull request to `main`. Never push to `main` directly and never force-push.
- Commits written by an AI model name the model in a `Co-Authored-By` line.
