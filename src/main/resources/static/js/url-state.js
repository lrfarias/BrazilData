(() => {
  function ler(defaults = {}) {
    const qs = new URLSearchParams(location.search);
    const out = { ...defaults };
    for (const [k, defVal] of Object.entries(defaults)) {
      if (!qs.has(k)) continue;
      const raw = qs.get(k);
      if (typeof defVal === 'number') {
        const n = Number(String(raw).replace(',', '.'));
        if (!Number.isNaN(n)) out[k] = n;
      } else if (typeof defVal === 'boolean') {
        out[k] = raw === 'true' || raw === '1';
      } else if (raw !== null && raw !== '') {
        out[k] = raw;
      }
    }
    return out;
  }

  function escrever(params = {}, { replace = true } = {}) {
    const qs = new URLSearchParams(location.search);
    for (const [k, val] of Object.entries(params)) {
      if (val === undefined || val === null || val === '') qs.delete(k);
      else qs.set(k, String(val));
    }
    const query = qs.toString();
    const novaUrl = `${location.pathname}${query ? '?' + query : ''}${location.hash || ''}`;
    try {
      if (replace) history.replaceState(null, '', novaUrl);
      else history.pushState(null, '', novaUrl);
    } catch {}
  }

  function linkAtual(params = {}) {
    const qs = new URLSearchParams(location.search);
    for (const [k, val] of Object.entries(params)) {
      if (val === undefined || val === null || val === '') qs.delete(k);
      else qs.set(k, String(val));
    }
    const query = qs.toString();
    return `${location.origin}${location.pathname}${query ? '?' + query : ''}`;
  }

  window.BDURL = { ler, escrever, linkAtual };
})();