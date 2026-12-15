# Stop conversation audio when the server closes the socket

[ElevenLabs JS issue #505](https://github.com/elevenlabs/elevenlabs-js/issues/505) · [Review the two-file fix](https://github.com/IdKwHyo/505issuefix/commit/1c5566f020430e6090652e1015228dbded8baeab) · [Test logs](results/)

In the Node SDK, a server close can fire `session_ended` while the audio interface keeps running. With the default audio interface, two timers kept Node alive after the last session ended.

The existing test called `endSession()` after the server closed the socket. That extra call cleaned up the audio and hid the bug. The [new tests](01-regression.patch) let the socket close end the call. The listener only records `session_ended`.

## What changed

Both exit paths now call [the same cleanup method](02-audio-cleanup.patch). It clears the input callback before calling `audioInterface.stop()`, so a second call to `endSession()` cannot stop audio twice. The SDK stops audio before it notifies listeners and preserves the original close reason.

| Observation per session | [SDK 2.83.0](results/verified-baseline.log) | [With the fix](results/verified-fixed.log) |
| --- | ---: | ---: |
| End events | 1 | 1 |
| Audio stops | 0 | 1 |
| Extra timers after close | 2 | 0 |
| Input callback still attached | Yes | No |

The baseline probe ran two sessions, one normal close (`1000`) and one error close (`1011`). Node was still running two seconds later, so the parent process stopped it. With the fix, **1,000 simulated sessions** alternated between both close codes and Node exited normally. The probe uses a fake socket, simulated audio and real Node timers. It needs no API key or microphone.

## Reproduce the failure and verify the fix

This repository contains the two affected source files for review and two patches for the [pinned upstream SDK](https://github.com/elevenlabs/elevenlabs-js/tree/6c5a5b443ec5b119f97daee09c538802e51c0e2a). Run these commands from the root of a local copy of this repository with Git, Node 24 and Yarn 1.22 installed.

```sh
git clone https://github.com/elevenlabs/elevenlabs-js.git sdk
cd sdk
git checkout --detach 6c5a5b443ec5b119f97daee09c538802e51c0e2a
yarn install --frozen-lockfile
git apply ../01-regression.patch
yarn test --selectProjects unit --runInBand --runTestsByPath tests/custom/conversation.test.ts
```

The [original 14 tests](results/original.log) pass. [Both added cases fail](results/red.log) because `stop()` was never called. Stay in the SDK directory and apply the fix.

```sh
git apply ../02-audio-cleanup.patch
yarn test --selectProjects unit --runInBand --runTestsByPath tests/custom/conversation.test.ts
```

Expect [16 passing tests](results/green.log). To check for timers left behind after each close, run the [probe](timers.cjs) from the same SDK directory.

```sh
yarn build
node ../timers.cjs ./dist fixed 1000
```

The probe prints the first two observations and checks every session. After `1000 sessions observed`, the process should exit on its own.

## Verification scope

Local checks used the upstream conversation code and tests with generated dependencies from the matching npm release. The unmodified conversation source compiled to the same JavaScript as the published package. The [24 additional conversation tests](results/extra.log), scoped TypeScript check and formatting check also passed. Broader lint and strict test checks reported the same diagnostics before and after the change.

The full SDK suite, live calls and physical microphones were outside this test. This is an independent reproduction and proposed fix.

[Upstream MIT license](LICENSE)
