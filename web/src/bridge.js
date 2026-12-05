import { DemoSource } from './demo.js';
import { guessLang } from './i18n.js';

class HostSource {
  constructor(webview) {
    this.webview = webview;
    this.sent = [];
    this.handlers = [];
    webview.addEventListener('message', e => {
      const msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      for (const fn of this.handlers) fn(msg);
    });
  }

  onMessage(fn) { this.handlers.push(fn); }

  start() { this.send({ type: 'ready' }); }

  send(msg) {
    this.sent.push(msg);
    if (this.sent.length > 200) this.sent.splice(0, this.sent.length - 200);
    this.webview.postMessage(msg);
  }
}

export function connect(version) {
  const params = new URLSearchParams(location.search);
  const webview = window.chrome?.webview;
  if (webview && !params.has('demo')) return { source: new HostSource(webview), host: true };
  return { source: new DemoSource(params.get('demo') || 'live', version, { lang: params.get('lang'), uiLang: params.get('ui') || guessLang(), update: params.get('update') }), host: false };
}
