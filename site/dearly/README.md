# Dearly

Dearly is a separate, static gift-website studio inside this repository. It runs on GitHub Pages at `/dearly/` and has no application server, account system, paid API, or AI backend.

## What it does

- Shape the gift as a cinematic letter, memory museum, soundtrack postcard, interactive set of reasons, or a little surprise.
- Match the visual world to story details, then change it by hand. The exported page includes atmospheric motion, a gentle reveal, and optional ambient sound.
- Add a photo, a short locally recorded voice note, three shared moments, a song link, a private question, and a final hidden message.
- Edit everything with a live desktop or phone preview, then print to PDF, share the HTML file, or download it.
- Search, duplicate, delete, and back up up to 12 private keepsakes in this browser. Photos are resized on-device to keep saved pages manageable.
- Install it as a web app. Its static shell is cached for offline opening after the first visit.

Instant mode uses bundled writing templates and works without a model. Drafts and media stay in the browser until you choose to download or share a keepsake.

## Optional on-device writer

The writer uses WebLLM with the `Llama-3.2-1B-Instruct-q4f16_1-MLC` model. It runs through WebGPU in the visitor's browser. Enabling it downloads the runtime and model assets from public hosts (roughly 900 MB for the model setup). This is a one-time opt-in; the brief and generated letter are processed on the device and are not sent to an inference API. WebGPU support and available memory vary by device. Instant mode remains available when the local model cannot start.

## Hosting and maintenance

GitHub Pages serves this folder as ordinary static files. Keep the paths relative so the app works beneath the repository's Pages subpath. The service worker caches only Dearly's local app shell; model assets remain managed by the browser/runtime.

To update the app, edit files in this folder and merge to `main`. The repository's Pages workflow publishes the site.
