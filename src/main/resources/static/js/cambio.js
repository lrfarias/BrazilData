(() => {
  const $ = id => document.getElementById(id);

  window.addEventListener('tema', () => {
    const tema = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    if (typeof aplicarTema === 'function') aplicarTema(tema);
  });

  function sincronizarUrlCambio() {
    if (!window.BDURL) return;
    BDURL.escrever({
      val: $('convVal')?.value || '1000',
      de: $('convDe')?.value || 'USD',
      para: $('convPara')?.value || 'BRL',
      a: $('gMoedaA')?.value || 'USD',
      b: $('gMoedaB')?.value || 'BRL'
    });
  }

  function baixarGraficoCambio() {
    if (!window.BDChart) return;
    const a = $('gMoedaA')?.value || 'USD';
    const b = $('gMoedaB')?.value || 'BRL';
    const per = typeof labelPeriodo === 'function' ? labelPeriodo() : '';

    if (typeof abaGraf !== 'undefined' && abaGraf === 'macro') {
      BDChart.baixarPNG('grafMacro', {
        titulo: `Termômetro Cambial vs. Dólar (${per})`,
        subtitulo: 'Variação acumulada de moedas globais e emergentes frente ao USD',
        fonte: 'Banco Central Europeu (Frankfurter)',
        nomeArquivo: `brasilemdados-termometro-cambio-${a}-${b}`
      });
    } else if (typeof abaGraf !== 'undefined' && abaGraf === 'saz') {
      BDChart.baixarPNG('grafSazonal', {
        titulo: `Desempenho Sazonal Histórico (${a}/${b})`,
        subtitulo: 'Variação mensal acumulada por ano (2021 até o ano atual)',
        fonte: 'Banco Central Europeu (Frankfurter)',
        nomeArquivo: `brasilemdados-sazonalidade-${a}-${b}`
      });
    } else if (typeof abaGraf !== 'undefined' && abaGraf === 'sinal') {
      BDChart.mostrarToast('Selecione Evolução, Termômetro ou Sazonalidade para exportar PNG.');
    } else {
      BDChart.baixarPNG('grafMoedas', {
        titulo: $('titGraf')?.textContent || `Evolução Cambial ${a}/${b}`,
        subtitulo: $('subGraf')?.textContent || '',
        fonte: 'Banco Central Europeu (Frankfurter) • AwesomeAPI (intradiário)',
        nomeArquivo: `brasilemdados-cambio-${a}-${b}`
      });
    }
  }

  function citarCambioABNT(btn) {
    if (!window.BDChart) return;
    const a = $('gMoedaA')?.value || 'USD';
    const b = $('gMoedaB')?.value || 'BRL';
    BDChart.copiarABNT({
      titulo: `Conversor de Moedas e Série Histórica Cambial (${a}/${b})`,
      fonteOficial: 'Banco Central Europeu (Frankfurter), AwesomeAPI e ExchangeRate-API'
    }, btn);
  }

  function montarVoceSabiaCambio() {
    if (!window.BDVoceSabia) return;
    const a = $('gMoedaA')?.value || 'USD';
    const b = $('gMoedaB')?.value || 'BRL';
    const val = $('convVal')?.value || '1000';
    const notas = [
      {
        tag: 'LEITURA CRUZADA',
        titulo: 'Câmbio comercial vs. custo final na ponta',
        texto: `A cotação de tela mostra a paridade de mercado (<strong>${a}/${b}</strong>), mas o custo efetivo de uma operação muda conforme o canal, IOF e spread bancário. Para compras e contratos indexados a preço no atacado ou commodities, vale cruzar o câmbio com <strong>Inflação (IGP-M × IPCA)</strong> e <strong>Juros (Selic)</strong>.`,
        ref: 'BCE (Frankfurter) • AwesomeAPI • ExchangeRate-API',
        linkHref: '/inflacao',
        linkTexto: 'Cruzar com Inflação e IGP-M'
      },
      {
        tag: 'DINÂMICA GLOBAL',
        titulo: 'Força global do Dólar vs. movimento doméstico',
        texto: `Use a aba <strong>Termômetro: Dólar ou Real?</strong> no gráfico ao lado para checar se as moedas se movem em bloco frente ao USD ou se há descolamento local no par <strong>${a}/${b}</strong> com base em <strong>${val}</strong> unidades.`,
        ref: 'Série histórica diária • BCE',
        linkHref: '/simulador-selic',
        linkTexto: 'Ver juros e política monetária'
      }
    ];
    BDVoceSabia.render('bdVoceSabiaCambio', notas);
  }

  // Envolve converter() e troca de moedas para manter a URL sincronizada ao vivo
  if (typeof window.converter === 'function') {
    const _converter = window.converter;
    window.converter = (...args) => {
      const r = _converter.apply(window, args);
      sincronizarUrlCambio();
      return r;
    };
  }

  Object.assign(window, {
    baixarGraficoCambio,
    citarCambioABNT,
    sincronizarUrlCambio
  });

  const optsHist = HIST_MOEDAS.map(c => `<option value="${c}">${labelMoeda(c)}</option>`).join('');
  $('gMoedaA').innerHTML = optsHist;
  $('gMoedaB').innerHTML = optsHist;

  const estadoUrl = window.BDURL
    ? BDURL.ler({ val: '1000', de: 'USD', para: 'BRL', a: 'USD', b: 'BRL' })
    : { val: '1000', de: 'USD', para: 'BRL', a: 'USD', b: 'BRL' };

  if ($('convVal') && estadoUrl.val) $('convVal').value = estadoUrl.val;
  if ($('gMoedaA') && HIST_MOEDAS.includes(String(estadoUrl.a).toUpperCase())) {
    $('gMoedaA').value = String(estadoUrl.a).toUpperCase();
  } else {
    $('gMoedaA').value = 'USD';
  }
  if ($('gMoedaB') && HIST_MOEDAS.includes(String(estadoUrl.b).toUpperCase())) {
    $('gMoedaB').value = String(estadoUrl.b).toUpperCase();
  } else {
    $('gMoedaB').value = 'BRL';
  }

  $('gMoedaA')?.addEventListener('change', sincronizarUrlCambio);
  $('gMoedaB')?.addEventListener('change', sincronizarUrlCambio);
  $('convDe')?.addEventListener('change', sincronizarUrlCambio);
  $('convPara')?.addEventListener('change', sincronizarUrlCambio);

  const hoje = dataISO(0);
  if ($('dtInicio')) { $('dtInicio').max = hoje; $('dtInicio').value = dataISO(90); }
  if ($('dtFim')) { $('dtFim').max = hoje; $('dtFim').value = hoje; }

  carregarTaxasAoVivo(true);
  if (typeof atualizarTempoRealAwesome === 'function') atualizarTempoRealAwesome();
  carregarVariacoesDia();
  carregarGrafico();
  carregarRetrospectivo();
  montarVoceSabiaCambio();

  setInterval(() => {
    carregarTaxasAoVivo(false);
    if (typeof atualizarTempoRealAwesome === 'function') atualizarTempoRealAwesome();
  }, 30000);
})();