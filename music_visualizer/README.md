# Neon Pulse Music Visualizer

A browser-based futuristic music visualizer with timestamped subtitle support.

## Features

- Futuristic animated visual effects using the Web Audio API + Canvas.
- Subtitle overlay synced with music playback time.
- Load pre-timestamped `.lrc` lyric files.
- Experimental auto-transcription mode using browser speech recognition and timestamp capture.

## Run

Open `index.html` in a modern browser (Chrome/Edge recommended for speech recognition support).

## Subtitle input

You can load `.lrc` files in this format:

```text
[00:12.50] Here comes the first line
[00:18.10] Next line appears on time
```

## Notes

- Auto-transcribe listens through your microphone; results depend on audio clarity.
- Browser speech APIs may not be available in every browser.
