// Only for pages opened from disk (file://). Cesium starts its workers with a two-line script that imports the real code from
// another blob, and browsers refuse that import when the page has no web address. This puts the two pieces in one script.
(() => {
  const { Blob: NativeBlob, Worker: NativeWorker } = window;
  const texts = new Map();
  const create = URL.createObjectURL.bind(URL);
  window.Blob = class Blob extends NativeBlob {
    constructor(parts = [], options) { super(parts, options); if (/javascript/.test(this.type) && parts.every((p) => typeof p === 'string')) this.text0 = parts.join(''); }
  };
  URL.createObjectURL = (blob) => { const url = create(blob); if (blob.text0) texts.set(url, blob.text0); return url; };
  window.Worker = class Worker extends NativeWorker {
    constructor(url, options) {
      const code = texts.get(String(url))?.replace(/importScripts\("(blob:[^"]+)"\);/g, (line, inner) => texts.get(inner) ?? line);
      super(code ? create(new NativeBlob([code], { type: 'text/javascript' })) : url, options);
    }
  };
})();
