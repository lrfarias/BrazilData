(() => {
  const $ = id => document.getElementById(id);
  const fmtBRL = (v, d = 2) => window.BDFmt ? BDFmt.brl(v, d) : Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtNum = (v, d = 2) => window.BDFmt ? BDFmt.num(v, d) : Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  let serieIpca = [];
  let serieIgpm = [];
  let serieIpca12 = [];
  let serieSm = [];
  let dadosGrupos = null;
  let ultimoCalculo = null;

  let abaAnalise = 'indices';
  let horizonteMeses = 999;

  let chartErosao = null, chartIndices = null, chartSalario = null, chartGrupos = null;

  window.addEventListener('tema', () => {
    if (serieIpca.length) {
      recalcularCorrecao();
      desenharAbaAnalise();
    }
  });

  function janelaDatasBcb(meses = 116) {
    const fim = new Date();
    const ini = new Date(fim.getFullYear(), fim.getMonth() - Math.min(meses, 118), 1);
    const fmt = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    return { dataInicial: fmt(ini), dataFinal: fmt(fim) };
  }

  function normalizarSgs(json) {
    if (!Array.isArray(json)) return [];
    return json.map(item => {
      const partes = String(item.data || '').split('/');
      if (partes.length !== 3) return null;
      const [, mm, yyyy] = partes;
      const val = parseFloat(String(item.valor).replace(',', '.'));
      if (Number.isNaN(val)) return null;
      return {
        ym: `${yyyy}-${mm}`,
        label: `${MESES_CURTOS[Number(mm) - 1]}/${yyyy.slice(2)}`,
        data: item.data,
        v: val
      };
    }).filter(Boolean);
  }

  async function buscarSgs(codigo, meses = 116) {
    const { dataInicial, dataFinal } = janelaDatasBcb(meses);
    const lim = Math.min(meses, 118);
    const urls = [
      location.protocol !== 'file:' ? `/api/bcb/serie/${codigo}?ultimos=${lim}` : null,
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${encodeURIComponent(dataInicial)}&dataFinal=${encodeURIComponent(dataFinal)}`,
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/${lim}?formato=json`
    ];
    const json = await BDAPI.fetchWithFallback(urls, { timeoutMs: 9000 });
    const dados = normalizarSgs(json);
    if (!dados.length) throw new Error(`SGS ${codigo} vazio`);
    return dados;
  }

  async function buscarIpcaSidra(variavel = 63, ultimos = 120) {
    const json = await BDAPI.sidra(`/values/t/1737/n1/all/v/${variavel}/p/last%20${ultimos}`);
    if (!Array.isArray(json) || json.length < 2) throw new Error('SIDRA 1737 vazio');
    return json.slice(1).map(row => {
      const cod = String(row.D3C || '');
      const val = parseFloat(String(row.V || '').replace(',', '.'));
      if (cod.length !== 6 || Number.isNaN(val)) return null;
      const yyyy = cod.slice(0, 4), mm = cod.slice(4, 6);
      return {
        ym: `${yyyy}-${mm}`,
        label: `${MESES_CURTOS[Number(mm) - 1]}/${yyyy.slice(2)}`,
        data: `01/${mm}/${yyyy}`,
        v: val
      };
    }).filter(Boolean);
  }

  function calcularAcumulado12m(serieMensal) {
    const out = [];
    for (let i = 11; i < serieMensal.length; i++) {
      let fator = 1;
      for (let k = i - 11; k <= i; k++) fator *= (1 + serieMensal[k].v / 100);
      out.push({ ym: serieMensal[i].ym, label: serieMensal[i].label, v: (fator - 1) * 100 });
    }
    return out;
  }

  function popularSelectsDatas() {
    const tipo = $('calcIndice').value;
    const base = (tipo === 'igpm' && serieIgpm.length) ? serieIgpm : serieIpca;
    if (!base.length) return;

    const htmlOpts = base.map(x => `<option value="${x.ym}">${x.label} (${x.ym.slice(0, 4)})</option>`).join('');
    $('calcIni').innerHTML = htmlOpts;
    $('calcFim').innerHTML = htmlOpts;

    const idxFim = base.length - 1;
    $('calcIni').value = base[0].ym;
    $('calcFim').value = base[idxFim].ym;
  }

  function atalhoCalc(meses) {
    const base = $('calcIndice').value === 'igpm' && serieIgpm.length ? serieIgpm : serieIpca;
    if (!base.length) return;
    const idxFim = base.length - 1;
    const idxIni = meses >= base.length ? 0 : Math.max(0, idxFim - meses);
    $('calcIni').value = base[idxIni].ym;
    $('calcFim').value = base[idxFim].ym;
    recalcularCorrecao();
  }

  function recalcularCorrecao() {
    const tipo = $('calcIndice').value;
    const base = (tipo === 'igpm' && serieIgpm.length) ? serieIgpm : serieIpca;
    if (!base.length) return;

    const valorOrig = Math.max(1, parseFloat($('calcValor').value) || 0);
    if (window.BDURL) {
      BDURL.escrever({ valor: valorOrig, indice: tipo });
    }
    let ymIni = $('calcIni').value;
    let ymFim = $('calcFim').value;

    if (ymIni > ymFim) {
      const tmp = ymIni; ymIni = ymFim; ymFim = tmp;
      $('calcIni').value = ymIni;
      $('calcFim').value = ymFim;
    }

    const trecho = base.filter(x => x.ym >= ymIni && x.ym <= ymFim);
    if (!trecho.length) return;

    const labels = [], serieCorrigida = [], seriePoderCompra = [];
    let fator = 1;

    trecho.forEach((item, idx) => {
      if (idx > 0 || trecho.length === 1) {
        fator *= (1 + item.v / 100);
      }
      labels.push(item.label);
      serieCorrigida.push(Number((valorOrig * fator).toFixed(2)));
      seriePoderCompra.push(Number((valorOrig / fator).toFixed(2)));
    });

    const inflacaoAcum = (fator - 1) * 100;
    const valorCorrigido = valorOrig * fator;
    const poderResidual = valorOrig / fator;
    const perdaRealPct = (1 - (1 / fator)) * 100;
    const nomeIndice = (tipo === 'igpm' && serieIgpm.length) ? 'IGP-M (FGV)' : 'IPCA (IBGE)';

    $('resCorrigido').textContent = fmtBRL(valorCorrigido);
    $('resAcumulado').textContent = `${nomeIndice} acumulado: ${inflacaoAcum >= 0 ? '+' : ''}${fmtNum(inflacaoAcum, 2)}% (${trecho.length} meses)`;
    $('resErosao').textContent = fmtBRL(poderResidual);
    $('resPerdaPct').textContent = `Perda real de poder de compra: -${fmtNum(perdaRealPct, 1)}%`;

    $('leituraCalc').innerHTML = `Entre <strong>${trecho[0].label}</strong> e <strong>${trecho[trecho.length - 1].label}</strong>, o <strong>${nomeIndice}</strong> acumulou <strong class="din-red">${fmtNum(inflacaoAcum, 2)}%</strong>. Para manter o mesmo poder de compra de <strong>${fmtBRL(valorOrig)}</strong> na data inicial, você precisa hoje de <strong class="din-green">${fmtBRL(valorCorrigido)}</strong>. Se o dinheiro ficou parado sem render, hoje ele compra o equivalente a <strong class="din-red">${fmtBRL(poderResidual)}</strong> daquela época.`;

    ultimoCalculo = { trecho, labels, serieCorrigida, seriePoderCompra, valorOrig, nomeIndice, tipo };

    if (chartErosao) chartErosao.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: val => fmtBRL(val, 0) })
      : { responsive: true, maintainAspectRatio: false };

    chartErosao = new Chart($('grafErosao'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Valor corrigido (${nomeIndice.split(' ')[0]})`,
            data: serieCorrigida,
            borderColor: '#16C784',
            backgroundColor: 'rgba(22,199,132,0.08)',
            fill: true,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.2
          },
          {
            label: 'Poder de compra (dinheiro parado)',
            data: seriePoderCompra,
            borderColor: '#EA3943',
            backgroundColor: 'rgba(234,57,67,0.07)',
            fill: true,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.2
          }
        ]
      },
      options: opts
    });
  }

  function setAbaAnalise(aba) {
    abaAnalise = aba;
    const on = 'px-3 py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'px-3 py-1.5 rounded-md din-text-muted hover:din-text-main transition cursor-pointer';
    $('abaIndices').className = aba === 'indices' ? on : off;
    $('abaSalario').className = aba === 'salario' ? on : off;
    $('abaGrupos').className = aba === 'grupos' ? on : off;

    $('viewIndices').classList.toggle('hidden', aba !== 'indices');
    $('viewSalario').classList.toggle('hidden', aba !== 'salario');
    $('viewGrupos').classList.toggle('hidden', aba !== 'grupos');
    $('ctrlHorizonte').classList.toggle('hidden', aba === 'grupos');

    desenharAbaAnalise();
  }

  function setHorizonte(meses) {
    horizonteMeses = meses;
    const on = 'px-2.5 py-1 rounded-md din-card-bg din-text-main border din-border cursor-pointer';
    const off = 'px-2.5 py-1 rounded-md din-text-muted cursor-pointer';
    $('h1a').className = meses === 12 ? on : off;
    $('h3a').className = meses === 36 ? on : off;
    $('h5a').className = meses === 60 ? on : off;
    $('hTudo').className = meses === 999 ? on : off;
    desenharAbaAnalise();
  }

  function desenharAbaAnalise() {
    if (abaAnalise === 'indices') desenharIndices12m();
    else if (abaAnalise === 'salario') desenharSalarioVsInflacao();
    else if (abaAnalise === 'grupos') {
      if (dadosGrupos) desenharGrupos();
      else carregarGruposIbge();
    }
  }

  function desenharIndices12m() {
    if (!serieIpca.length) return;
    const ipca12 = calcularAcumulado12m(serieIpca);
    const igpm12 = serieIgpm.length ? calcularAcumulado12m(serieIgpm) : [];
    const mapIgpm = Object.fromEntries(igpm12.map(x => [x.ym, x.v]));

    let base = ipca12.map(x => ({
      label: x.label,
      ipca: Number(x.v.toFixed(2)),
      igpm: mapIgpm[x.ym] !== undefined ? Number(mapIgpm[x.ym].toFixed(2)) : null
    }));
    if (horizonteMeses < base.length) base = base.slice(-horizonteMeses);

    const datasets = [
      { label: 'IPCA 12 meses (%)', data: base.map(x => x.ipca), borderColor: '#16C784', backgroundColor: 'rgba(22,199,132,0.08)', fill: true, borderWidth: 2.2, pointRadius: 0, tension: 0.2 }
    ];
    if (igpm12.length) {
      datasets.push({ label: 'IGP-M 12 meses (%)', data: base.map(x => x.igpm), borderColor: '#F59E0B', borderWidth: 2, pointRadius: 0, tension: 0.2 });
    }

    if (chartIndices) chartIndices.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => `${fmtNum(v, 1)}%` })
      : { responsive: true, maintainAspectRatio: false };

    chartIndices = new Chart($('grafIndices'), {
      type: 'line',
      data: { labels: base.map(x => x.label), datasets },
      options: opts
    });
  }

  function desenharSalarioVsInflacao() {
    if (!serieSm.length || !serieIpca.length) {
      $('resumoSalario').textContent = 'Série do Salário Mínimo (BCB SGS 1619) temporariamente indisponível no Banco Central.';
      return;
    }
    const mapSm = Object.fromEntries(serieSm.map(x => [x.ym, x.v]));
    let base = serieIpca.filter(x => mapSm[x.ym] !== undefined);
    if (horizonteMeses < base.length) base = base.slice(-horizonteMeses);
    if (base.length < 2) return;

    const sm0 = mapSm[base[0].ym];
    let fatorIpca = 1;
    const labels = [], idxSm = [], idxIpca = [];

    base.forEach((item, i) => {
      if (i > 0) fatorIpca *= (1 + item.v / 100);
      labels.push(item.label);
      idxSm.push(Number(((mapSm[item.ym] / sm0) * 100).toFixed(2)));
      idxIpca.push(Number((fatorIpca * 100).toFixed(2)));
    });

    const smFim = mapSm[base[base.length - 1].ym];
    const varSm = ((smFim / sm0) - 1) * 100;
    const varIpca = (fatorIpca - 1) * 100;
    const ganhoReal = (((1 + varSm / 100) / (1 + varIpca / 100)) - 1) * 100;

    $('resumoSalario').innerHTML = `De <strong>${base[0].label}</strong> a <strong>${base[base.length - 1].label}</strong>, o Salário Mínimo subiu de <strong>${fmtBRL(sm0)}</strong> para <strong>${fmtBRL(smFim)}</strong> (<strong>+${fmtNum(varSm, 1)}%</strong> nominal), enquanto o IPCA acumulou <strong>+${fmtNum(varIpca, 1)}%</strong> — resultando em variação real (acima da inflação) de <strong class="${ganhoReal >= 0 ? 'din-green' : 'din-red'}">${ganhoReal >= 0 ? '+' : ''}${fmtNum(ganhoReal, 1)}%</strong>.`;

    if (chartSalario) chartSalario.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => fmtNum(v, 0) })
      : { responsive: true, maintainAspectRatio: false };

    chartSalario = new Chart($('grafSalario'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Salário Mínimo (Base 100)', data: idxSm, borderColor: '#16C784', backgroundColor: 'rgba(22,199,132,0.08)', fill: true, borderWidth: 2.2, pointRadius: 0, stepped: true },
          { label: 'IPCA Acumulado (Base 100)', data: idxIpca, borderColor: '#EA3943', borderWidth: 2.2, pointRadius: 0, tension: 0.2 }
        ]
      },
      options: opts
    });
  }

  async function carregarGruposIbge() {
    $('subGrupos').textContent = 'Consultando grupos oficiais do IPCA (IBGE · SIDRA 7060)...';
    const pathSidra = '/values/t/7060/n1/all/v/2265/p/last%201/c315/7170,7445,7486,7558,7625,7660,7712,7766,7786';
    try {
      const json = await BDAPI.sidra(pathSidra);
      const linhas = json.slice(1).map(row => ({
        nome: String(row.D4N || '').replace(/^\d+\./, '').trim(),
        val: parseFloat(String(row.V).replace(',', '.')),
        mes: row.D3N || ''
      })).filter(x => x.nome && !Number.isNaN(x.val))
        .sort((a, b) => b.val - a.val);

      if (!linhas.length) throw new Error('Sem linhas');
      dadosGrupos = { mes: linhas[0].mes, itens: linhas };
      $('subGrupos').textContent = `Variação acumulada em 12 meses por grupo de despesas — Ref.: ${dadosGrupos.mes} (IBGE / SIDRA 7060).`;
      desenharGrupos();
    } catch {
      $('subGrupos').innerHTML = 'API SIDRA do IBGE indisponível no momento. <button type="button" onclick="carregarGruposIbge()" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button>';
    }
  }

  function desenharGrupos() {
    if (!dadosGrupos) return;
    if (chartGrupos) chartGrupos.destroy();
    const c = window.BDChart ? BDChart.getCoresTema() : { tx: '#17191C', mu: '#737780', grid: '#E5E7EB' };

    chartGrupos = new Chart($('grafGrupos'), {
      type: 'bar',
      data: {
        labels: dadosGrupos.itens.map(x => x.nome),
        datasets: [{
          label: `IPCA 12m (${dadosGrupos.mes})`,
          data: dadosGrupos.itens.map(x => x.val),
          backgroundColor: dadosGrupos.itens.map(x => x.val >= 0 ? '#EA3943' : '#16C784'),
          borderRadius: 5
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx => ` ${fmtNum(ctx.parsed.x, 2)}% em 12 meses` } }
        },
        scales: {
          x: { ticks: { color: c.mu, callback: v => `${v}%` }, grid: { color: c.grid } },
          y: { ticks: { color: c.tx, font: { size: 11 } }, grid: { display: false } }
        }
      }
    });
  }

  function baixarErosaoPNG() {
    if (!window.BDChart || !ultimoCalculo) return;
    const { trecho, valorOrig, nomeIndice } = ultimoCalculo;
    BDChart.baixarPNG('grafErosao', {
      titulo: `Correção Monetária e Erosão do Poder de Compra (${trecho[0].label} – ${trecho[trecho.length - 1].label})`,
      subtitulo: `Valor base: ${fmtBRL(valorOrig)} • Índice oficial: ${nomeIndice}`,
      fonte: 'Banco Central do Brasil (SGS 433 / 189) • IBGE (SIDRA 1737) / FGV',
      nomeArquivo: `brasilemdados-poder-compra-${ultimoCalculo.tipo}`
    });
  }

  function baixarAnalisePNG() {
    if (!window.BDChart) return;
    if (abaAnalise === 'indices') {
      BDChart.baixarPNG('grafIndices', {
        titulo: 'Inflação Oficial Acumulada em 12 Meses: IPCA vs. IGP-M',
        subtitulo: 'Séries mensais compostas',
        fonte: 'Banco Central do Brasil (SGS 433 e 189) • IBGE / FGV',
        nomeArquivo: 'brasilemdados-ipca-vs-igpm'
      });
    } else if (abaAnalise === 'salario') {
      BDChart.baixarPNG('grafSalario', {
        titulo: 'Salário Mínimo Nominal vs. IPCA Acumulado (Base 100)',
        subtitulo: 'Comparativo do poder de compra do Salário Mínimo',
        fonte: 'Banco Central do Brasil (SGS 1619 e 433)',
        nomeArquivo: 'brasilemdados-salario-minimo-vs-ipca'
      });
    } else {
      BDChart.baixarPNG('grafGrupos', {
        titulo: 'IPCA Acumulado em 12 Meses por Grupo de Despesas',
        subtitulo: dadosGrupos ? `Referência: ${dadosGrupos.mes}` : '',
        fonte: 'IBGE — Sistema Nacional de Índices de Preços (SIDRA 7060)',
        nomeArquivo: 'brasilemdados-ipca-grupos-ibge'
      });
    }
  }

  function exportarCSV() {
    if (!ultimoCalculo) return;
    const { trecho, serieCorrigida, seriePoderCompra, tipo } = ultimoCalculo;
    const cab = ['Data', 'Mes_Ano', `Variacao_${tipo.toUpperCase()}_%`, 'Valor_Corrigido_R$', 'Poder_Compra_Parado_R$'];
    const linhas = trecho.map((x, i) => [x.data, x.label, x.v.toFixed(2), serieCorrigida[i].toFixed(2), seriePoderCompra[i].toFixed(2)].join(';'));
    const blob = new Blob(['\uFEFF' + [cab.join(';'), ...linhas].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `brasilemdados_inflacao_${tipo}.csv`;
    a.click();
  }

  function citarInflacaoABNT(btn) {
    if (!window.BDChart) return;
    BDChart.copiarABNT({
      titulo: 'Inflação Oficial (IPCA e IGP-M), Correção Monetária e Poder de Compra do Salário Mínimo',
      fonteOficial: 'Banco Central do Brasil e IBGE',
      serie: 'SGS 433, 13522, 189, 1619 e SIDRA 1737/7060'
    }, btn);
  }

  function montarVoceSabia(ultIpca12, igpm12Arr) {
    if (!window.BDVoceSabia) return;
    const notas = [];

    if (igpm12Arr && igpm12Arr.length) {
      const ultIgpm12 = igpm12Arr[igpm12Arr.length - 1];
      const diff = ultIgpm12.v - ultIpca12.v;
      notas.push({
        tag: 'LEITURA CRUZADA',
        titulo: 'Por que o IGP-M oscila mais que o IPCA?',
        texto: `Em 12 meses (${ultIpca12.label}), o IPCA está em <strong>${fmtNum(ultIpca12.v, 2)}%</strong> e o IGP-M em <strong>${fmtNum(ultIgpm12.v, 2)}%</strong> (diferença de <strong>${diff >= 0 ? '+' : ''}${fmtNum(diff, 2)} p.p.</strong>). O IGP-M tem 60% de peso no IPA (atacado) e reage mais forte ao câmbio e a commodities, enquanto o IPCA mede o consumo final das famílias urbanas.`,
        ref: 'BCB SGS 13522 & 189 • IBGE / FGV',
        linkHref: '/cambio',
        linkTexto: 'Ver câmbio ao vivo'
      });
    }

    if (serieSm.length >= 2 && serieIpca.length >= 2) {
      const mapSm = Object.fromEntries(serieSm.map(x => [x.ym, x.v]));
      const base = serieIpca.filter(x => mapSm[x.ym] !== undefined);
      if (base.length >= 2) {
        const sm0 = mapSm[base[0].ym];
        const smFim = mapSm[base[base.length - 1].ym];
        let fatorIpca = 1;
        for (let i = 1; i < base.length; i++) fatorIpca *= (1 + base[i].v / 100);
        const varSm = ((smFim / sm0) - 1) * 100;
        const varIpca = (fatorIpca - 1) * 100;
        const ganhoReal = (((1 + varSm / 100) / (1 + varIpca / 100)) - 1) * 100;

        notas.push({
          tag: 'PODER DE COMPRA',
          titulo: 'Reajuste nominal não é ganho real',
          texto: `Entre <strong>${base[0].label}</strong> e <strong>${base[base.length - 1].label}</strong>, o Salário Mínimo variou <strong>${varSm >= 0 ? '+' : ''}${fmtNum(varSm, 1)}%</strong> nominalmente, contra <strong>+${fmtNum(varIpca, 1)}%</strong> do IPCA — o que equivale a uma variação real de <strong class="${ganhoReal >= 0 ? 'din-green' : 'din-red'}">${ganhoReal >= 0 ? '+' : ''}${fmtNum(ganhoReal, 1)}%</strong> acima da inflação.`,
          ref: 'BCB SGS 1619 & 433',
          linkHref: '/simulador-selic',
          linkTexto: 'Simular juro real na Selic'
        });
      }
    }

    BDVoceSabia.render('bdVoceSabiaInfla', notas);
  }

  Object.assign(window, {
    popularSelectsDatas,
    atalhoCalc,
    recalcularCorrecao,
    setAbaAnalise,
    setHorizonte,
    carregarGruposIbge,
    baixarErosaoPNG,
    baixarAnalisePNG,
    exportarCSV,
    citarInflacaoABNT
  });

  (async () => {
    const [rIpca, rIgpm, rIpca12, rSm] = await Promise.allSettled([
      buscarSgs(433, 116).catch(() => buscarIpcaSidra(63, 118)),
      buscarSgs(189, 116),
      buscarSgs(13522, 24).catch(() => buscarIpcaSidra(2265, 24)),
      buscarSgs(1619, 116)
    ]);

    if (rIpca.status === 'fulfilled') serieIpca = rIpca.value;
    if (rIgpm.status === 'fulfilled') serieIgpm = rIgpm.value;
    if (rIpca12.status === 'fulfilled') serieIpca12 = rIpca12.value;
    if (rSm.status === 'fulfilled') serieSm = rSm.value;

    if (!serieIpca.length) {
      $('statusFonte').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#EA3943]"></span><span>APIs oficiais indisponíveis no momento. Recarregue em instantes.</span>`;
      $('leituraCalc').textContent = 'Não foi possível obter os dados oficiais do IPCA agora. Recarregue a página em alguns segundos.';
      return;
    }

    const ultIpca = serieIpca[serieIpca.length - 1];
    const ipca12Calc = serieIpca12.length ? serieIpca12 : calcularAcumulado12m(serieIpca);
    const ultIpca12 = ipca12Calc[ipca12Calc.length - 1];
    const igpm12Arr = serieIgpm.length >= 12 ? calcularAcumulado12m(serieIgpm) : [];

    $('kIpca12').textContent = `${fmtNum(ultIpca12.v, 2)}%`;
    $('kIpca12Ref').textContent = `BCB / IBGE • Ref. ${ultIpca12.label}`;

    $('kIpcaMes').textContent = `${ultIpca.v >= 0 ? '+' : ''}${fmtNum(ultIpca.v, 2)}%`;
    $('kIpcaMesRef').textContent = `BCB / IBGE • Ref. ${ultIpca.label}`;

    if (igpm12Arr.length) {
      const ultIgpm12 = igpm12Arr[igpm12Arr.length - 1];
      $('kIgpm12').textContent = `${fmtNum(ultIgpm12.v, 2)}%`;
      $('kIgpm12Ref').textContent = `BCB SGS 189 • Ref. ${ultIgpm12.label}`;
    } else {
      $('kIgpm12').textContent = 'Indisp.';
    }

    if (serieSm.length) {
      const ultSm = serieSm[serieSm.length - 1];
      $('kSmAtual').textContent = fmtBRL(ultSm.v, 0);
      $('kSmRef').textContent = `BCB SGS 1619 • Ref. ${ultSm.label}`;
    } else {
      $('kSmAtual').textContent = 'Indisp.';
    }

    $('statusFonte').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#16C784]"></span><span>Dados oficiais atualizados (${ultIpca.label})</span>`;

    popularSelectsDatas();

    const estadoUrl = window.BDURL
      ? BDURL.ler({ valor: 1000, indice: 'ipca' })
      : { valor: 1000, indice: 'ipca' };

    if (estadoUrl.indice && ['ipca', 'igpm'].includes(estadoUrl.indice) && $('calcIndice')) {
      $('calcIndice').value = estadoUrl.indice;
      popularSelectsDatas();
    }
    if ($('calcValor') && Number(estadoUrl.valor) > 0) {
      $('calcValor').value = estadoUrl.valor;
    }

    recalcularCorrecao();
    desenharAbaAnalise();
    montarVoceSabia(ultIpca12, igpm12Arr);
  })();
})();