import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { notices } from './scripts/licenses.mjs';

const pkg = JSON.parse(readFileSync('package.json'));
const vendor = '/node_modules/@excalidraw/excalidraw/dist/';

// Customize the bundled Chinese tool hints, leaving the editor and drawing data untouched.
const hints = {
  canvasPanning: '按住空格键或鼠标中键拖动画布',
  linearElement: '拖动绘制直线，连续单击绘制折线',
  linearElementMulti: '单击最后一个点或按 Enter 键完成绘制',
  freeDraw: '拖动鼠标绘制，松开即可结束',
  text: '单击画布添加文字',
  text_selected: '双击或按 Enter 编辑文字',
  text_editing: '按 Esc 或 CtrlOrCmd+Enter 完成编辑',
  bindTextToElement: '按 Enter 添加文字',
  lockAngle: '按住 Shift 限制角度',
  resize: '按住 Shift 等比缩放，按住 Alt 从中心缩放',
  resizeImage: '按住 Shift 自由缩放，按住 Alt 从中心缩放',
  rotate: '按住 Shift 限制旋转角度',
  placeImage: '单击放置图片，或拖动设置图片大小',
};

const toolBar = {
  lock: '连续使用当前工具',
  freedraw: '自由绘制',
  eraser: '橡皮擦',
  hand: '平移画布',
  penMode: '手写笔模式（防误触）',
  mermaidToExcalidraw: '导入 Mermaid 图表',
};

// The editor already ships WOFF2 ranges. Keep the original bytes of only
// the ranges used in this SVG, without a second WASM pass or a network worker.
function fontData(bytes) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes], { type: 'font/woff2' }));
  });
}

export default defineConfig(({ mode }) => {
  const offline = mode === 'offline';
  return {
    base: './',
    optimizeDeps: {
      entries: ['index.html'],
      exclude: ['@excalidraw/excalidraw'],
      include: ['react', 'react-dom', 'react/jsx-runtime', 'lodash.throttle', 'lodash.debounce',
        'open-color', 'fuzzy', 'pica', 'png-chunk-text', 'png-chunks-extract', 'png-chunks-encode',
        'canvas-roundrect-polyfill', 'es6-promise-pool', 'image-blob-reduce',
        '@braintree/sanitize-url', '@excalidraw/laser-pointer', '@excalidraw/mermaid-to-excalidraw',
        '@radix-ui/react-popover', '@radix-ui/react-tabs', 'tunnel-rat', 'points-on-curve'],
    },
    define: {
      __VERSION__: JSON.stringify(pkg.version),
      __EDITOR__: JSON.stringify(pkg.dependencies['@excalidraw/excalidraw']),
    },
    esbuild: { legalComments: 'inline' },
    plugins: [{
      name: 'local-drawing-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/THIRD_PARTY_LICENSES.txt') {
            res.setHeader('Content-Type', 'text/plain;charset=utf-8');
            return res.end(notices());
          }
          if (/^\/fonts\/[\w-]+\/[\w.-]+\.woff2$/.test(req.url || '')) {
            req.url = vendor + 'prod' + req.url;
          }
          next();
        });
      },
      transform(code, id) {
        if (!id.includes(vendor) || !id.split('?')[0].endsWith('.js')) return;
        if (id.includes('/locales/zh-CN-')) {
          const name = code.match(/\b(\w+) as default\b/)?.[1];
          if (!name) throw Error('Unexpected Chinese locale module');
          return code + `
            Object.assign(${name}.hints, ${JSON.stringify(hints)});
            Object.assign(${name}.toolBar, ${JSON.stringify(toolBar)});
          `;
        }
        // Version 1.05 of Liberation Sans has different distribution terms.
        // Use the editor's local font protocol, just as it does for Helvetica.
        // The SDK always appends a CDN fallback, even with a local asset root.
        // Remove only that fallback. Use pagehide in browsers that retired unload.
        return code
          .replace(/(await this\.fetchFont\(\w+\);return await )\w+(\(\w+,\w+\))/, (_, before, args) =>
            before + '(' + fontData.toString() + ')' + args)
          .replace('await subsetWoff2GlyphsByCodepoints(', () => 'await (' + fontData.toString() + ')(')
          .replace(/return (\w+)\.push\(new URL\(\w+,\w+\.ASSETS_FALLBACK_URL\)\),\1\b/, 'return $1')
          .replace(/urls\.push\(new URL\(assetUrl, _?ExcalidrawFontFace\.ASSETS_FALLBACK_URL\)\);/, '')
          .replace('"unload" /* UNLOAD */', '"pagehide"')
          .replace(/(["'])unload\1,\s*this\.onUnload/g, '"pagehide",this.onUnload')
          .replaceAll('./fonts/Liberation/LiberationSans-Regular.woff2', 'local:')
          .replace(/import\("\.\/locales\/(?!zh-CN-|en-)[\w-]+\.js"\)/g, 'Promise.resolve({default:{}})');
      },
    }],
    build: {
      outDir: 'dist-web',
      target: 'es2022',
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: offline ? Number.MAX_SAFE_INTEGER : 4096,
      chunkSizeWarningLimit: 2500,
      rollupOptions: {
        output: { inlineDynamicImports: offline },
        onwarn(warning, warn) {
          if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return;
          warn(warning);
        },
      },
    },
  };
});
