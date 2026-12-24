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
  save: 'Save', saveTip: 'Save an editable .excalidraw file',
  export: 'Export SVG', exportTip: 'Export a transparent SVG. Drag it back onto the canvas to edit it.',
  language: 'Language', light: 'Switch to light mode', dark: 'Switch to dark mode',
  saving: 'Saving draft', saved: 'Draft saved', session: 'Save manually', empty: '',
  draftTip: 'This draft is stored in this browser. Save a file to keep a separate copy.',
  sessionTip: 'Autosave is unavailable. Save a file before closing this page.',
  blank: 'The canvas is empty. Add a shape or text to export an SVG.',
  error: 'Could not save the file. Please try again.',
  about: 'About', close: 'Close', website: 'Website', feedback: 'Feedback', notices: 'Licenses',
  copy: 'Copy version number', copied: 'Copied', integration: 'integration',
  thanks: 'Thanks to the ', team: 'Excalidraw team',
};
const zh: typeof en = {
  save: '保存', saveTip: '保存为可编辑的 .excalidraw 文件',
  export: '导出 SVG', exportTip: '导出的 SVG 背景透明，拖回画布即可继续编辑。',
  language: '界面语言', light: '切换到浅色模式', dark: '切换到深色模式',
  saving: '正在保存草稿', saved: '草稿已保存', session: '请手动保存', empty: '',
  draftTip: '草稿只保存在当前浏览器中。点击“保存”可另存为文件。',
  sessionTip: '无法自动保存草稿。关闭页面前，请先保存文件。',
  blank: '画布为空，无法导出 SVG。', error: '文件保存失败，请重试。',
  about: '关于', close: '关闭', website: '官方网站', feedback: '问题反馈', notices: '开源许可',
  copy: '复制版本号', copied: '已复制', integration: '集成版',
  thanks: '致谢 ', team: 'Excalidraw 团队',
};

const repo = 'https://github.com/JieqiangHe/svguest_excalidraw';

function About({ t }: { t: typeof en }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyVersion() {
    const version = dialog.current?.querySelector('.version');
    try {
      await navigator.clipboard.writeText('Excalidraw v' + __EDITOR__);
      if (dialog.current?.open) setCopied(true);
    } catch {
      // Leave the number selected for manual copying if clipboard access is denied.
      if (version && dialog.current?.open) window.getSelection()?.selectAllChildren(version);
    }
  }

  function licenses() {
    const inline = document.getElementById('notices')?.textContent;
    if (inline) download('THIRD_PARTY_LICENSES.txt', inline, 'text/plain;charset=utf-8');
    else window.open('./THIRD_PARTY_LICENSES.txt', '_blank', 'noopener');
  }

  return <>
    <button className="info" aria-label={t.about} aria-haspopup="dialog" title={t.about}
      onClick={() => dialog.current?.showModal()}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25"/><path d="M8 7.5v3.6M8 4.8V5"/>
      </svg>
      <span>{t.about}</span>
    </button>
    <dialog ref={dialog} className="about" aria-labelledby="about-title"
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      onClose={() => setCopied(false)} onKeyDown={e => e.stopPropagation()}>
      <div className="sheet">
        <button className="close" aria-label={t.close} title={t.close + ' (Esc)'} onClick={() => dialog.current?.close()}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>
        </button>
        <div className="heading">
          <h2 id="about-title">Excalidraw</h2>
          <button className="version" title={t.copy} aria-label={t.copy} onClick={copyVersion}>
            <span aria-live="polite">{copied ? t.copied + ' ✓' : 'v' + __EDITOR__}</span>
          </button>
        </div>
        <div className="links">
          <a href="https://excalidraw.com/" target="_blank" rel="noopener noreferrer">{t.website}</a>
          <span aria-hidden="true">·</span>
          <a href={repo} target="_blank" rel="noopener noreferrer">GitHub</a>
          <span aria-hidden="true">·</span>
          <a href={repo + '/issues'} target="_blank" rel="noopener noreferrer">{t.feedback}</a>
          <span aria-hidden="true">·</span>
          <button onClick={licenses}>{t.notices}</button>
        </div>
        <div className="credits">
          <div>{t.thanks}<a href="https://github.com/excalidraw/excalidraw" target="_blank" rel="noopener noreferrer">{t.team}</a></div>
          <div><a href="https://www.svguest.online/" target="_blank" rel="noopener noreferrer">svguest</a> {t.integration} v{__VERSION__}</div>
          <div>© 2026 Jieqiang He · <a href={repo + '/blob/main/LICENSE'} target="_blank" rel="noopener noreferrer">MIT</a></div>
        </div>
      </div>
    </dialog>
  </>;
}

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

  function setLanguage(value: 'en' | 'zh-CN') {
    remember('lang', value);
    setChinese(value === 'zh-CN');
  }

  const themeAction = dark ? t.light : t.dark;

  return <>
    {!embedded && <header className="bar">
      <span className="product">Excalidraw</span>
      <span className="divider" />
      <button className="file" aria-label={t.save} title={t.saveTip} disabled={!editor || busy} onClick={() => save(false)}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 1.75h7.75l3.5 3.5V13A1.25 1.25 0 0 1 13 14.25H3A1.25 1.25 0 0 1 1.75 13V3A1.25 1.25 0 0 1 3 1.75Z"/>
          <path d="M5 2v3.5h5V2M5 14V9h6v5"/>
        </svg>
        <span>{t.save}</span>
      </button>
      <button className="primary" aria-label={t.export} title={t.exportTip} disabled={!editor || busy} onClick={() => save(true)}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 10V1.75m-3.25 3.2L8 1.7l3.25 3.25M2 8.5v4.25A1.25 1.25 0 0 0 3.25 14h9.5A1.25 1.25 0 0 0 14 12.75V8.5"/>
        </svg>
        <span>{t.export}</span><b>SVG</b>
      </button>
      <span className={'status ' + status} role="status" title={status === 'session' ? t.sessionTip : t.draftTip}>
        {status === 'saved' && <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2.75 8.25 3.5 3.5 7-7.5"/></svg>}
        {status === 'session' && <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.75 15 14H1ZM8 6v3.5m0 2v.1"/></svg>}
        <span>{t[status]}</span>
      </span>
      <div className="language" role="group" aria-label={t.language}>
        <button lang="en" title="English" aria-label="English" aria-pressed={!chinese} onClick={() => setLanguage('en')}>EN</button>
        <button lang="zh-CN" title="简体中文" aria-label="简体中文" aria-pressed={chinese} onClick={() => setLanguage('zh-CN')}>中文</button>
      </div>
      <button className="theme" aria-label={themeAction} title={themeAction} onClick={() => {
        remember('theme', dark ? 'light' : 'dark');
        setDark(!dark);
      }}>
        <svg viewBox="0 0 16 16" aria-hidden="true">{dark
          ? <><circle cx="8" cy="8" r="3.1"/><path d="M8 1v1.4M8 13.6V15M1 8h1.4M13.6 8H15M3 3l1 1m8 8 1 1M3 13l1-1m8-8 1-1"/></>
          : <path d="M14.25 9.25A6.35 6.35 0 0 1 6.75 1.75a6.32 6.32 0 1 0 7.5 7.5Z"/>}</svg>
      </button>
      <About t={t} />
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
