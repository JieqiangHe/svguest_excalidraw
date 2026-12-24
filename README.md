# svguest_excalidraw

An independent [Excalidraw](https://github.com/excalidraw/excalidraw) whiteboard for [svguest](https://www.svguest.online). Draw diagrams, add handwritten labels in English and Chinese, or paste a Mermaid flowchart and edit the resulting shapes.

## Use the whiteboard

Open **svguest_excalidraw.html** from the build package in a browser. It works offline, including the drawing fonts. Use the top bar to change the language or switch between light and dark mode.

- **Save file** downloads an editable `.excalidraw` file with its images.
- **Download SVG** creates a transparent vector graphic with an embedded copy of the scene. Drag either file back onto the board to keep editing.
- **Local draft** keeps one board per page in this browser when storage is available. Save a file before clearing browser data or switching devices.

You can import the SVG into svguest today. Keep the original file for editing in Excalidraw. Installing the plugin and reopening a board directly from svguest require a future host update.

## Build and upload

Run the **Build whiteboard** workflow under **Actions** and download its artifact, or build locally with Node.js 22.12+ and `zip` on the path.

```sh
npm ci --ignore-scripts
npm run build
npm test
```

The tests use Playwright Chromium. Install the matching browser first if it is missing. Run `npm run dev` for local development.

| Output in `dist-offline/` | Use |
| --- | --- |
| `svguest_excalidraw.html` | Double-click to draw offline |
| `svguest_excalidraw-web.zip` | Extract to a static host with `index.html` at the site root or a subdirectory |
| `svguest_excalidraw.plugin.js` and `manifest.json` | Load from a compatible host using the [iframe protocol](docs/INTEGRATION.md) |

The web archive contains the same files as `dist-web/`. A normal push to `main` does not deploy a site.

## License

[MIT](LICENSE) for this integration. Excalidraw, its dependencies and fonts retain their own licenses. See [NOTICE](NOTICE) and the third-party notices under **About**. This project is independent of the Excalidraw team.
