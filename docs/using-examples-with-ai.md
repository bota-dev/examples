# Use these examples with an AI coding tool

Give your tool the link to this repository and the prompt below. No plugin is needed.

```text
Use https://github.com/bota-dev/examples to add <feature> to my app.
My app uses <language, framework, platform>.
I have <no device / a Bota device and a phone>.

1. Read README.md and choose the closest example in the catalog.
2. Read that example's README, source, manifest and lockfile.
3. Copy the feature with all files it imports. Keep the exact Bota package version.
4. Replace the example's sign-in with mine. Keep the Bota API key on my server, and check
   there which user owns the recording or device.
5. Keep the code that saves a request before sending it and looks it up after an unclear
   answer. Never send such a request twice.
6. Use only documented Bota API calls and SDK methods. If something is missing, tell me.
7. Tell me which files you copied, what you tested and what you did not test.
```

## Where to find a feature

| Feature | Source |
| --- | --- |
| Upload and transcribe | [Node.js](../api/upload-and-transcribe-node/README.md), [Python](../api/upload-and-transcribe-python/README.md) |
| List and read recordings | [recordings.mjs](../end-to-end/recordings/backend/features/recordings.mjs) |
| Import audio | [upload.mjs](../end-to-end/recordings/backend/features/upload.mjs) |
| Play audio | [playback.mjs](../end-to-end/recordings/backend/features/playback.mjs) |
| Transcripts and summaries | [processing.mjs](../end-to-end/recordings/backend/features/processing.mjs) |
| Ask about a recording | [ask.mjs](../end-to-end/recordings/backend/features/ask.mjs) |
| Receive events | [Node.js](../api/webhook-receiver-node/README.md), [Python](../api/webhook-receiver-python/README.md) |
| Mobile SDK | [Choose your language](../README.md#mobile-sdk) and open the task in that guide. Check the SDK version and capability notes in the linked guide. |
| Connect to a device | the `app-sdk` folder for your platform, see the [catalog](../README.md#connect-to-a-device) |
| Pair a device with a user | [device-binding](../end-to-end/device-binding/README.md) |
| Copy recordings from a device (React Native, Android) | [DeviceSync.tsx](../end-to-end/recordings/clients/react-native/DeviceSync.tsx) and its [setup](../end-to-end/react-native-recording-sync/README.md) |

The files in `end-to-end/recordings/backend` need their neighbours for sign-in, HTTP and storage.
Copy those too, or start from a small example in `api/`.

[examples.json](../examples.json) lists all examples in a form that tools can read.
