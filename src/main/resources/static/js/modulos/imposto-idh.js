(() => {
  const $ = i => document.getElementById(i);
  const ANO_PADRAO = 2024;
  const TAXA_PADRAO_PCT = 32.4;

  let TAXA = TAXA_PADRAO_PCT / 100, anoAtual = null, anosDisponiveis = [];
  let TODOS = [], D_ALL = [], D = [], col = 'arrec', dir = -1;
  let mediaHabBR = 0, mediaIdhBR = 0, pibTotalBR = 0, popTotalBR = 0;
  let ufSel = 'SP', ufComp = 'RJ', regiaoSel = 'Todas', modoSel = 'regiao';
  let abaRx = 'resumo', abaInf = 'scatter', geoPronto = false;
  let chartBar = null, chartPie = null, chartHist = null, chartScatter = null;
  let scatterMouse = null;

  const COR_REGIAO = {
    'Norte': '#0EA5E9',
    'Nordeste': '#F59E0B',
    'Centro-Oeste': '#8B5CF6',
    'Sudeste': '#16C784',
    'Sul': '#EC4899'
  };

  const cacheBandeiras = {};
  function obterImagemBandeira(uf) {
    if (cacheBandeiras[uf]) return cacheBandeiras[uf];
    const localUrl = BDUF.urlBandeira(uf);
    const remoteUrl = BDUF.WIKIMEDIA_UF[uf];
    if (!localUrl && !remoteUrl) return null;

    const img = new Image();
    img.onload = () => { if (chartScatter) chartScatter.draw(); };
    img.onerror = () => {
      if (!img._triedRemote && remoteUrl) {
        img._triedRemote = true;
        img.crossOrigin = 'anonymous';
        img.src = remoteUrl;
      } else if (!img._triedNoCors && remoteUrl) {
        img._triedNoCors = true;
        const img2 = new Image();
        img2.onload = () => { cacheBandeiras[uf] = img2; if (chartScatter) chartScatter.draw(); };
        img2.onerror = () => { img2._falhou = true; };
        img2.src = remoteUrl;
        cacheBandeiras[uf] = img2;
      } else {
        img._falhou = true;
      }
    };
    img.src = localUrl;
    cacheBandeiras[uf] = img;
    return img;
  }

  function obterSerieHabUf(sigla) {
    const porAno = {};
    TODOS.forEach(i => {
      if (!i.estado || !i.estado.sigla) return;
      if (i.estado.sigla.toUpperCase() !== sigla) return;
      const n = (i.nome || '').toLowerCase();
      const v = Number(i.valor);
      const a = Number(i.anoReferencia);
      if (Number.isNaN(a) || Number.isNaN(v) || v <= 0) return;
      const item = porAno[a] || (porAno[a] = { pib: 0, pop: 0 });
      if (n === 'pib estadual') item.pib = v;
      else if (n.includes('popula')) item.pop = v;
    });
    return Object.keys(porAno)
      .map(Number)
      .sort((a, b) => a - b)
      .map(a => porAno[a])
      .filter(x => x.pib > 0 && x.pop > 0)
      .map(x => (x.pib * 1000 * TAXA) / x.pop);
  }

  function limitesMetricaRecorte() {
    const k = $('mapMetrica').value;
    if (!D.length) return { k, min: 0, max: 1, dMin: null, dMax: null };
    let dMin = D[0], dMax = D[0];
    D.forEach(d => {
      if (d[k] < dMin[k]) dMin = d;
      if (d[k] > dMax[k]) dMax = d;
    });
    return { k, min: dMin[k], max: dMax[k], dMin, dMax };
  }

  function corTonalEstado(d) {
    if (!d) return '#74E3B4';
    const { k, min, max } = limitesMetricaRecorte();
    if (max <= min) return '#046C4E';
    return BDUF.interpolarVerde((d[k] - min) / (max - min));
  }

  function sincronizarURL() {
    if (!window.BDURL) return;
    const pct = Math.round(TAXA * 1000) / 10;
    BDURL.escrever({
      ano: anoAtual || '',
      regiao: regiaoSel && regiaoSel !== 'Todas' ? regiaoSel : '',
      uf: modoSel === 'estado' && ufSel ? ufSel : '',
      taxa: pct !== TAXA_PADRAO_PCT ? pct : ''
    });
  }

  function baixarHistUfPNG() {
    if (!window.BDChart) return;
    const alvo = modoSel === 'regiao'
      ? (regiaoSel === 'Todas' ? 'Brasil' : `Região ${regiaoSel}`)
      : `${$('stNome')?.textContent || ufSel} (${ufSel})`;
    BDChart.baixarPNG('grafHist', {
      titulo: `Evolução do PIB e Arrecadação Estimada — ${alvo}`,
      subtitulo: `Carga tributária simulada: ${BD.num(TAXA * 100, 1)}% do PIB`,
      fonte: 'IBGE — Contas Regionais (SIDRA 5938) • Estimativa tributária BrasilEmDados',
      nomeArquivo: `brasilemdados-evolucao-${alvo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    });
  }

  function baixarGrafInfPNG() {
    if (!window.BDChart) return;
    const recorte = regiaoSel === 'Todas' ? 'Brasil' : regiaoSel;
    if (abaInf === 'scatter') {
      BDChart.baixarPNG('grafScatter', {
        titulo: `Capacidade Tributária por Habitante × IDH (${recorte} · ${anoAtual || ''})`,
        subtitulo: `Carga tributária simulada: ${BD.num(TAXA * 100, 1)}% do PIB`,
        fonte: 'IBGE (SIDRA 5938) & PNUD / Ipea / FJP (Radar IDHM)',
        nomeArquivo: `brasilemdados-tributo-idh-${anoAtual || 'br'}`
      });
    } else {
      BDChart.baixarPNG('graf', {
        titulo: `Peso no PIB Nacional vs. População (${recorte} · ${anoAtual || ''})`,
        subtitulo: 'Participação percentual dos estados',
        fonte: 'IBGE — Contas Regionais (SIDRA 5938)',
        nomeArquivo: `brasilemdados-pib-vs-pop-${anoAtual || 'br'}`
      });
    }
  }

  function citarImpostoABNT(btn) {
    if (!window.BDChart) return;
    const recorte = regiaoSel === 'Todas' ? 'Brasil' : `Região ${regiaoSel}`;
    BDChart.copiarABNT({
      titulo: `Impostos Estimados, População e IDH (${recorte}, ${anoAtual || ANO_PADRAO})`,
      fonteOficial: 'IBGE, STN e PNUD/Ipea/FJP',
      serie: 'SIDRA 5938/6579 e Radar IDHM'
    }, btn);
  }

  const IDHM_UF = {
    DF: 0.814, SP: 0.806, SC: 0.792, MG: 0.774, ES: 0.771, RS: 0.771, PR: 0.769, RJ: 0.762,
    MS: 0.742, GO: 0.737, MT: 0.736, CE: 0.734, TO: 0.731, RN: 0.728, PE: 0.719, AC: 0.710,
    SE: 0.702, AM: 0.700, RO: 0.700, RR: 0.699, PB: 0.698, BA: 0.691, PA: 0.690, PI: 0.690,
    AP: 0.688, AL: 0.684, MA: 0.676
  };

  const faixaIDH = v => v >= 0.800 ? 'Muito Alto' : v >= 0.700 ? 'Alto' : v >= 0.600 ? 'Médio' : 'Baixo';

  const COMPOSICAO_SETORIAL_UF = {
    SP: { agro: 2,  ind: 22, serv: 67, adm: 9,  vocacao: 'Polo Financeiro e Serviços' },
    RJ: { agro: 1,  ind: 28, serv: 53, adm: 18, vocacao: 'Petróleo, Gás e Serviços' },
    MG: { agro: 9,  ind: 29, serv: 47, adm: 15, vocacao: 'Mineração e Agroindústria' },
    RS: { agro: 13, ind: 23, serv: 51, adm: 13, vocacao: 'Agroindústria e Metalmecânica' },
    PR: { agro: 14, ind: 25, serv: 49, adm: 12, vocacao: 'Agroindustrial e Logística' },
    SC: { agro: 7,  ind: 29, serv: 52, adm: 12, vocacao: 'Manufatura e Tecnologia' },
    BA: { agro: 11, ind: 22, serv: 47, adm: 20, vocacao: 'Petroquímica e Agronegócio' },
    DF: { agro: 1,  ind: 4,  serv: 48, adm: 47, vocacao: 'Centro Administrativo' },
    GO: { agro: 18, ind: 21, serv: 45, adm: 16, vocacao: 'Agroindustrial e Fármacos' },
    MT: { agro: 34, ind: 16, serv: 36, adm: 14, vocacao: 'Commodities Agrícolas' },
    MS: { agro: 26, ind: 21, serv: 37, adm: 16, vocacao: 'Agronegócio e Celulose' },
    PA: { agro: 13, ind: 36, serv: 31, adm: 20, vocacao: 'Complexo Mineral' },
    PE: { agro: 5,  ind: 20, serv: 52, adm: 23, vocacao: 'Tecnologia e Serviços' },
    CE: { agro: 6,  ind: 19, serv: 52, adm: 23, vocacao: 'Comércio e Renováveis' },
    ES: { agro: 6,  ind: 32, serv: 47, adm: 15, vocacao: 'Siderurgia e Portos' },
    AM: { agro: 5,  ind: 38, serv: 37, adm: 20, vocacao: 'Polo Industrial de Manaus' },
    MA: { agro: 14, ind: 18, serv: 41, adm: 27, vocacao: 'Logística Portuária e Grãos' },
    RN: { agro: 5,  ind: 19, serv: 47, adm: 29, vocacao: 'Energia Eólica e Turismo' },
    PB: { agro: 5,  ind: 15, serv: 47, adm: 33, vocacao: 'Serviços e Adm. Pública' },
    AL: { agro: 14, ind: 15, serv: 43, adm: 28, vocacao: 'Sucroenergético e Turismo' },
    PI: { agro: 12, ind: 13, serv: 43, adm: 32, vocacao: 'Expansão Agrícola' },
    SE: { agro: 6,  ind: 20, serv: 44, adm: 30, vocacao: 'Energia (Óleo e Gás)' },
    RO: { agro: 21, ind: 15, serv: 38, adm: 26, vocacao: 'Pecuária e Grãos' },
    TO: { agro: 24, ind: 12, serv: 36, adm: 28, vocacao: 'Fronteira Agrícola' },
    AC: { agro: 14, ind: 8,  serv: 38, adm: 40, vocacao: 'Serviços e Setor Público' },
    AP: { agro: 4,  ind: 11, serv: 39, adm: 46, vocacao: 'Adm. Pública Federal' },
    RR: { agro: 9,  ind: 9,  serv: 36, adm: 46, vocacao: 'Comércio e Setor Público' }
  };

  function montarVoceSabiaImposto() {
    if (!window.BDVoceSabia || !D.length) return;
    const liderHab = [...D].sort((a, b) => b.hab - a.hab)[0];
    const liderIdh = [...D].sort((a, b) => b.idh - a.idh)[0];
    const recorteTxt = regiaoSel === 'Todas' ? 'no Brasil' : `na região ${regiaoSel}`;

    const notas = [
      {
        tag: 'LEITURA CRUZADA',
        titulo: 'Tributo gerado no estado não é o mesmo que orçamento disponível',
        texto: `Com carga simulada de <strong>${BD.num(TAXA * 100, 1)}% do PIB</strong>, o maior tributo estimado por habitante ${recorteTxt} está em <strong>${liderHab.nome} (${liderHab.sigla})</strong> com <strong>${BD.brl(liderHab.hab, 0)}/ano</strong>. Porém, por conta do pacto federativo e das transferências constitucionais, a arrecadação local não equivale diretamente ao gasto disponível no estado.`,
        ref: 'IBGE (SIDRA 5938) & Simulador Fiscal',
        linkHref: '/contas-publicas',
        linkTexto: 'Ver dinâmica da dívida e contas públicas'
      },
      {
        tag: 'DESENVOLVIMENTO',
        titulo: 'Capacidade produtiva e IDH caminham juntos, mas não em linha reta',
        texto: `No recorte atual (${anoAtual}), o maior IDH aparece em <strong>${liderIdh.nome} (${liderIdh.sigla})</strong> com <strong>${BD.num(liderIdh.idh, 3)}</strong>, frente à média nacional de <strong>${BD.num(mediaIdhBR, 3)}</strong>. Cruzar tributo por habitante e IDH ajuda a separar eficiência produtiva de estrutura demográfica e redistribuição regional.`,
        ref: 'PNUD / Ipea / FJP (Radar IDHM)',
        linkHref: '/terminal-pib',
        linkTexto: 'Explorar PIB e vocação setorial'
      }
    ];

    BDVoceSabia.render('bdVoceSabiaImposto', notas);
  }

  window.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      if (modoSel === 'estado') voltarParaRegiao();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && anosDisponiveis.length > 1) {
      const idx = anosDisponiveis.indexOf(anoAtual);
      if (idx === -1) return;
      const proxIdx = e.key === 'ArrowLeft'
        ? Math.min(anosDisponiveis.length - 1, idx + 1)
        : Math.max(0, idx - 1);
      if (proxIdx !== idx) {
        const novoAno = anosDisponiveis[proxIdx];
        $('ano').value = novoAno;
        montar(novoAno);
      }
    }
  });

  window.addEventListener('tema', () => {
    if (!D.length) return;
    pintarMapa();
    if (abaRx === 'resumo') {
      if (modoSel === 'regiao') exibirDetalhesRegiao();
      else renderPizzaVocacao(ufSel);
    }
    if (abaRx === 'evolucao') renderEvolucao();
    if (abaInf === 'scatter') graficoScatter();
    else graficoBar();
  });

  function fmtMetrica(d, k) {
    if (!d) return '—';
    if (k === 'hab') return BD.brl(d.hab, 0) + ' / hab';
    if (k === 'idh') return BD.num(d.idh, 3) + ' (' + faixaIDH(d.idh) + ')';
    if (k === 'arrec') return BD.compact(d.arrec);
    if (k === 'pib') return BD.compact(d.pib * 1000);
    if (k === 'pop') return BD.num(d.pop, 0) + ' hab.';
    if (k === 'prod') return BD.num(d.prod, 2) + 'x';
    return '—';
  }

  function renderBotoesRegiao() {
    $('btnsRegiao').innerHTML = BDUF.REGIOES.map(r => {
      const ativo = r === regiaoSel;
      return `<button type="button" onclick="setRegiao('${r}')"
        class="px-2.5 py-1 rounded-md text-xs font-semibold border transition cursor-pointer shrink-0 ${ativo ? 'din-btn border-transparent shadow-sm' : 'din-secondary-bg din-border din-text-muted hover:din-text-main'}">${r === 'Todas' ? 'Brasil' : r}</button>`;
    }).join('');
  }

  function setRegiao(r) {
    regiaoSel = r;
    modoSel = 'regiao';
    renderBotoesRegiao();
    aplicarFiltros();
  }

  function voltarParaRegiao() {
    modoSel = 'regiao';
    atualizarPainelLateral();
    if (geoPronto) pintarMapa();
    tabela();
    if (abaInf === 'scatter') graficoScatter();
    sincronizarURL();
  }

  function alterarMetricaMapa() {
    pintarMapa();
    renderDestaques();
  }

  function mudarTaxa(pct) {
    TAXA = pct / 100;
    $('rngTaxa').value = pct;
    $('lblTaxa').textContent = BD.num(pct, 1) + '% do PIB';
    if (anoAtual) montar(anoAtual);
  }

  function montar(ano) {
    anoAtual = ano;
    const m = {};
    TODOS.filter(i => +i.anoReferencia === ano && i.estado).forEach(i => {
      const n = (i.nome || '').toLowerCase(), v = +i.valor || 0;
      const sigla = i.estado.sigla;
      const d = m[sigla] || (m[sigla] = { sigla, nome: i.estado.nome, regiao: BDUF.REGIAO_UF[sigla] || '', pib: 0, pop: 0, idh: 0 });
      if (n === 'pib estadual') d.pib = v; else if (n.includes('popula')) d.pop = v; else if (n.includes('idh')) d.idh = v;
    });

    D_ALL = Object.values(m).filter(d => d.pib > 0 && d.pop > 0);
    pibTotalBR = D_ALL.reduce((a, d) => a + d.pib, 0);
    popTotalBR = D_ALL.reduce((a, d) => a + d.pop, 0);
    mediaHabBR = (pibTotalBR * 1000 * TAXA) / (popTotalBR || 1);

    D_ALL.forEach(d => {
      d.sp = d.pib / pibTotalBR * 100;
      d.sh = d.pop / popTotalBR * 100;
      d.arrec = d.pib * 1000 * TAXA;
      d.hab = d.arrec / d.pop;
      d.pibPc = (d.pib * 1000) / d.pop;
      d.prod = d.sp / d.sh;
      if (!d.idh) d.idh = IDHM_UF[d.sigla] || 0;
    });

    mediaIdhBR = D_ALL.reduce((a, d) => a + d.idh, 0) / (D_ALL.length || 1);

    [...D_ALL].sort((a, b) => b.arrec - a.arrec).forEach((d, i) => d.rkArrec = i + 1);
    [...D_ALL].sort((a, b) => b.hab - a.hab).forEach((d, i) => d.rkHab = i + 1);
    [...D_ALL].sort((a, b) => b.idh - a.idh).forEach((d, i) => d.rkIdh = i + 1);

    const opts = [...D_ALL].sort((a, b) => a.nome.localeCompare(b.nome))
      .map(d => `<option value="${d.sigla}">${d.nome} (${d.sigla})</option>`).join('');
    $('selCompA').innerHTML = opts;
    $('selCompB').innerHTML = opts;

    aplicarFiltros();
  }

  function aplicarFiltros() {
    D = regiaoSel === 'Todas' ? [...D_ALL] : D_ALL.filter(d => d.regiao === regiaoSel);
    if (!D.length) return;

    const pReg = D.reduce((a, d) => a + d.pib, 0), hReg = D.reduce((a, d) => a + d.pop, 0);
    const arrecReg = pReg * 1000 * TAXA;
    const hs = [...D].sort((a, b) => b.hab - a.hab), mx = hs[0];
    const idhMed = D.reduce((a, d) => a + d.idh, 0) / D.length;

    $('k1Lbl').textContent = regiaoSel === 'Todas' ? `Arrecadação est. (${anoAtual})` : `Arrecadação est. (${regiaoSel})`;
    $('k1').textContent = BD.compact(arrecReg);
    $('k2').textContent = BD.brl(arrecReg / hReg, 0) + ' / ano';
    $('k3').textContent = `${mx.sigla} · ${BD.brl(mx.hab, 0)}`;
    $('k4').textContent = `${BD.num(idhMed, 3)} · ${faixaIDH(idhMed)}`;
    $('titTabela').textContent = regiaoSel === 'Todas' ? `Ranking dos ${D.length} estados (${anoAtual})` : `Estados da região ${regiaoSel} (${D.length})`;

    if (!D.some(d => d.sigla === ufSel)) ufSel = D[0].sigla;

    atualizarPainelLateral();
    renderDestaques();
    tabela();
    montarVoceSabiaImposto();
    if (geoPronto) pintarMapa();
    if (abaInf === 'scatter') graficoScatter();
    else graficoBar();
    sincronizarURL();
  }

  function atualizarPainelLateral() {
    if (modoSel === 'regiao') exibirDetalhesRegiao();
    else exibirDetalhesEstado(ufSel);

    if (abaRx === 'destaques') renderDestaques();
    if (abaRx === 'evolucao') renderEvolucao();
    if (abaRx === 'comparar') renderComparar();
  }

  function setAba(a) {
    abaRx = a;
    const on = 'py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'py-1.5 rounded-md din-text-muted hover:din-text-main transition cursor-pointer';
    $('tabResumo').className = a === 'resumo' ? on : off;
    $('tabDestaques').className = a === 'destaques' ? on : off;
    $('tabEvolucao').className = a === 'evolucao' ? on : off;
    $('tabComparar').className = a === 'comparar' ? on : off;

    $('viewResumo').classList.toggle('hidden', a !== 'resumo');
    $('viewDestaques').classList.toggle('hidden', a !== 'destaques');
    $('viewEvolucao').classList.toggle('hidden', a !== 'evolucao');
    $('viewComparar').classList.toggle('hidden', a !== 'comparar');

    $('mapSub').textContent = a === 'comparar'
      ? 'Modo comparação ativo: clique em um estado no mapa para comparar como Estado B.'
      : '1º clique seleciona o estado; 2º clique (ou Esc) volta ao consolidado.';

    if (a === 'resumo') {
      if (modoSel === 'regiao') exibirDetalhesRegiao();
      else renderPizzaVocacao(ufSel);
    }
    if (a === 'destaques') renderDestaques();
    if (a === 'evolucao') renderEvolucao();
    if (a === 'comparar') renderComparar();
    if (geoPronto) pintarMapa();
  }

  function setAbaInf(a) {
    abaInf = a;
    const on = 'px-3 py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'px-3 py-1.5 rounded-md din-text-muted transition cursor-pointer';
    $('tInfScatter').className = a === 'scatter' ? on : off;
    $('tInfBar').className = a === 'bar' ? on : off;

    $('viewInfScatter').classList.toggle('hidden', a !== 'scatter');
    $('viewInfBar').classList.toggle('hidden', a !== 'bar');

    if (a === 'scatter') {
      $('titGrafInf').textContent = 'Capacidade tributária × Desenvolvimento Humano (IDH)';
      $('subGrafInf').textContent = 'Clique na legenda para filtrar por região ou na bolinha para selecionar/desselecionar o estado. Tracejados marcam as médias do Brasil.';
      graficoScatter();
    } else {
      $('titGrafInf').textContent = 'Peso na economia e na população';
      $('subGrafInf').textContent = 'Barra verde maior que a azul: o estado produz mais riqueza do que o tamanho da sua população sugere.';
      graficoBar();
    }
  }

  function selecionarEstado(sigla) {
    const d = D_ALL.find(x => x.sigla === sigla);
    if (!d) return;
    ufSel = sigla;
    modoSel = 'estado';

    if (regiaoSel !== 'Todas' && d.regiao !== regiaoSel) {
      regiaoSel = 'Todas';
      renderBotoesRegiao();
      aplicarFiltros();
      return;
    }

    if (ufComp === ufSel) ufComp = (D_ALL.find(x => x.sigla !== ufSel) || d).sigla;

    atualizarPainelLateral();
    renderDestaques();
    if (abaInf === 'scatter') graficoScatter();
    else graficoBar();
    if (geoPronto) pintarMapa();
    tabela();
    sincronizarURL();
  }

  function exibirDetalhesRegiao() {
    if (!D.length) return;
    const isBrasil = regiaoSel === 'Todas';
    const pibReg = D.reduce((a, d) => a + d.pib, 0);
    const popReg = D.reduce((a, d) => a + d.pop, 0);
    const arrecReg = pibReg * 1000 * TAXA;
    const habReg = arrecReg / (popReg || 1);
    const pibPcReg = (pibReg * 1000) / (popReg || 1);
    const spReg = (pibReg / (pibTotalBR || 1)) * 100;
    const shReg = (popReg / (popTotalBR || 1)) * 100;
    const prodReg = spReg / (shReg || 1);
    const idhReg = D.reduce((a, d) => a + d.idh, 0) / D.length;
    const diffHab = ((habReg - mediaHabBR) / (mediaHabBR || 1)) * 100;

    $('btnVoltarRegiao').classList.add('hidden');
    $('stRegiao').textContent = isBrasil ? 'Consolidado Nacional' : 'Região Selecionada';
    $('stBand').innerHTML = BDUF.htmlBandeira('BR', 24);
    $('stNome').textContent = isBrasil ? 'Brasil (Consolidado)' : `Região ${regiaoSel}`;
    $('stSigla').textContent = isBrasil ? '27 UFs' : `${D.length} UFs`;

    $('lblStArrec').textContent = isBrasil ? 'Arrecadação nacional est.' : 'Arrecadação regional est.';
    $('stArrec').textContent = BD.compact(arrecReg);
    $('stRankArrec').textContent = isBrasil ? `Carga simulada: ${BD.num(TAXA * 100, 1)}%` : `${BD.num(spReg, 1)}% do total nacional`;

    $('lblStHab').textContent = 'Tributo médio / hab.';
    $('stHab').textContent = BD.brl(habReg, 0);
    $('stVsMedia').innerHTML = isBrasil
      ? '<span class="din-text-muted">Média nacional</span>'
      : `<span class="${diffHab >= 0 ? 'din-green' : 'din-red'}">${diffHab >= 0 ? '+' : ''}${BD.num(diffHab, 1)}% vs BR</span>`;

    $('stPop').textContent = BD.num(popReg, 0);
    $('stPopPct').textContent = `${BD.num(shReg, 1)}% da pop. BR`;

    $('lblStPib').textContent = isBrasil ? 'PIB nacional' : 'PIB regional';
    $('stPib').textContent = BD.compact(pibReg * 1000);
    $('stPibPct').textContent = `${BD.num(spReg, 1)}% do PIB BR`;

    $('stPibPc').textContent = BD.brl(pibPcReg, 0);
    $('stProd').innerHTML = `<span class="${prodReg >= 1 ? 'din-green' : 'din-red'}">${BD.num(prodReg, 2)}x</span>`;

    $('lblIdh').textContent = 'IDH médio';
    $('stIdh').textContent = BD.num(idhReg, 3);
    $('stIdhFaixa').textContent = faixaIDH(idhReg);

    let agro = 0, ind = 0, serv = 0, adm = 0;
    const pesoTotal = pibReg || 1;
    D.forEach(d => {
      const comp = COMPOSICAO_SETORIAL_UF[d.sigla] || { agro: 10, ind: 20, serv: 50, adm: 20 };
      const w = d.pib / pesoTotal;
      agro += comp.agro * w;
      ind += comp.ind * w;
      serv += comp.serv * w;
      adm += comp.adm * w;
    });

    const s = Math.round(serv), i = Math.round(ind), a = Math.round(agro);
    desenharPizzaVocacao({
      serv: s,
      ind: i,
      agro: a,
      adm: Math.max(0, 100 - s - i - a),
      vocacao: isBrasil ? 'Média ponderada BR' : `Ponderada · ${regiaoSel}`
    });
  }

  function exibirDetalhesEstado(sigla) {
    const d = D_ALL.find(x => x.sigla === sigla);
    if (!d) return;

    const btnV = $('btnVoltarRegiao');
    btnV.textContent = regiaoSel === 'Todas' ? '← Ver Brasil' : `← Ver ${regiaoSel}`;
    btnV.classList.remove('hidden');

    $('stRegiao').textContent = `${d.regiao} · #${d.rkHab}º em tributo/hab`;
    $('stBand').innerHTML = BDUF.htmlBandeira(d.sigla, 24);
    $('stNome').textContent = d.nome;
    $('stSigla').textContent = d.sigla;

    $('lblStArrec').textContent = 'Arrecadação est.';
    $('stArrec').textContent = BD.compact(d.arrec);
    $('stRankArrec').textContent = `#${d.rkArrec}º do país`;

    $('lblStHab').textContent = 'Tributo / hab.';
    $('stHab').textContent = BD.brl(d.hab, 0);
    const diff = ((d.hab - mediaHabBR) / mediaHabBR) * 100;
    $('stVsMedia').innerHTML = `<span class="${diff >= 0 ? 'din-green' : 'din-red'}">${diff >= 0 ? '+' : ''}${BD.num(diff, 1)}% vs BR</span>`;

    $('stPop').textContent = BD.num(d.pop, 0);
    $('stPopPct').textContent = `${BD.num(d.sh, 1)}% da pop. BR`;

    $('lblStPib').textContent = 'PIB estadual';
    $('stPib').textContent = BD.compact(d.pib * 1000);
    $('stPibPct').textContent = `${BD.num(d.sp, 1)}% do PIB BR`;

    $('stPibPc').textContent = BD.brl(d.pibPc, 0);
    $('stProd').innerHTML = `<span class="${d.prod >= 1 ? 'din-green' : 'din-red'}">${BD.num(d.prod, 2)}x</span>`;

    $('lblIdh').textContent = `IDH (#${d.rkIdh}º)`;
    $('stIdh').textContent = BD.num(d.idh, 3);
    $('stIdhFaixa').textContent = faixaIDH(d.idh);

    $('selCompA').value = ufSel;
    $('selCompB').value = ufComp;

    renderPizzaVocacao(sigla);
  }

  function renderPizzaVocacao(sigla) {
    const comp = COMPOSICAO_SETORIAL_UF[sigla] || { agro: 10, ind: 20, serv: 50, adm: 20, vocacao: 'Diversificada' };
    desenharPizzaVocacao(comp);
  }

  function desenharPizzaVocacao(comp) {
    $('stVocacaoTag').textContent = comp.vocacao;

    const itens = [
      { n: 'Serviços', v: comp.serv, cor: '#16C784' },
      { n: 'Indústria', v: comp.ind, cor: '#2563EB' },
      { n: 'Agropecuária', v: comp.agro, cor: '#F59E0B' },
      { n: 'Adm. Pública', v: comp.adm, cor: '#EA3943' }
    ];
    $('legVocacao').innerHTML = itens.map(x => `
      <div class="flex items-center justify-between">
        <span class="flex items-center gap-1.5 din-text-muted"><span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:${x.cor}"></span>${x.n}</span>
        <strong class="din-text-main">${x.v}%</strong>
      </div>`).join('');

    if (chartPie) chartPie.destroy();
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    chartPie = new Chart($('grafVocacao'), {
      type: 'doughnut',
      data: {
        labels: itens.map(x => x.n),
        datasets: [{ data: itens.map(x => x.v), backgroundColor: itens.map(x => x.cor), borderColor: dark ? '#191C20' : '#F7F8FA', borderWidth: 2 }]
      },
      options: {
        maintainAspectRatio: false,
        cutout: '60%',
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => ` ${x.label}: ${x.parsed}%` } } }
      }
    });
  }

  function renderDestaques() {
    if (!D.length) return;
    const selMet = $('mapMetrica');
    const k = selMet.value;
    const nomeMet = selMet.options[selMet.selectedIndex].text;
    const ordenados = [...D].sort((a, b) => b[k] - a[k]);
    const recorteTxt = regiaoSel === 'Todas' ? 'Brasil' : regiaoSel;

    $('subDestaques').textContent = `${recorteTxt} · ${nomeMet}`;

    $('listaDestaques').innerHTML = ordenados.map((d, idx) => {
      const cor = corTonalEstado(d);
      const isSel = modoSel === 'estado' && d.sigla === ufSel;
      return `
        <div onclick="selecionarEstado('${d.sigla}')"
          class="p-2.5 rounded-lg border cursor-pointer transition flex items-center justify-between gap-3 ${isSel ? 'border-[#16C784] din-card-bg shadow-sm' : 'din-secondary-bg din-border hover:border-[#16C784]'}">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-3 h-3 rounded-sm shrink-0 border border-black/15" style="background:${cor}"></span>
            ${BDUF.htmlBandeira(d.sigla, 18)}
            <div class="min-w-0">
              <p class="text-xs font-bold din-text-main truncate flex items-center gap-1.5">
                <span>${idx + 1}º ${d.nome}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.2 rounded din-card-bg border din-border din-text-muted font-normal">${d.sigla}</span>
              </p>
              <p class="text-[10px] din-text-muted truncate">IDH ${BD.num(d.idh, 3)} · Arrec.: ${BD.compact(d.arrec)}</p>
            </div>
          </div>
          <div class="text-right shrink-0">
            <p class="text-xs font-extrabold din-green">${fmtMetrica(d, k)}</p>
            <p class="text-[10px] din-text-muted">${BD.num(d.sp, 1)}% do PIB BR</p>
          </div>
        </div>`;
    }).join('');
  }

  function renderEvolucao() {
    const porAno = {};
    const isRegiao = modoSel === 'regiao';
    const alvoLabel = isRegiao
      ? (regiaoSel === 'Todas' ? 'Brasil' : `Região ${regiaoSel}`)
      : `${(D_ALL.find(x => x.sigla === ufSel)?.nome || ufSel)} (${ufSel})`;

    TODOS.filter(i => i.estado && (i.nome || '').toLowerCase() === 'pib estadual').forEach(i => {
      const sigla = i.estado.sigla;
      const inclui = isRegiao
        ? (regiaoSel === 'Todas' || BDUF.REGIAO_UF[sigla] === regiaoSel)
        : (sigla === ufSel);
      if (!inclui) return;
      const a = +i.anoReferencia;
      porAno[a] = (porAno[a] || 0) + (+i.valor || 0) * 1000;
    });

    const anos = Object.keys(porAno).map(Number).sort((a, b) => a - b);
    $('lblEvolTit').textContent = `Histórico — ${alvoLabel}`;
    if (chartHist) chartHist.destroy();

    if (anos.length < 2) {
      $('histCresc').textContent = 'Série única';
      $('histNota').textContent = 'O banco possui apenas 1 ano de referência para este recorte no momento.';
      return;
    }

    const pibs = anos.map(a => porAno[a]);
    const arrecs = pibs.map(v => v * TAXA);
    const cresc = ((pibs[pibs.length - 1] - pibs[0]) / pibs[0]) * 100;
    $('histCresc').textContent = `${cresc >= 0 ? '+' : ''}${BD.num(cresc, 1)}% (${anos[0]}–${anos[anos.length - 1]})`;
    $('histNota').textContent = `Crescimento nominal consolidado de ${alvoLabel} entre ${anos[0]} e ${anos[anos.length - 1]}, com arrecadação recalculada para ${BD.num(TAXA * 100, 1)}%.`;

    const baseOpts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => BD.compact(v) })
      : { maintainAspectRatio: false };

    chartHist = new Chart($('grafHist'), {
      type: 'line',
      data: {
        labels: anos,
        datasets: [
          { label: isRegiao ? 'PIB consolidado' : 'PIB estadual', data: pibs, borderColor: '#046C4E', backgroundColor: 'rgba(22,199,132,0.12)', fill: true, borderWidth: 2.5, tension: .2, pointRadius: 3.5, pointBackgroundColor: '#16C784' },
          { label: 'Arrecadação est.', data: arrecs, borderColor: '#EA3943', borderWidth: 2, borderDash: [4, 3], tension: .2, pointRadius: 2.5 }
        ]
      },
      options: baseOpts
    });
  }

  function renderComparar() {
    const a = D_ALL.find(x => x.sigla === ufSel), b = D_ALL.find(x => x.sigla === ufComp);
    if (!a || !b) return;
    $('selCompA').value = ufSel;
    $('selCompB').value = ufComp;
    const linhas = [
      ['PIB estadual', a.pib * 1000, b.pib * 1000, v => BD.compact(v)],
      ['PIB per capita', a.pibPc, b.pibPc, v => BD.brl(v, 0)],
      ['População', a.pop, b.pop, v => BD.num(v, 0)],
      ['Arrecadação est.', a.arrec, b.arrec, v => BD.compact(v)],
      ['Tributo / hab.', a.hab, b.hab, v => BD.brl(v, 0)],
      ['Produtividade', a.prod, b.prod, v => BD.num(v, 2) + 'x'],
      ['IDH (PNUD)', a.idh, b.idh, v => BD.num(v, 3)]
    ];

    $('compBody').innerHTML = linhas.map(([lbl, va, vb, fmt]) => `
      <div class="py-2 grid grid-cols-12 items-center gap-1">
        <span class="col-span-4 font-bold ${va >= vb ? 'din-green' : 'din-text-main'}">${fmt(va)}</span>
        <span class="col-span-4 text-center text-[11px] din-text-muted">${lbl}</span>
        <span class="col-span-4 text-right font-bold ${vb > va ? 'din-green' : 'din-text-main'}">${fmt(vb)}</span>
      </div>`).join('');
  }

  async function iniciarMapa() {
    const geo = await BDUF.obterGeoJsonBrasil();
    if (!geo) { $('mapLoading').textContent = 'Não foi possível carregar o mapa no momento.'; return; }

    const svg = d3.select('#mapaBr');
    const proj = d3.geoIdentity().reflectY(true).fitExtent([[16, 16], [584, 544]], geo);
    const path = d3.geoPath().projection(proj);
    const tip = $('mapTip');

    svg.on('click', ev => {
      if (ev.target === svg.node() && modoSel === 'estado') voltarParaRegiao();
    });

    svg.selectAll('path')
      .data(geo.features)
      .join('path')
      .attr('class', 'uf-path cursor-pointer transition-opacity')
      .attr('d', path)
      .attr('data-uf', f => f.properties.sigla || '')
      .on('mouseenter', function() {
        const uf = this.getAttribute('data-uf');
        const d = D_ALL.find(x => x.sigla === uf);
        $('tipBand').innerHTML = BDUF.htmlBandeira(uf, 18);
        $('tipNome').textContent = d ? `${d.nome} (${uf})` : (BDUF.NOMES_UF[uf] || uf);
        $('tipVal').textContent = d ? fmtMetrica(d, $('mapMetrica').value) : 'Sem dados';
        $('tipHint').textContent = abaRx === 'comparar'
          ? 'Clique para comparar como Estado B'
          : (modoSel === 'estado' && ufSel === uf ? 'Clique novamente para voltar ao consolidado' : 'Clique para ver o raio-x');
        tip.classList.remove('hidden');
        d3.select(this).raise();
      })
      .on('mousemove', ev => { tip.style.left = (ev.clientX + 14) + 'px'; tip.style.top = (ev.clientY + 14) + 'px'; })
      .on('mouseleave', () => {
        tip.classList.add('hidden');
        if (modoSel === 'estado' && ufSel) {
          svg.selectAll('path').filter(function() { return this.getAttribute('data-uf') === ufSel; }).raise();
        }
      })
      .on('click', function(ev) {
        ev.stopPropagation();
        const uf = this.getAttribute('data-uf');
        if (!uf) return;
        if (abaRx === 'comparar' && uf !== ufSel) {
          ufComp = uf; $('selCompB').value = ufComp; renderComparar(); pintarMapa();
        } else if (modoSel === 'estado' && ufSel === uf) {
          voltarParaRegiao();
        } else {
          selecionarEstado(uf);
        }
      });

    $('mapLoading').classList.add('hidden');
    $('mapaBr').classList.remove('hidden');
    geoPronto = true;
    if (D.length) pintarMapa();
  }

  function pintarMapa() {
    if (!geoPronto || !D.length) return;
    const { k, dMin, dMax } = limitesMetricaRecorte();
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const apagado = dark ? '#16191D' : '#E5E7EB';
    const borda = dark ? '#101214' : '#FFFFFF';
    const bordaSel = dark ? '#F5F6F7' : '#17191C';

    if (dMin && dMax) {
      $('legMin').textContent = `${dMin.sigla}: ${fmtMetrica(dMin, k)}`;
      $('legMax').textContent = `Destaque · ${dMax.sigla}: ${fmtMetrica(dMax, k)}`;
    }

    const paths = d3.select('#mapaBr').selectAll('path');
    paths
      .attr('fill', function() {
        const d = D.find(x => x.sigla === this.getAttribute('data-uf'));
        return d ? corTonalEstado(d) : apagado;
      })
      .attr('fill-opacity', function() {
        const d = D.find(x => x.sigla === this.getAttribute('data-uf'));
        return d ? 0.94 : 0.45;
      })
      .attr('stroke', function() {
        const uf = this.getAttribute('data-uf');
        if (modoSel === 'estado' && uf === ufSel) return bordaSel;
        if (abaRx === 'comparar' && uf === ufComp) return '#2563EB';
        return borda;
      })
      .attr('stroke-width', function() {
        const uf = this.getAttribute('data-uf');
        if (modoSel === 'estado' && uf === ufSel) return 2.6;
        if (abaRx === 'comparar' && uf === ufComp) return 2.4;
        return 1.0;
      });

    if (modoSel === 'estado' && ufSel) {
      paths.filter(function() { return this.getAttribute('data-uf') === ufSel; }).raise();
    }
  }

  function tabela() {
    const cols = [['nome', 'Estado'], ['pib', 'PIB'], ['sp', '% PIB'], ['sh', '% Pop.'], ['arrec', 'Arrecadação est.'], ['hab', 'Por hab.'], ['idh', 'IDH']];
    $('thead').innerHTML = '<th class="py-2 px-2 sticky left-0 din-card-bg z-20">#</th>'
      + cols.map(([k, t]) => `<th class="s py-2 px-2 whitespace-nowrap" onclick="ord('${k}')">${t} ↕</th>`).join('')
      + '<th class="py-2 px-2 whitespace-nowrap">Tendência</th>';

    const termo = ($('buscaUfImposto')?.value || '').trim().toLowerCase();
    const base = termo
      ? D.filter(d => d.nome.toLowerCase().includes(termo) || d.sigla.toLowerCase().includes(termo))
      : D;

    if (!base.length) {
      $('tbody').innerHTML = `<tr><td colspan="9" class="py-4 text-center din-text-muted">Nenhum estado encontrado para "${termo}".</td></tr>`;
      return;
    }

    const L = [...base].sort((a, b) => col === 'nome' ? dir * -1 * a.nome.localeCompare(b.nome) : dir * (a[col] - b[col]));
    $('tbody').innerHTML = L.map((d, i) => {
      const sel = modoSel === 'estado' && d.sigla === ufSel;
      const sparkHtml = window.BDUF && BDUF.htmlSparkline ? BDUF.htmlSparkline(obterSerieHabUf(d.sigla)) : '—';
      return `<tr onclick="selecionarEstado('${d.sigla}')" class="cursor-pointer hover:opacity-85 ${sel ? 'din-secondary-bg' : ''}">
        <td class="py-2 px-2 din-text-muted font-mono sticky left-0 ${sel ? 'din-secondary-bg' : 'din-card-bg'}">${i + 1}</td>
        <td class="py-2 px-2 whitespace-nowrap">
          <div class="flex items-center gap-2">
            ${BDUF.htmlBandeira(d.sigla, 18)}
            <span class="font-semibold din-text-main">${d.nome}</span>
            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded din-secondary-bg border din-border din-text-muted">${d.sigla}</span>
          </div>
        </td>
        <td class="py-2 px-2 din-text-main whitespace-nowrap">${BD.compact(d.pib * 1000)}</td>
        <td class="py-2 px-2 din-text-main whitespace-nowrap">${BD.num(d.sp, 1)}%</td>
        <td class="py-2 px-2 din-text-main whitespace-nowrap">${BD.num(d.sh, 1)}%</td>
        <td class="py-2 px-2 din-red whitespace-nowrap">${BD.compact(d.arrec)}</td>
        <td class="py-2 px-2 din-text-main whitespace-nowrap">${BD.brl(d.hab, 0)}</td>
        <td class="py-2 px-2 font-semibold din-green whitespace-nowrap">${BD.num(d.idh, 3)}</td>
        <td class="py-2 px-2 whitespace-nowrap">${sparkHtml}</td>
      </tr>`;
    }).join('');
  }
  function ord(k) { if (col === k) dir *= -1; else { col = k; dir = -1; } tabela(); }

  const crosshairPlugin = {
    id: 'crosshairMouse',
    afterEvent(chart, args) {
      const { event } = args;
      const { chartArea } = chart;
      if (event.type === 'mouseout') {
        scatterMouse = null;
        args.changed = true;
        return;
      }
      if (
        event.x >= chartArea.left && event.x <= chartArea.right &&
        event.y >= chartArea.top && event.y <= chartArea.bottom
      ) {
        scatterMouse = { x: event.x, y: event.y };
        args.changed = true;
      } else if (scatterMouse) {
        scatterMouse = null;
        args.changed = true;
      }
    },
    afterDatasetsDraw(chart) {
      if (!scatterMouse) return;
      const { ctx, chartArea: { left, right, top, bottom } } = chart;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(22, 199, 132, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(scatterMouse.x, top);
      ctx.lineTo(scatterMouse.x, bottom);
      ctx.moveTo(left, scatterMouse.y);
      ctx.lineTo(right, scatterMouse.y);
      ctx.stroke();
      ctx.restore();
    }
  };

  const bandeirasScatterPlugin = {
    id: 'bandeirasScatter',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

      const nodes = [];
      chart.data.datasets.forEach((ds, dsIdx) => {
        const meta = chart.getDatasetMeta(dsIdx);
        if (meta.hidden) return;
        meta.data.forEach((el, idx) => {
          const pt = ds.data[idx];
          if (!pt || !pt.uf) return;
          const ehSel = modoSel === 'estado' && pt.uf === ufSel;
          const pos = el.tooltipPosition();
          nodes.push({
            ox: pos.x, oy: pos.y,
            x: pos.x, y: pos.y,
            r: ehSel ? 14.5 : 11.5,
            uf: pt.uf,
            ehSel
          });
        });
      });

      for (let iter = 0; iter < 18; iter++) {
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            let dx = b.x - a.x, dy = b.y - a.y;
            let dist = Math.hypot(dx, dy);
            const minDist = a.r + b.r + 2;
            if (dist < minDist) {
              if (dist < 0.1) { dx = 1; dy = 0.5; dist = Math.hypot(dx, dy); }
              const push = (minDist - dist) * 0.52;
              const ux = dx / dist, uy = dy / dist;
              a.x -= ux * push; a.y -= uy * push;
              b.x += ux * push; b.y += uy * push;
            }
          }
        }
        nodes.forEach(n => {
          n.x = Math.max(chartArea.left + n.r + 1, Math.min(chartArea.right - n.r - 1, n.x));
          n.y = Math.max(chartArea.top + n.r + 1, Math.min(chartArea.bottom - n.r - 1, n.y));
        });
      }

      nodes.sort((a, b) => (a.ehSel ? 1 : 0) - (b.ehSel ? 1 : 0));

      nodes.forEach(n => {
        const img = obterImagemBandeira(n.uf);
        ctx.save();

        if (Math.hypot(n.x - n.ox, n.y - n.oy) > 4) {
          ctx.beginPath();
          ctx.moveTo(n.ox, n.oy);
          ctx.lineTo(n.x, n.y);
          ctx.strokeStyle = isDark ? 'rgba(146,153,163,0.4)' : 'rgba(115,119,128,0.35)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? '#191C20' : '#FFFFFF';
        ctx.fill();

        if (img && img.complete && !img._falhou && img.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r - 0.8, 0, Math.PI * 2);
          ctx.clip();
          const aspect = img.naturalWidth / img.naturalHeight;
          const zoom = n.uf === 'DF' ? 2.8 : 1;
          const drawH = n.r * 2 * zoom;
          const drawW = drawH * Math.max(1, aspect * 0.85);
          ctx.drawImage(img, n.x - drawW / 2, n.y - drawH / 2, drawW, drawH);
          ctx.restore();
        } else {
          ctx.fillStyle = n.ehSel ? '#2563EB' : '#16C784';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(n.uf, n.x, n.y);
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.lineWidth = n.ehSel ? 2.6 : 1.3;
        ctx.strokeStyle = n.ehSel ? '#2563EB' : (isDark ? '#2B3036' : '#CBD5E1');
        ctx.stroke();
        ctx.restore();
      });
    }
  };

  const refLinesPlugin = {
    id: 'refLines',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { left, right, top, bottom }, scales: { x, y } } = chart;
      const xPos = x.getPixelForValue(mediaHabBR);
      const yPos = y.getPixelForValue(mediaIdhBR);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#9299A3';
      ctx.lineWidth = 1;
      if (xPos >= left && xPos <= right) {
        ctx.beginPath(); ctx.moveTo(xPos, top); ctx.lineTo(xPos, bottom); ctx.stroke();
      }
      if (yPos >= top && yPos <= bottom) {
        ctx.beginPath(); ctx.moveTo(left, yPos); ctx.lineTo(right, yPos); ctx.stroke();
      }
      ctx.restore();
    }
  };

  function graficoScatter() {
    if (!D.length) return;
    const c = BD.cor();
    const selObj = modoSel === 'estado' ? D.find(d => d.sigla === ufSel) : null;
    const regioesAtivas = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'];

    const datasets = [];
    regioesAtivas.forEach(reg => {
      const pts = D
        .filter(d => d.regiao === reg)
        .map(d => ({ x: Math.round(d.hab), y: d.idh, uf: d.sigla, nome: d.nome, regiao: d.regiao }));
      if (pts.length) {
        datasets.push({
          label: reg,
          data: pts,
          backgroundColor: 'rgba(0,0,0,0.01)',
          borderColor: COR_REGIAO[reg] || '#16C784',
          borderWidth: 0,
          pointRadius: 11.5,
          pointHoverRadius: 14
        });
      }
    });

    if (chartScatter) chartScatter.destroy();
    chartScatter = new Chart($('grafScatter'), {
      type: 'scatter',
      plugins: [refLinesPlugin, crosshairPlugin, bandeirasScatterPlugin],
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onHover: (ev, els) => {
          ev.native.target.style.cursor = els.length ? 'pointer' : 'crosshair';
        },
        onClick: (_, els) => {
          if (!els.length) {
            if (modoSel === 'estado') voltarParaRegiao();
            return;
          }
          const pt = chartScatter.data.datasets[els[0].datasetIndex].data[els[0].index];
          if (!pt || !pt.uf) return;
          if (modoSel === 'estado' && ufSel === pt.uf) voltarParaRegiao();
          else selecionarEstado(pt.uf);
        },
        plugins: {
          legend: {
            labels: {
              color: c.tx,
              boxWidth: 10,
              font: { size: 11 },
              generateLabels: chart => chart.data.datasets.map((ds, i) => ({
                text: ds.label,
                fillStyle: COR_REGIAO[ds.label] || '#16C784',
                strokeStyle: COR_REGIAO[ds.label] || '#16C784',
                fontColor: c.tx,
                hidden: !chart.isDatasetVisible(i),
                datasetIndex: i
              }))
            }
          },
          tooltip: {
            callbacks: {
              label: ctx => {
                const p = ctx.raw;
                return ` ${p.nome} (${p.uf}) — Tributo/hab: ${BD.brl(p.x, 0)} · IDH: ${BD.num(p.y, 3)}`;
              }
            }
          }
        },
        scales: {
          x: {
            title: { display: true, text: 'Tributo estimado por habitante (R$ / ano)', color: c.mu, font: { size: 11 } },
            ticks: { color: c.mu, callback: v => BD.compact(v) },
            grid: { color: c.grid }
          },
          y: {
            title: { display: true, text: 'IDH (PNUD)', color: c.mu, font: { size: 11 } },
            ticks: { color: c.mu, callback: v => BD.num(v, 2) },
            grid: { color: c.grid }
          }
        }
      }
    });

    if (selObj) {
      const acimaHab = selObj.hab >= mediaHabBR;
      const acimaIdh = selObj.idh >= mediaIdhBR;
      const quad = acimaHab && acimaIdh
        ? 'está no quadrante superior direito (alta capacidade tributária por habitante e IDH acima da média nacional)'
        : !acimaHab && acimaIdh
          ? 'entrega IDH acima da média nacional mesmo com geração tributária por habitante inferior à média'
          : acimaHab && !acimaIdh
            ? 'gera tributo por habitante acima da média nacional, mas ainda apresenta IDH abaixo da média'
            : 'está abaixo da média nacional tanto em tributo por habitante quanto em IDH';
      $('leituraScatter').innerHTML = `<strong class="din-text-main">${selObj.nome} (${selObj.sigla})</strong> ${quad} — IDH <strong class="din-green">${BD.num(selObj.idh, 3)}</strong> (média BR: ${BD.num(mediaIdhBR, 3)}) e tributo/hab. de <strong class="din-text-main">${BD.brl(selObj.hab, 0)}</strong> (média BR: ${BD.brl(mediaHabBR, 0)}).`;
    } else {
      const liderHab = [...D].sort((a, b) => b.hab - a.hab)[0];
      const liderIdh = [...D].sort((a, b) => b.idh - a.idh)[0];
      const nomeRec = regiaoSel === 'Todas' ? 'No Brasil' : `Na região ${regiaoSel}`;
      $('leituraScatter').innerHTML = `<strong class="din-text-main">${nomeRec}</strong>, o maior tributo estimado por habitante está em <strong class="din-text-main">${liderHab.nome} (${liderHab.sigla})</strong> (${BD.brl(liderHab.hab, 0)}/ano) e o maior IDH em <strong class="din-green">${liderIdh.nome} (${liderIdh.sigla})</strong> (${BD.num(liderIdh.idh, 3)}). Clique em qualquer ponto ou estado no mapa para abrir o raio-x individual.`;
    }
  }

  function graficoBar() {
    const t = [...D].sort((a, b) => b.pib - a.pib).slice(0, 10), c = BD.cor();
    if (chartBar) chartBar.destroy();
    chartBar = new Chart($('graf'), {
      type: 'bar',
      data: { labels: t.map(d => d.sigla), datasets: [
        { label: '% do PIB nacional', data: t.map(d => +d.sp.toFixed(2)), backgroundColor: '#16C784', borderRadius: 4 },
        { label: '% da população', data: t.map(d => +d.sh.toFixed(2)), backgroundColor: '#2563EB', borderRadius: 4 }] },
      options: { responsive: true, indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { labels: { color: c.tx } } },
        scales: { x: { ticks: { color: c.mu, callback: v => v + '%' }, grid: { color: c.grid } }, y: { ticks: { color: c.mu }, grid: { display: false } } } }
    });
  }

  function exportarCSV() {
    if (!D.length) return;
    const cab = ['Estado','Sigla','Regiao','Ano','Carga_Simulada_%','PIB_R$','Part_PIB_%','Populacao','Part_Pop_%','Arrecadacao_Est_R$','Tributo_Por_Hab_R$','PIB_Per_Capita_R$','Produtividade_x','IDH','Faixa_IDH','Servicos_%','Industria_%','Agro_%','Adm_Publica_%'];
    const linhas = D.map(d => {
      const c = COMPOSICAO_SETORIAL_UF[d.sigla] || { serv:0, ind:0, agro:0, adm:0 };
      return [d.nome, d.sigla, d.regiao, anoAtual, (TAXA*100).toFixed(1), Math.round(d.pib*1000), d.sp.toFixed(2), Math.round(d.pop), d.sh.toFixed(2), Math.round(d.arrec), Math.round(d.hab), Math.round(d.pibPc), d.prod.toFixed(2), d.idh.toFixed(3), faixaIDH(d.idh), c.serv, c.ind, c.agro, c.adm].join(';');
    });
    const blob = new Blob(['\uFEFF' + [cab.join(';'), ...linhas].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `brasilemdados_${regiaoSel.toLowerCase()}_${anoAtual}.csv`;
    a.click();
  }

  async function carregarIndicadoresImposto(forcar = false) {
    const btn = $('btnAtualizarDadosImposto');
    if (forcar && btn) {
      btn.disabled = true;
      btn.textContent = 'Atualizando...';
    }

    const sufixo = forcar ? `?_t=${Date.now()}` : '';
    const urls = location.protocol !== 'file:' ? [`/api/indicadores${sufixo}`] : [];
    try {
      TODOS = window.BDAPI
        ? await BDAPI.fetchWithFallback(urls, { timeoutMs: 8000 })
        : await (forcar ? (await fetch(`/api/indicadores${sufixo}`, { cache: 'no-store' })).json() : BD.indicadores());

      if (window.BDUF && BDUF.salvarCacheIndicadores) BDUF.salvarCacheIndicadores(TODOS);

      anosDisponiveis = [...new Set(TODOS.filter(i => /per capita/i.test(i.nome)).map(i => +i.anoReferencia))].sort((a, b) => b - a);
      if (!anosDisponiveis.length) throw new Error('sem anos');
      $('ano').innerHTML = anosDisponiveis.map(a => `<option value="${a}">${a}</option>`).join('');

      const urlParams = window.BDURL
        ? BDURL.ler({ ano: anosDisponiveis[0], regiao: 'Todas', uf: '', taxa: TAXA_PADRAO_PCT })
        : { ano: anosDisponiveis[0], regiao: 'Todas', uf: '', taxa: TAXA_PADRAO_PCT };

      const paramAno = Number(urlParams.ano);
      const anoInicial = anosDisponiveis.includes(paramAno) ? paramAno : anosDisponiveis[0];
      $('ano').value = anoInicial;
      montar(anoInicial);

      const paramUf = String(urlParams.uf || '').toUpperCase();
      if (paramUf && D_ALL.some(d => d.sigla === paramUf)) {
        selecionarEstado(paramUf);
      }
    } catch (e) {
      $('tbody').innerHTML = '<tr><td colspan="9" class="py-4 din-red">Não foi possível carregar os indicadores. <button type="button" onclick="carregarIndicadoresImposto(true)" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button></td></tr>';
      console.error(e);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '↻ Atualizar dados';
      }
    }
  }

  Object.assign(window, {
    montar,
    citarImpostoABNT,
    mudarTaxa,
    alterarMetricaMapa,
    setRegiao,
    voltarParaRegiao,
    setAba,
    baixarHistUfPNG,
    selecionarEstado,
    tabela,
    exportarCSV,
    ord,
    setAbaInf,
    baixarGrafInfPNG,
    renderComparar,
    carregarIndicadoresImposto
  });

  (() => {
    const urlParams = window.BDURL
      ? BDURL.ler({ ano: ANO_PADRAO, regiao: 'Todas', uf: '', taxa: TAXA_PADRAO_PCT })
      : { ano: ANO_PADRAO, regiao: 'Todas', uf: '', taxa: TAXA_PADRAO_PCT };

    const paramTaxa = parseFloat(urlParams.taxa);
    if (!Number.isNaN(paramTaxa) && paramTaxa >= 20 && paramTaxa <= 45) {
      TAXA = paramTaxa / 100;
      $('rngTaxa').value = paramTaxa;
      $('lblTaxa').textContent = BD.num(paramTaxa, 1) + '% do PIB';
    }
    if (urlParams.regiao && BDUF.REGIOES.includes(urlParams.regiao)) {
      regiaoSel = urlParams.regiao;
    }

    renderBotoesRegiao();
    iniciarMapa();
    carregarIndicadoresImposto(false);
  })();
})();