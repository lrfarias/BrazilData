(() => {
  const $ = id => document.getElementById(id);
  const fmtNum = (v, d = 2) => window.BDFmt ? BDFmt.num(v, d) : Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  let serieDbgg = [];  // SGS 13762
  let serieDlsp = [];  // SGS 4513
  let seriePrim = [];  // SGS 5793 (invertido: + superávit, - déficit)
  let serieJuros = []; // SGS 5760 (positivo = gasto com juros % PIB)
  let serieNom = [];   // SGS 5727 (invertido: + superávit, - déficit)

  let refOficial = { d0: 78.0, prim: -0.5 };
  let ultimaProjecao = null;
  let abaHist = 'dividas';
  let horizonteMeses = 120;

  let chartTrajetoria = null, chartDividas = null, chartResultado = null;

  window.addEventListener('tema', () => {
    recalcularTrajetoria();
    if (serieDbgg.length || seriePrim.length) desenharHistorico();
  });

  function janelaDatasBcb(meses = 116) {
    const fim = new Date();
    const ini = new Date(fim.getFullYear(), fim.getMonth() - Math.min(meses, 118), 1);
    const fmt = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    return { dataInicial: fmt(ini), dataFinal: fmt(fim) };
  }

  function normalizarSgs(json, inverterSinal = false) {
    if (!Array.isArray(json)) return [];
    return json.map(item => {
      const partes = String(item.data || '').split('/');
      if (partes.length !== 3) return null;
      const [, mm, yyyy] = partes;
      const raw = parseFloat(String(item.valor).replace(',', '.'));
      if (Number.isNaN(raw)) return null;
      return {
        ym: `${yyyy}-${mm}`,
        label: `${MESES[Number(mm) - 1]}/${yyyy.slice(2)}`,
        data: item.data,
        v: inverterSinal ? -raw : raw
      };
    }).filter(Boolean);
  }

  async function buscarSgs(codigo, meses = 116, inverterSinal = false) {
    const { dataInicial, dataFinal } = janelaDatasBcb(meses);
    const lim = Math.min(meses, 118);
    const urls = [
      location.protocol !== 'file:' ? `/api/bcb/serie/${codigo}?ultimos=${lim}` : null,
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${encodeURIComponent(dataInicial)}&dataFinal=${encodeURIComponent(dataFinal)}`,
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/${lim}?formato=json`
    ];
    const json = await BDAPI.fetchWithFallback(urls, { timeoutMs: 9000 });
    const dados = normalizarSgs(json, inverterSinal);
    if (!dados.length) throw new Error(`SGS ${codigo} vazio`);
    return dados;
  }

  function aplicarCenario(tipo) {
    const on = 'py-1.5 px-2 rounded-md din-card-bg border din-border din-text-main hover:border-[#16C784] transition cursor-pointer';
    const off = 'py-1.5 px-2 rounded-md din-secondary-bg border din-border din-text-muted hover:din-text-main transition cursor-pointer';
    $('prBase').className = tipo === 'base' ? on : off;
    $('prAjuste').className = tipo === 'ajuste' ? on : off;
    $('prStress').className = tipo === 'stress' ? on : off;

    $('slD0').value = Math.min(120, Math.max(40, Math.round(refOficial.d0 * 2) / 2));

    if (tipo === 'base') {
      $('slJuro').value = 6.5;
      $('slPib').value = 2.25;
      $('slPrim').value = Math.max(-3, Math.min(4, Math.round(refOficial.prim * 4) / 4));
    } else if (tipo === 'ajuste') {
      $('slJuro').value = 4.5;
      $('slPib').value = 2.75;
      $('slPrim').value = 1.75;
    } else if (tipo === 'stress') {
      $('slJuro').value = 8.5;
      $('slPib').value = 1.0;
      $('slPrim').value = -1.5;
    }
    recalcularTrajetoria();
  }

  function recalcularTrajetoria() {
    const d0 = parseFloat($('slD0').value) || 78;
    const rPct = parseFloat($('slJuro').value) || 0;
    const gPct = parseFloat($('slPib').value) || 0;
    const sPct = parseFloat($('slPrim').value) || 0;

    $('lblD0').textContent = `${fmtNum(d0, 1)}%`;
    $('lblJuro').textContent = `${fmtNum(rPct, 2)}% a.a.`;
    $('lblPib').textContent = `${gPct >= 0 ? '+' : ''}${fmtNum(gPct, 2)}% a.a.`;
    $('lblPib').className = gPct >= 0 ? 'din-green' : 'din-red';
    $('lblPrim').textContent = `${sPct >= 0 ? '+' : ''}${fmtNum(sPct, 2)}%`;
    $('lblPrim').className = sPct >= 0 ? 'din-green' : 'din-red';

    const r = rPct / 100;
    const g = gPct / 100;
    const anoBase = new Date().getFullYear();

    const anos = [];
    const curvaSim = [];
    const curvaEstab = [];

    let dAtual = d0;
    for (let t = 0; t <= 10; t++) {
      anos.push(String(anoBase + t));
      curvaSim.push(Number(dAtual.toFixed(2)));
      curvaEstab.push(Number(d0.toFixed(2)));
      dAtual = Math.max(0, dAtual * ((1 + r) / (1 + g)) - sPct);
    }

    const d10 = curvaSim[curvaSim.length - 1];
    const deltaPP = d10 - d0;
    const primEstab = d0 * ((r - g) / (1 + g));
    const gapFiscal = primEstab - sPct;

    let statusTxt, statusCls, corLinha, bgLinha;
    if (deltaPP <= 0.5) {
      statusTxt = 'Trajetória estável / queda';
      statusCls = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#16C784]/15 din-green border border-[#16C784]/40';
      corLinha = '#16C784';
      bgLinha = 'rgba(22,199,132,0.10)';
    } else if (deltaPP <= 12) {
      statusTxt = 'Alta moderada';
      statusCls = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40';
      corLinha = '#F59E0B';
      bgLinha = 'rgba(245,158,11,0.10)';
    } else {
      statusTxt = 'Trajetória explosiva';
      statusCls = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#EA3943]/15 din-red border border-[#EA3943]/40';
      corLinha = '#EA3943';
      bgLinha = 'rgba(234,57,67,0.10)';
    }

    $('resD10').textContent = `${fmtNum(d10, 1)}% do PIB`;
    $('resD10').className = `text-xl font-extrabold ${deltaPP <= 0.5 ? 'din-green' : deltaPP <= 12 ? 'text-[#F59E0B]' : 'din-red'}`;
    $('badgeStatusCurva').textContent = statusTxt;
    $('badgeStatusCurva').className = statusCls;

    $('resPrimEstab').textContent = `${primEstab >= 0 ? '+' : ''}${fmtNum(primEstab, 2)}% do PIB / ano`;
    $('resGapFiscal').textContent = gapFiscal > 0.05
      ? `Faltam +${fmtNum(gapFiscal, 2)} p.p. de esforço fiscal em relação ao cenário simulado.`
      : `O cenário atual supera em ${fmtNum(Math.abs(gapFiscal), 2)} p.p. o mínimo necessário para estabilizar.`;

    $('leituraFiscal').innerHTML = `Partindo de <strong>${fmtNum(d0, 1)}% do PIB</strong>, com juro real de <strong>${fmtNum(rPct, 2)}%</strong>, crescimento do PIB de <strong>${fmtNum(gPct, 2)}%</strong> e resultado primário de <strong>${sPct >= 0 ? '+' : ''}${fmtNum(sPct, 2)}%</strong>, a dívida alcança <strong class="${deltaPP <= 0.5 ? 'din-green' : 'din-red'}">${fmtNum(d10, 1)}% do PIB em ${anoBase + 10}</strong> (${deltaPP >= 0 ? '+' : ''}${fmtNum(deltaPP, 1)} p.p.). Para travar a curva no patamar inicial, seria necessário um resultado primário de <strong>${primEstab >= 0 ? '+' : ''}${fmtNum(primEstab, 2)}% do PIB</strong>.`;

    ultimaProjecao = { anos, curvaSim, d0, rPct, gPct, sPct, primEstab };

    if (chartTrajetoria) chartTrajetoria.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => `${fmtNum(v, 1)}%` })
      : { responsive: true, maintainAspectRatio: false };

    chartTrajetoria = new Chart($('grafTrajetoria'), {
      type: 'line',
      data: {
        labels: anos,
        datasets: [
          {
            label: 'Dívida Bruta / PIB projetada (%)',
            data: curvaSim,
            borderColor: corLinha,
            backgroundColor: bgLinha,
            fill: true,
            borderWidth: 2.6,
            pointRadius: 3.5,
            pointBackgroundColor: corLinha,
            tension: 0.2
          },
          {
            label: `Patamar inicial (${fmtNum(d0, 1)}% do PIB)`,
            data: curvaEstab,
            borderColor: '#9299A3',
            borderDash: [6, 4],
            borderWidth: 1.5,
            pointRadius: 0
          }
        ]
      },
      options: opts
    });
  }

  function setAbaHist(aba) {
    abaHist = aba;
    const on = 'px-3 py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'px-3 py-1.5 rounded-md din-text-muted hover:din-text-main transition cursor-pointer';
    $('abaDividas').className = aba === 'dividas' ? on : off;
    $('abaResultado').className = aba === 'resultado' ? on : off;

    $('viewDividas').classList.toggle('hidden', aba !== 'dividas');
    $('viewResultado').classList.toggle('hidden', aba !== 'resultado');
    desenharHistorico();
  }

  function setHorizonte(meses) {
    horizonteMeses = meses;
    const on = 'px-2.5 py-1 rounded-md din-card-bg din-text-main border din-border cursor-pointer';
    const off = 'px-2.5 py-1 rounded-md din-text-muted cursor-pointer';
    $('h3a').className = meses === 36 ? on : off;
    $('h5a').className = meses === 60 ? on : off;
    $('h10a').className = meses === 120 ? on : off;
    $('hTudo').className = meses === 999 ? on : off;
    desenharHistorico();
  }

  function desenharHistorico() {
    if (abaHist === 'dividas') desenharDividas();
    else desenharResultados();
  }

  function desenharDividas() {
    if (!serieDbgg.length && !serieDlsp.length) return;
    const principal = serieDbgg.length ? serieDbgg : serieDlsp;
    const mapDlsp = Object.fromEntries(serieDlsp.map(x => [x.ym, x.v]));
    const mapDbgg = Object.fromEntries(serieDbgg.map(x => [x.ym, x.v]));
    let base = principal.map(x => ({ label: x.label, dbgg: mapDbgg[x.ym] ?? null, dlsp: mapDlsp[x.ym] ?? null }));
    if (horizonteMeses < base.length) base = base.slice(-horizonteMeses);

    const datasets = [];
    if (serieDbgg.length) datasets.push({ label: 'Dívida Bruta — DBGG (% PIB)', data: base.map(x => x.dbgg), borderColor: '#EA3943', backgroundColor: 'rgba(234,57,67,0.08)', fill: true, borderWidth: 2.2, pointRadius: 0, tension: 0.2 });
    if (serieDlsp.length) datasets.push({ label: 'Dívida Líquida — DLSP (% PIB)', data: base.map(x => x.dlsp), borderColor: '#2563EB', borderWidth: 2.2, pointRadius: 0, tension: 0.2 });

    if (chartDividas) chartDividas.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => `${fmtNum(v, 1)}%` })
      : { responsive: true, maintainAspectRatio: false };

    chartDividas = new Chart($('grafDividas'), {
      type: 'line',
      data: { labels: base.map(x => x.label), datasets },
      options: opts
    });
  }

  function desenharResultados() {
    if (!seriePrim.length && !serieJuros.length) return;
    const principal = seriePrim.length ? seriePrim : serieJuros;
    const mapPrim = Object.fromEntries(seriePrim.map(x => [x.ym, x.v]));
    const mapJuros = Object.fromEntries(serieJuros.map(x => [x.ym, x.v]));
    const mapNom = Object.fromEntries(serieNom.map(x => [x.ym, x.v]));
    let base = principal.map(x => ({
      label: x.label,
      prim: mapPrim[x.ym] ?? null,
      juros: mapJuros[x.ym] ?? null,
      nom: mapNom[x.ym] ?? null
    }));
    if (horizonteMeses < base.length) base = base.slice(-horizonteMeses);

    const datasets = [];
    if (seriePrim.length) datasets.push({ label: 'Resultado Primário 12m (% PIB)', data: base.map(x => x.prim), borderColor: '#16C784', backgroundColor: 'rgba(22,199,132,0.08)', fill: true, borderWidth: 2.2, pointRadius: 0, tension: 0.2 });
    if (serieJuros.length) datasets.push({ label: 'Juros Nominais 12m (% PIB)', data: base.map(x => x.juros), borderColor: '#F59E0B', borderWidth: 2, pointRadius: 0, tension: 0.2 });
    if (serieNom.length) datasets.push({ label: 'Resultado Nominal 12m (% PIB)', data: base.map(x => x.nom), borderColor: '#EA3943', borderDash: [4, 3], borderWidth: 2, pointRadius: 0, tension: 0.2 });

    if (chartResultado) chartResultado.destroy();
    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => `${fmtNum(v, 1)}%` })
      : { responsive: true, maintainAspectRatio: false };

    chartResultado = new Chart($('grafResultado'), {
      type: 'line',
      data: { labels: base.map(x => x.label), datasets },
      options: opts
    });
  }

  function baixarSimuladorPNG() {
    if (!window.BDChart || !ultimaProjecao) return;
    const { d0, rPct, gPct, sPct } = ultimaProjecao;
    BDChart.baixarPNG('grafTrajetoria', {
      titulo: 'Simulação de Trajetória da Dívida Bruta / PIB (10 Anos)',
      subtitulo: `DBGG inicial: ${fmtNum(d0, 1)}% • Juro real: ${fmtNum(rPct, 2)}% • PIB: ${fmtNum(gPct, 2)}% • Primário: ${sPct >= 0 ? '+' : ''}${fmtNum(sPct, 2)}%`,
      fonte: 'Simulação BrasilEmDados • Ponto inicial oficial: Banco Central do Brasil (SGS 13762)',
      nomeArquivo: 'brasilemdados-simulacao-divida-pib'
    });
  }

  function baixarHistoricoPNG() {
    if (!window.BDChart) return;
    if (abaHist === 'dividas') {
      BDChart.baixarPNG('grafDividas', {
        titulo: 'Dívida Bruta (DBGG) vs. Dívida Líquida (DLSP) em % do PIB',
        subtitulo: 'Séries mensais oficiais do Setor Público Brasileiro',
        fonte: 'Banco Central do Brasil (SGS 13762 e 4513)',
        nomeArquivo: 'brasilemdados-dbgg-vs-dlsp'
      });
    } else {
      BDChart.baixarPNG('grafResultado', {
        titulo: 'Resultado Primário, Juros Nominais e Resultado Nominal (12m · % PIB)',
        subtitulo: 'Setor Público Consolidado (positivo = superávit, negativo = déficit)',
        fonte: 'Banco Central do Brasil (SGS 5793, 5760 e 5727)',
        nomeArquivo: 'brasilemdados-resultado-fiscal-12m'
      });
    }
  }

  function exportarCSV() {
    if (!ultimaProjecao) return;
    const { anos, curvaSim, rPct, gPct, sPct } = ultimaProjecao;
    const cab = ['Ano', 'Divida_Bruta_PIB_%', 'Juro_Real_%', 'Cresc_PIB_%', 'Resultado_Primario_%_PIB'];
    const linhas = anos.map((a, i) => [a, curvaSim[i].toFixed(2), rPct.toFixed(2), gPct.toFixed(2), sPct.toFixed(2)].join(';'));
    const blob = new Blob(['\uFEFF' + [cab.join(';'), ...linhas].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'brasilemdados_trajetoria_divida_10a.csv';
    link.click();
  }

  function citarFiscalABNT(btn) {
    if (!window.BDChart) return;
    BDChart.copiarABNT({
      titulo: 'Contas Públicas, Dívida Bruta (DBGG/PIB), Dívida Líquida (DLSP/PIB) e Resultado Fiscal',
      fonteOficial: 'Banco Central do Brasil',
      serie: 'SGS 13762, 4513, 5793, 5760 e 5727'
    }, btn);
  }

  function montarVoceSabiaFiscal() {
    if (!window.BDVoceSabia) return;
    const notas = [];

    if (serieDbgg.length && serieDlsp.length) {
      const uDbgg = serieDbgg[serieDbgg.length - 1];
      const uDlsp = serieDlsp[serieDlsp.length - 1];
      const gap = uDbgg.v - uDlsp.v;
      notas.push({
        tag: 'LEITURA CRUZADA',
        titulo: 'Por que a Dívida Bruta é maior que a Dívida Líquida?',
        texto: `Na referência <strong>${uDbgg.label}</strong>, a DBGG está em <strong>${fmtNum(uDbgg.v, 1)}% do PIB</strong> e a DLSP em <strong>${fmtNum(uDlsp.v, 1)}% do PIB</strong> (diferença de <strong>${fmtNum(gap, 1)} p.p.</strong>). A dívida líquida abate ativos financeiros do setor público — entre eles as reservas internacionais —, o que explica a distância entre os dois indicadores.`,
        ref: 'BCB SGS 13762 & 4513',
        linkHref: '/cambio',
        linkTexto: 'Acompanhar câmbio'
      });
    }

    if (seriePrim.length && serieJuros.length) {
      const uPrim = seriePrim[seriePrim.length - 1];
      const uJuros = serieJuros[serieJuros.length - 1];
      notas.push({
        tag: 'DINÂMICA FISCAL',
        titulo: 'Primário e juros nominais contam metades diferentes da história',
        texto: `Em 12 meses (<strong>${uPrim.label}</strong>), o resultado primário está em <strong>${uPrim.v >= 0 ? '+' : ''}${fmtNum(uPrim.v, 2)}% do PIB</strong>, enquanto os juros nominais somam <strong>${fmtNum(uJuros.v, 2)}% do PIB</strong>. Mesmo quando o esforço primário melhora, o custo dos juros e o ritmo de crescimento do PIB determinam se a relação Dívida/PIB cai ou sobe.`,
        ref: 'BCB SGS 5793 & 5760',
        linkHref: '/simulador-selic',
        linkTexto: 'Simular juros e inflação'
      });
    }

    BDVoceSabia.render('bdVoceSabiaFiscal', notas);
  }

  async function carregarDadosFiscais() {
    $('statusFiscal').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#16C784] animate-pulse"></span><span>Sincronizando estatísticas fiscais do Banco Central...</span>`;

    const [rDbgg, rDlsp, rPrim, rJuros, rNom] = await Promise.allSettled([
      buscarSgs(13762, 116, false),
      buscarSgs(4513, 116, false),
      buscarSgs(5793, 116, true),
      buscarSgs(5760, 116, false),
      buscarSgs(5727, 116, true)
    ]);

    if (rDbgg.status === 'fulfilled') serieDbgg = rDbgg.value;
    if (rDlsp.status === 'fulfilled') serieDlsp = rDlsp.value;
    if (rPrim.status === 'fulfilled') seriePrim = rPrim.value;
    if (rJuros.status === 'fulfilled') serieJuros = rJuros.value;
    if (rNom.status === 'fulfilled') serieNom = rNom.value;

    let refLabel = '';

    if (serieDbgg.length) {
      const u = serieDbgg[serieDbgg.length - 1];
      $('kDbgg').textContent = `${fmtNum(u.v, 1)}% do PIB`;
      $('kDbggRef').textContent = `BCB SGS 13762 • Ref. ${u.label}`;
      refOficial.d0 = u.v;
      refLabel = u.label;
    }

    if (serieDlsp.length) {
      const u = serieDlsp[serieDlsp.length - 1];
      $('kDlsp').textContent = `${fmtNum(u.v, 1)}% do PIB`;
      $('kDlspRef').textContent = `BCB SGS 4513 • Ref. ${u.label}`;
      if (!refLabel) refLabel = u.label;
    }

    if (seriePrim.length) {
      const u = seriePrim[seriePrim.length - 1];
      $('kPrim').textContent = `${u.v >= 0 ? '+' : ''}${fmtNum(u.v, 2)}% do PIB`;
      $('kPrim').className = `text-lg sm:text-xl font-bold mt-1 ${u.v >= 0 ? 'din-green' : 'din-red'}`;
      $('kPrimRef').textContent = `BCB SGS 5793 • ${u.v >= 0 ? 'Superávit' : 'Déficit'} (${u.label})`;
      refOficial.prim = u.v;
    }

    if (serieJuros.length) {
      const u = serieJuros[serieJuros.length - 1];
      $('kJuros').textContent = `${fmtNum(u.v, 2)}% do PIB`;
      $('kJurosRef').textContent = `BCB SGS 5760 • Ref. ${u.label}`;
    }

    if (serieDbgg.length || serieDlsp.length || seriePrim.length) {
      aplicarCenario('base');
      $('statusFiscal').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#16C784]"></span><span>Estatísticas fiscais oficiais BCB (${refLabel || 'atualizado'})</span>`;
      desenharHistorico();
      montarVoceSabiaFiscal();
    } else {
      $('statusFiscal').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#EA3943]"></span><span>Banco Central indisponível no momento. <button type="button" onclick="carregarDadosFiscais()" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button></span>`;
    }
  }

  Object.assign(window, {
    aplicarCenario,
    recalcularTrajetoria,
    setAbaHist,
    setHorizonte,
    baixarSimuladorPNG,
    baixarHistoricoPNG,
    exportarCSV,
    citarFiscalABNT,
    carregarDadosFiscais
  });

  recalcularTrajetoria();
  carregarDadosFiscais();
})();