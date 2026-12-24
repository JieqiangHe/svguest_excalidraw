import { exportToSvg, serializeAsJSON } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI as Editor } from '@excalidraw/excalidraw/types';

export function snapshot(editor: Editor) {
  return serializeAsJSON(editor.getSceneElements(), editor.getAppState(), editor.getFiles(), 'local');
}

// Capture once so that a slow font export cannot pair the SVG with newer edits.
export async function render(editor: Editor, embedScene: boolean) {
  const scene = snapshot(editor);
  const { elements, appState, files } = JSON.parse(scene);
  if (!elements.length) throw Error('empty');
  const svg = await exportToSvg({
    elements, files,
    appState: { ...appState, exportBackground: false, exportWithDarkMode: false, exportEmbedScene: embedScene },
    renderEmbeddables: false,
    exportPadding: 10,
  });
  return { svg: new XMLSerializer().serializeToString(svg), scene };
}

export function download(name: string, text: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
