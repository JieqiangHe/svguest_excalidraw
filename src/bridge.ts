import { loadFromBlob } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI as Editor } from '@excalidraw/excalidraw/types';
import { render } from './scene';

const fragment = new URLSearchParams(location.hash.slice(1));
const query = new URLSearchParams(location.search);
export const option = (key: string) => fragment.get(key) ?? query.get(key);
export const embedded = window !== parent || option('embed') === '1';

const prefix = 'svguest:excalidraw:';

// Only the immediate parent with the per-frame token may drive this editor.
// No draft, API key or drawing is sent during the ready handshake.
export function connect(editor: Editor, lang: (v: string) => void, theme: (v: string) => void) {
  const nonce = fragment.get('nonce') || '';
  if (parent === window || !/^[a-f0-9]{32,64}$/i.test(nonce)) return;
  let origin: string | undefined;
  let busy = false;
  let closed = false;
  let timer = 0;
  function post(type: string, fields = {}) {
    if (closed) return;
    parent.postMessage({ type: prefix + type, nonce, ...fields }, origin && origin !== 'null' ? origin : '*');
  }
  async function receive(event: MessageEvent) {
    const m = event.data;
    if (event.source !== parent || m?.nonce !== nonce || typeof m.type !== 'string') return;
    if (origin !== undefined && event.origin !== origin) return;
    if (!m.type.startsWith(prefix)) return;
    origin = event.origin;
    const reqId = typeof m.reqId === 'string' ? m.reqId : '';
    const action = m.type.slice(prefix.length);
    if (action === 'set-lang') return lang(m.lang);
    if (action === 'set-theme') return theme(m.theme);
    if (action !== 'load' && action !== 'request-export') return;
    if (busy) return post('error', { reqId, code: 'busy' });
    busy = true;
    try {
      if (action === 'request-export') {
        post('export', { reqId, ...await render(editor, false) });
      } else {
        if (typeof m.scene !== 'string' || m.scene.length > 32 * 1024 * 1024) throw Error('invalid');
        const raw = JSON.parse(m.scene);
        if (raw?.type !== 'excalidraw' || !Array.isArray(raw.elements)) throw Error('invalid');
        const blob = new Blob([m.scene], { type: 'application/vnd.excalidraw+json' });
        const data = await loadFromBlob(blob, null, null);
        if (closed) return;
        editor.resetScene();
        editor.addFiles(Object.values(data.files));
        editor.updateScene({
          elements: data.elements,
          appState: { viewBackgroundColor: data.appState.viewBackgroundColor, selectedElementIds: {} }
        });
        editor.history.clear();
        if (data.elements.length) editor.scrollToContent(data.elements, { fitToContent: true });
        post('loaded', { reqId });
      }
    } catch (error) {
      const code = action === 'load' ? 'invalid-scene' :
        error instanceof Error && error.message === 'empty' ? 'empty' : 'export-failed';
      post('error', { reqId, code });
    } finally {
      busy = false;
    }
  }
  const ready = () => {
    if (editor.getAppState().isLoading) {
      timer = requestAnimationFrame(ready);
      return;
    }
    window.addEventListener('message', receive);
    post('ready', { version: __VERSION__ });
  };
  timer = requestAnimationFrame(ready);
  return () => {
    closed = true;
    cancelAnimationFrame(timer);
    window.removeEventListener('message', receive);
  };
}
