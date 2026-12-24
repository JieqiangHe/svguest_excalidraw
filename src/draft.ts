import { hashElementsVersion } from '@excalidraw/excalidraw';
import type { ExcalidrawInitialDataState, ExcalidrawImperativeAPI as Editor } from '@excalidraw/excalidraw/types';
import { snapshot } from './scene';

export type Status = 'saved' | 'saving' | 'session' | 'empty';
export interface Draft {
  db?: IDBDatabase;
  initial?: ExcalidrawInitialDataState;
}

const key = location.pathname;

export async function openDraft(): Promise<Draft> {
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('svguest_excalidraw', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('boards');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => reject();
    });
    const text = await new Promise<string | undefined>((resolve, reject) => {
      const request = db.transaction('boards').objectStore('boards').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject();
    });
    return { db, initial: text ? { ...JSON.parse(text), scrollToContent: true } : undefined };
  } catch {
    // Never overwrite a draft we could not read.
    return {};
  }
}

export function watchDraft(editor: Editor, db: IDBDatabase, report: (s: Status) => void) {
  let pending = 0;
  let generation = 0;
  let previous = '';
  const flush = () => {
    if (!pending) return;
    clearTimeout(pending);
    pending = 0;
    const current = generation;
    const failed = () => { if (current === generation) report('session') };
    try {
      const text = snapshot(editor);
      const tx = db.transaction('boards', 'readwrite');
      tx.objectStore('boards').put(text, key);
      tx.oncomplete = () => { if (current === generation) report('saved') };
      tx.onabort = failed;
    } catch {
      failed();
    }
  };
  const unsubscribe = editor.onChange((elements, state, files) => {
    if (state.isLoading) return;
    const version = [hashElementsVersion(elements), state.viewBackgroundColor, Object.keys(files).length].join('/');
    if (previous === version) return;
    previous = version;
    if (!generation && !elements.length && state.viewBackgroundColor === '#ffffff') return;
    generation++;
    report('saving');
    clearTimeout(pending);
    pending = window.setTimeout(flush, 350);
  });
  const onHide = () => { if (document.hidden) flush() };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
    flush();
  };
}
