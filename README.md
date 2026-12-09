# WhispARR

Local push-to-talk dictation for Windows and macOS. Hold a key, talk, and your words are typed wherever your cursor is.
Transcription runs on your computer with [whisper.cpp](https://github.com/ggml-org/whisper.cpp). There's no account, no cloud and no analytics.

## What it does

- **Hold to talk** (Ctrl + Win on Windows, Fn on Mac). **Tap twice** for hands-free, **Esc** to cancel.
- **Pill** at the bottom of the screen shows when it's listening. Click it to start or stop.
- **Home**: every dictation, grouped by day, with search, copy and "transcribe again".
- **Dictionary**: names and jargon spelled your way. Entries also hint the speech model.
- **Snippets**: say "my email" and it types the full text.
- **Style**: per-app writing rules (casual chats, formal email, code mode with symbols). Plain rules, no AI.
- **Voice profiles**: train a voice print so it ignores other people near your mic.
- **Themes**: Night Ink, Studio and Graphite, each with dark and light modes.

## Develop

Needs Node 20+, Rust, CMake and (on Windows) LLVM/libclang for whisper.cpp bindings.

```bash
npm install
npm run app        # tauri dev
npm run app:build  # installers in src-tauri/target/release/bundle
```

On Windows, if LLVM isn't installed system-wide, set `LIBCLANG_PATH` to a folder containing `libclang.dll`.

## Release

Push a `vX.Y.Z` tag. GitHub Actions builds Windows and macOS (Apple silicon), signs the updater bundles, and publishes
the release with `latest.json` for in-app updates. Release notes come from the matching section of `PATCH_NOTES.md`.
