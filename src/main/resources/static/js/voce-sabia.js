(() => {
  function montarCard(item, { onCycle, total = 1 } = {}) {
    const tag = item.tag || 'LEITURA CRUZADA';
    const titulo = item.titulo || 'Você Sabia?';
    const texto = item.texto || '';
    const ref = item.ref || '';
    const linkHref = item.linkHref || '';
    const linkTexto = item.linkTexto || 'Explorar módulo';

    return `
      <div class="din-card-bg border din-border rounded-xl p-4 sm:p-5 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#16C784]/15 din-green border border-[#16C784]/30">${tag}</span>
            <h3 class="text-sm font-bold din-text-main">${titulo}</h3>
          </div>
          ${onCycle && total > 1
            ? `<button type="button" data-vs-next class="text-[11px] font-semibold din-secondary-bg border din-border px-2.5 py-1 rounded-md din-text-main hover:border-[#16C784] transition cursor-pointer">Próxima nota →</button>`
            : ''}
        </div>
        <p class="text-xs din-text-main leading-relaxed">${texto}</p>
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t din-border text-[11px] din-text-muted">
          <span>${ref}</span>
          ${linkHref ? `<a href="${linkHref}" class="font-semibold din-green hover:underline">${linkTexto} →</a>` : ''}
        </div>
      </div>`;
  }

  function render(containerId, items = []) {
    const el = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    if (!el || !Array.isArray(items) || !items.length) return;

    let idx = 0;
    const pintar = () => {
      const atual = items[idx % items.length];
      el.innerHTML = montarCard(atual, {
        total: items.length,
        onCycle: items.length > 1
      });
      const btn = el.querySelector('[data-vs-next]');
      if (btn) {
        btn.onclick = () => {
          idx = (idx + 1) % items.length;
          pintar();
        };
      }
    };

    pintar();
    return { atualizar: (novosItens) => { items = novosItens || items; idx = 0; pintar(); } };
  }

  window.BDVoceSabia = { render };
})();