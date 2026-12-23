# Dearly

Dearly is a separate, static gift-website studio inside this repository. It runs on GitHub Pages at `/dearly/` and has no application server, account system, paid API, or AI backend.

## What it does

- Turns a short personal brief into an editable letter and a small, animated keepsake website.
- Picks a visual world from story keywords and the selected feeling. You can override the choice.
- Offers an optional on-device writer for a more personal letter.
- Lets you add a photo and three short details, preview the page in desktop or phone framing, save up to 12 local drafts, and download a self-contained HTML page.
- Can be installed as a web app. Its static shell is cached for offline opening after the first visit.

The instant writing mode uses bundled templates and works without loading a model. Drafts and photos stay in the browser; a photo is included only in the HTML file you choose to download.

## Optional on-device writer

The writer uses WebLLM with the `Llama-3.2-1B-Instruct-q4f16_1-MLC` model. It runs through WebGPU in the visitor's browser. Enabling it downloads the runtime and model assets from public hosts (roughly 900 MB for the model setup). This is a one-time opt-in; the brief and generated letter are processed on the device and are not sent to an inference API. WebGPU support and available memory vary by device. Instant mode remains available when the local model cannot start.

## Hosting and maintenance

GitHub Pages serves this folder as ordinary static files. Keep the paths relative so the app works beneath the repository's Pages subpath. The service worker caches only Dearly's local app shell; model assets remain managed by the browser/runtime.

To update the app, edit files in this folder and merge to `main`. The repository's Pages workflow publishes the site.
