# Contributing

The reader of this repository is a developer who wants to run an example in five minutes and
copy its code. Improve an existing example before you add a new one.

## Code

- Use only the public `/v1` API and published Bota packages, with exact versions. If the SDK
  cannot do something, leave it out. Do not work around it.
- Show the API or SDK call in plain code. Do not hide it behind a wrapper.
- Each example installs on its own. Only the recording apps share code.
- Keep the Bota API key on the server, and check on the server who owns a resource.
- Save what you are about to send before a request that must not run twice. After an unclear
  answer, look it up; do not send it again.
- Never commit keys, signed URLs, real recordings or the serial number of a real device.

[Rules for changing the integration code](docs/example-contracts.md) has the details for
uploads, exports, webhooks and devices.

## Guides

Use short sentences and this order: what it does, `Run`, `Result`, `Good to know`, and one
`**Tested:**` line that says what was tested and what was not. Keep warnings about cost,
deletion, private data and requests that must not run twice. Put test results in the pull
request, not in the guide.

## Add an example

1. Create the folder in `api/`, `app-sdk/` or `end-to-end/`.
2. Add it to [examples.json](examples.json) and, in the same place, to the catalog in
   [README.md](README.md).
3. Add a workflow in `.github/workflows` that runs only when the example changes.

## Check your change

Run the commands in the example's own guide, and with Node.js 22.23.2 or newer:

```sh
node scripts/check-catalog.mjs
node --test scripts/test-catalog.mjs scripts/test-mobile-scenarios.mjs
```

If you change a Node.js API example or a recording backend, also run:

```sh
npm ci --prefix end-to-end/web-reference
npm run test:integration
```

The root `npm ci`, `npm test`, `npm run typecheck` and `npm run build` belong to the retired
`apps/` folder and the dependency patches.

Read [Dependency security](DEPENDENCY_SECURITY.md) before you change a lockfile, an override
or anything in a `vendor` folder.

## Checks on a pull request

- `pr-gate` waits for all other workflows of the commit and passes when their newest runs
  passed. If you run a failed workflow again, run `pr-gate` again too.
- `Scan` checks the source code for security problems. A finding fails it. Accepted findings
  are in `.github/sast-reviewed-findings.json` with a reason and a hash of the file, so a
  changed file needs a new review. See the
  [scan review](docs/design-reviews/2026-10-27-sast-coverage.md).
- CI uses no live API key and no device. Say in the pull request what you tested by hand.
