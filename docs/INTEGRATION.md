# Embedding the whiteboard

The editor runs in an iframe. The svguest host loads it on demand. The standalone page keeps a local draft. An iframe starts empty, omits the extra toolbar and never opens that draft.

## Web

Serve the entire `dist-web/` folder over HTTPS. Its relative paths support deployment at the domain root or a subdirectory. Include a fresh random 16-byte hex token in the fragment for each frame.

```js
const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)),
  n => n.toString(16).padStart(2, '0')).join('');
const url = new URL('/svguest_excalidraw/', 'https://example.org');
url.hash = new URLSearchParams({ nonce, lang: 'zh', theme: 'dark' });
const frame = document.createElement('iframe');
frame.sandbox.add('allow-scripts', 'allow-same-origin');
window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow || event.origin !== url.origin) return;
  if (event.data?.nonce !== nonce) return;
  if (event.data.type === 'svguest:excalidraw:ready') {
    frame.contentWindow.postMessage({
      type: 'svguest:excalidraw:set-lang', nonce, lang: 'en'
    }, url.origin);
  }
});
frame.src = url.href;
document.body.appendChild(frame);
```

Use a separate trusted origin for the web editor. For a same-origin integration, prefer the opaque offline frame below. Give the frame the full workspace and remove its message listener when closing. Add download or clipboard permissions only if the host exposes those features.

## Offline

Read `svguest_excalidraw.plugin.js` as text. Parse the JSON object after the literal assignment `globalThis.__SVGUEST_EXCALIDRAW_PLUGIN__ = ` and before the final semicolon. Avoid executing imported scripts in the parent. Verify the package against a trusted, pinned hash. A manifest from the same untrusted download cannot establish authenticity.

Decode `gzipBase64`, verify `gzBytes` and `gzSha256`, and decompress with `DecompressionStream('gzip')`. Bound output size and verify `htmlBytes` and `htmlSha256` before creating a `text/html` blob URL. Add the same fragment as for the web version, then mount the blob with `sandbox="allow-scripts"`. Its serialized origin is `null`. Check the exact frame window and nonce before processing messages. Opaque destinations require a target origin of `*`. Revoke the blob URL after closing.

## Messages

Every message carries `{ type, nonce }`. Prefix each type below with `svguest:excalidraw:`. Requests may include a string `reqId`, which is echoed in their replies. Wait for `ready` before sending requests. The frame checks its parent window, the fragment token and the sender origin bound on the first matching message.

| Direction | Type | Fields |
| --- | --- | --- |
| Board to host | `ready` | `version` |
| Host to board | `set-lang` | `lang` of `en`, `zh` or `zh-CN` |
| Host to board | `set-theme` | `theme` of `light` or `dark` |
| Host to board | `load` | `scene` as an Excalidraw JSON string, up to 32 Mi UTF-16 code units |
| Board to host | `loaded` | `reqId` |
| Host to board | `request-export` | `reqId` |
| Board to host | `export` | `reqId`, transparent `svg` string and separate editable `scene` string |
| Board to host | `error` | `reqId` and `code` of `busy`, `invalid-scene`, `empty` or `export-failed` |

Keep the scene alongside the SVG for re-editing. Sanitize SVG as untrusted input before insertion. A native edit to the SVG does not update the scene. The host should keep these operations distinct.

The standalone SVG download embeds its scene for file interchange. The bridge returns separate fields to avoid duplicating embedded images and metadata.

## Distribution

- The primary site is configured for `https://excalidraw.svguest.online/` on EdgeOne.
  [GitHub Pages](https://jieqianghe.github.io/svguest_excalidraw/) remains a separate fallback.
  Attach the domain in EdgeOne. Leave the GitHub Pages custom domain empty.
- Connect EdgeOne to the `release` branch and serve its root directly, without a build.
  Enable production deployments on that branch. No EdgeOne or DNS credentials are needed in GitHub.
- Publishing a stable GitHub Release tests the build, attaches files to an empty release,
  and checks the website ZIP against the published manifest and plugin. The workflow sends
  those static files to the independent `release` branch and GitHub Pages.
  Ordinary pushes and prereleases leave both sites unchanged.
- To restore only the static branch, run **Build whiteboard** from **main** with **Sync the static release branch**
  checked. This reads the latest stable release and never replaces release assets.
- When publishing a different plugin, update the trusted version and hashes in the svguest host
  as part of the corresponding host update. Keep the previous release files available.
