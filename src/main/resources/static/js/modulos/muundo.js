(() => {
  const $ = id => document.getElementById(id);

  function baixarParceirosPNG() {
    if (!window.BDChart) return;
    const pais = $('rxNome')?.textContent || 'País';
    BDChart.baixarPNG('grafParceiros', {
      titulo: `Principais Parceiros Comerciais — ${pais}`,
      subtitulo: 'Participação percentual no comércio bilateral',
      fonte: 'UN Comtrade / OEC',
      nomeArquivo: `brasilemdados-parceiros-${pais.toLowerCase().replace(/\s+/g, '-')}`
    });
  }

  function baixarHistMundoPNG() {
    if (!window.BDChart) return;
    const pais = $('rxNome')?.textContent || 'País';
    const sel = $('histSerieTipo');
    const serieTxt = sel ? sel.options[sel.selectedIndex].text : 'Série histórica';
    BDChart.baixarPNG('grafMiniPais', {
      titulo: `${pais} — ${serieTxt}`,
      subtitulo: 'Série histórica observada',
      fonte: sel?.value === 'moeda' ? 'Banco Central Europeu (Frankfurter)' : 'Banco Mundial (API v2)',
      nomeArquivo: `brasilemdados-historico-${pais.toLowerCase().replace(/\s+/g, '-')}`
    });
  }

  function baixarCompMundoPNG() {
    if (!window.BDChart) return;
    const sel = $('compGrafMetrica');
    const metrica = sel ? sel.options[sel.selectedIndex].text.replace('Gráfico: ', '') : 'Comparativo';
    BDChart.baixarPNG('grafComparador', {
      titulo: `Comparador Multi-País — ${metrica}`,
      subtitulo: 'Indicadores macroeconômicos internacionais',
      fonte: 'Banco Mundial (API v2) · PNUD · BCE',
      nomeArquivo: 'brasilemdados-comparador-global'
    });
  }

  function citarMundoABNT(btn) {
    if (!window.BDChart) return;
    const pais = $('rxNome')?.textContent || 'Panorama Global';
    BDChart.copiarABNT({
      titulo: `Panorama Econômico Global e Indicadores de ${pais}`,
      fonteOficial: 'Banco Mundial (API v2), PNUD, UN Comtrade e Banco Central Europeu'
    }, btn);
  }

  function montarVoceSabiaMundo() {
    if (!window.BDVoceSabia) return;
    const pais = $('rxNome')?.textContent || 'Brasil';
    const iso = $('rxIso')?.textContent || 'BRA';
    const c1 = $('cmp1')?.value || 'BRA';
    const c2 = $('cmp2')?.value || 'USA';

    const notas = [
      {
        tag: 'LEITURA CRUZADA',
        titulo: 'PIB nominal e PIB per capita contam histórias distintas',
        texto: `Um país pode ter um PIB total elevado pelo tamanho da população ou da escala produtiva, mas apresentar PIB per capita diferente quando dividido pelo número de habitantes. Ao inspecionar <strong>${pais} (${iso})</strong>, vale comparar o tamanho agregado com a renda média e a vocação setorial.`,
        ref: 'Banco Mundial (API v2) & PNUD',
        linkHref: '/terminal-pib',
        linkTexto: 'Comparar com PIB estadual no Brasil'
      },
      {
        tag: 'COMPARADOR GLOBAL',
        titulo: 'Contrastes entre economias no comparador multi-país',
        texto: `O comparador está configurado com <strong>${c1}</strong> e <strong>${c2}</strong> — alterne entre PIB nominal, PIB em PPC, IDH, Gini e carga tributária para ver como cada métrica muda o ranking relativo entre países.`,
        ref: 'Banco Mundial · PNUD · UN Comtrade · BCE',
        linkHref: '/cambio',
        linkTexto: 'Ver câmbio e paridade global'
      }
    ];

    BDVoceSabia.render('bdVoceSabiaMundo', notas);
  }

  function sincronizarUrlMundo() {
    if (!window.BDURL) return;
    const iso = $('rxIso')?.textContent?.trim();
    if (iso) BDURL.escrever({ pais: iso });
  }

  Object.assign(window, {
    baixarParceirosPNG,
    baixarHistMundoPNG,
    baixarCompMundoPNG,
    citarMundoABNT,
    montarVoceSabiaMundo
  });

  // Observa mudanças no título/ISO do painel lateral para atualizar URL e notas cruzadas
  const alvoRx = $('rxNome');
  if (alvoRx && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => {
      sincronizarUrlMundo();
      montarVoceSabiaMundo();
    });
    obs.observe(alvoRx, { childList: true, characterData: true, subtree: true });
  }

  $('cmp1')?.addEventListener('change', montarVoceSabiaMundo);
  $('cmp2')?.addEventListener('change', montarVoceSabiaMundo);
  $('cmp3')?.addEventListener('change', montarVoceSabiaMundo);

  if (window.BDURL) {
    const { pais } = BDURL.ler({ pais: '' });
    if (pais && typeof window.buscarPais === 'function') {
      const inp = $('inpBuscaPais');
      if (inp) {
        inp.value = pais;
        setTimeout(() => window.buscarPais(pais), 400);
      }
    }
  }

  montarVoceSabiaMundo();
})();