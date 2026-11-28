(() => {
  const isFile = location.protocol === 'file:';

  async function fetchJson(url, { timeoutMs = 8000, headers = {} } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: { Accept: 'application/json', ...headers }
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchWithFallback(urls, opts = {}) {
    let ultimoErro = new Error('Nenhuma URL disponível');
    for (const url of urls.filter(Boolean)) {
      try {
        return await fetchJson(url, opts);
      } catch (e) {
        ultimoErro = e;
      }
    }
    throw ultimoErro;
  }

  // Consultas padronizadas usando o proxy do Spring Boot + fallback direto
  const sidra = (path, opts = {}) => {
    const limpo = path.startsWith('/') ? path : '/' + path;
    const urls = [
      !isFile ? `/api/ibge/sidra?path=${encodeURIComponent(limpo)}` : null,
      `https://apisidra.ibge.gov.br${limpo}`
    ];
    return fetchWithFallback(urls, { timeoutMs: 10000, ...opts });
  };

  const bcb = (id, ultimos = 24, opts = {}) => {
    const qtd = Math.max(1, Math.min(Number(ultimos) || 24, 360));
    const urls = [
      !isFile ? `/api/bcb/serie/${id}?ultimos=${qtd}` : null,
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${id}/dados/ultimos/${qtd}?formato=json`
    ];
    return fetchWithFallback(urls, { timeoutMs: 8000, ...opts });
  };

  const cambio = (pares = 'USD-BRL,EUR-BRL,GBP-BRL,BTC-BRL', opts = {}) => {
    const limpos = String(pares).replace(/[^A-Za-z,-]/g, '');
    const urls = [
      !isFile ? `/api/mercado/cambio-live?pares=${encodeURIComponent(limpos)}` : null,
      `https://economia.awesomeapi.com.br/json/last/${limpos}`,
      'https://open.er-api.com/v6/latest/BRL'
    ];
    return fetchWithFallback(urls, { timeoutMs: 7000, ...opts });
  };

  // Helpers visuais padronizados para loading e erro sem quebrar a tela
  const setLoading = (el, linhas = 3) => {
    if (!el) return;
    el.innerHTML = `<div class="space-y-2 animate-pulse py-2">${
      Array.from({ length: linhas }, () =>
        '<div class="h-3.5 rounded din-secondary-bg w-full"></div>'
      ).join('')
    }</div>`;
  };

  const setError = (el, msg, onRetry) => {
    if (!el) return;
    el.innerHTML = `
      <div class="rounded-xl din-secondary-bg border din-border p-4 text-center space-y-2.5">
        <p class="text-xs din-text-muted">${msg || 'Não foi possível carregar os dados no momento.'}</p>
        ${onRetry ? '<button type="button" data-bd-retry class="din-btn px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer">Tentar novamente</button>' : ''}
      </div>`;
    const btn = el.querySelector('[data-bd-retry]');
    if (btn && typeof onRetry === 'function') btn.onclick = onRetry;
  };

  window.BDAPI = { fetchJson, fetchWithFallback, sidra, bcb, cambio, setLoading, setError };
})();