import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI as Editor } from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import './styles.css';
import { connect, embedded, option } from './bridge';
import { openDraft, watchDraft, type Draft, type Status } from './draft';
import { download, render, snapshot } from './scene';

const en = {
  save: 'Save file', saveTip: 'Download the editable .excalidraw file',
  export: 'Download SVG', exportTip: 'Transparent SVG with the editable drawing inside',
  theme: 'Toggle light and dark mode', language: 'Switch to Chinese', about: 'About', close: 'Close',
  saving: 'Saving locally', saved: 'Saved locally', session: 'Session only', empty: '',
  blank: 'Draw something before exporting.', error: 'Could not export the drawing.',
  note: 'This browser keeps one local draft for this page when storage is available. Save a file to keep a separate copy.',
  open: 'Drag an .excalidraw file or an SVG with an embedded scene onto the canvas to edit it.',
  notices: 'Licenses and credits', source: 'Source code',
};
const zh: typeof en = {
  save: '保存文件', saveTip: '下载可继续编辑的 .excalidraw 文件',
  export: '下载 SVG', exportTip: '下载透明背景的 SVG，内含可继续编辑的白板数据',
  theme: '切换浅色与深色模式', language: '切换到英文', about: '关于', close: '关闭',
  saving: '正在保存到本地', saved: '已保存在本地', session: '仅本次会话', empty: '',
  blank: '请先在白板上绘图。', error: '无法导出图形。',
  note: '浏览器存储可用时，本页会在本地保留一份草稿。如需单独留档，请保存文件。',
  open: '将 .excalidraw 文件或内含白板数据的 SVG 拖到画布上即可继续编辑。',
  notices: '开源许可与致谢', source: '源代码',
};

function preference(key: string) {
  return option(key) || (!embedded && localStorage.getItem('svx-' + key));
}

function remember(key: string, value: string) {
  if (embedded) return;
  try { localStorage.setItem('svx-' + key, value) } catch { /* Private mode. */ }
}

function App({ draft }: { draft: Draft }) {
  const [editor, setEditor] = useState<Editor>();
  const [chinese, setChinese] = useState(() => /^zh/i.test(preference('lang') || ''));
  const [dark, setDark] = useState(() => {
    const theme = preference('theme');
    return theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [status, setStatus] = useState<Status>(draft.db ? (draft.initial ? 'saved' : 'empty') : 'session');
  const [busy, setBusy] = useState(false);
  const about = useRef<HTMLDialogElement>(null);
  const t = chinese ? zh : en;
  const lang = chinese ? 'zh-CN' : 'en';
  const theme = dark ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
  }, [lang, theme]);

  useEffect(() => {
    if (!editor) return;
    if (embedded) {
      return connect(editor, value => {
        if (['en', 'zh', 'zh-CN'].includes(value)) setChinese(value !== 'en');
      }, value => {
        if (value === 'dark' || value === 'light') setDark(value === 'dark');
      });
    }
    if (draft.db) return watchDraft(editor, draft.db, setStatus);
  }, [editor, draft]);

  async function save(svg: boolean) {
    if (!editor || busy) return;
    setBusy(true);
    try {
      const base = (editor.getName() || 'whiteboard').replace(/[\\/:*?"<>|]/g, '-');
      if (svg) {
        const result = await render(editor, true);
        download(base + '.svg', result.svg, 'image/svg+xml');
      } else {
        download(base + '.excalidraw', snapshot(editor), 'application/vnd.excalidraw+json');
      }
    } catch (error) {
      editor.setToast({ message: error instanceof Error && error.message === 'empty' ? t.blank : t.error });
    } finally {
      setBusy(false);
    }
  }

  function licenses() {
    const inline = document.getElementById('notices')?.textContent;
    if (inline) download('THIRD_PARTY_LICENSES.txt', inline, 'text/plain;charset=utf-8');
    else window.open('./THIRD_PARTY_LICENSES.txt', '_blank', 'noopener');
  }

  return <>
    {!embedded && <header className="bar">
      <a className="brand" href="https://www.svguest.online" target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M2 9 10 3l8 6M5 10v6h10v-6M8 10V8.5h4V10M5 12h10M10 12v1.5"/>
        </svg>svguest
      </a>
      <span className="product">Excalidraw</span>
      <span className="status" role="status">{t[status]}</span>
      <div className="space" />
      <button className="text" title={t.language} onClick={() => {
        remember('lang', chinese ? 'en' : 'zh-CN');
        setChinese(!chinese);
      }}>{chinese ? 'EN' : '中文'}</button>
      <button className="icon" aria-label={t.theme} title={t.theme} onClick={() => {
        remember('theme', dark ? 'light' : 'dark');
        setDark(!dark);
      }}>
        <svg viewBox="0 0 20 20" aria-hidden="true">{dark
          ? <><circle cx="10" cy="10" r="4"/><path d="M10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4m-12.8 0L5 15M15 5l1.4-1.4"/></>
          : <path d="M16.9 12.4A7.4 7.4 0 0 1 7.6 3.1a7.4 7.4 0 1 0 9.3 9.3Z"/>}</svg>
      </button>
      <button className="icon" aria-label={t.about} title={t.about} onClick={() => about.current?.showModal()}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 9v5M10 6v.25"/></svg>
      </button>
      <span className="divider" />
      <button className="file" aria-label={t.save} title={t.saveTip} disabled={!editor || busy} onClick={() => save(false)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3h11l3 3v11H3zM6 3v5h7V3M6 17v-6h8v6"/></svg>
        <span>{t.save}</span>
      </button>
      <button className="primary" aria-label={t.export} disabled={!editor || busy} title={t.exportTip} onClick={() => save(true)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v10M6 8l4 4 4-4M3 12v4h14v-4"/></svg>
        <span>{t.export}</span><b>SVG</b>
      </button>
      <dialog ref={about} aria-label={t.about} onKeyDown={e => e.stopPropagation()}>
        <h2>svguest_excalidraw <small>v{__VERSION__}</small></h2>
        <div className="credits">Excalidraw {__EDITOR__} · MIT</div>
        <p>{t.note}</p><p>{t.open}</p>
        <footer>
          <a href="https://github.com/JieqiangHe/svguest_excalidraw" target="_blank" rel="noopener noreferrer">{t.source}</a>
          <button className="text" onClick={licenses}>{t.notices}</button>
          <div className="space" />
          <button className="primary" onClick={() => about.current?.close()}>{t.close}</button>
        </footer>
      </dialog>
    </header>}
    <main className="board">
      <Excalidraw excalidrawAPI={setEditor} langCode={lang} theme={theme}
        initialData={draft.initial} autoFocus aiEnabled={false} validateEmbeddable={false}
        UIOptions={{ canvasActions: { toggleTheme: false } }} />
    </main>
  </>;
}

async function start() {
  const draft = embedded ? {} : await openDraft();
  createRoot(document.getElementById('root')!).render(<App draft={draft} />);
}
void start();
