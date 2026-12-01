(() => {
  const ANO_PADRAO = 2024;
  const CARGA_TRIBUTARIA_PADRAO = 0.324; // 32,4% do PIB (STN)

  let ufSelecionada = 'SP';
  let nomeUfSelecionada = 'São Paulo';
  let anoSelecionado = ANO_PADRAO;
  let regiaoSelecionada = 'Todas';
  let modoSelecao = 'regiao'; // 'estado' | 'regiao'
  let abaLateral = 'resumo';  // 'resumo' | 'destaques' | 'evolucao'
  let modoMapa = 'padrao';
  let visaoRanking = 'tabela';

  let colunaOrdenacao = 'pibMil';
  let direcaoOrdenacao = 'desc';

  let todosIndicadores = [];
  let mapaDadosPorUf = {};
  let pibTotalBrasilMil = 0;

  let geoDataBrasil = null;
  let geoPronto = false;
  let chartPib = null;
  let chartPerCapita = null;
  let chartPizzaTop5 = null;
  let chartSetorialUf = null;
  let chartEvolucaoPainel = null;

  const COMPOSICAO_SETORIAL_UF = {
    SP: { agro: 2,  ind: 22, serv: 67, adm: 9,  vocacao: 'Polo Financeiro, Serviços e Tecnologia' },
    RJ: { agro: 1,  ind: 28, serv: 53, adm: 18, vocacao: 'Petróleo, Gás e Serviços' },
    MG: { agro: 9,  ind: 29, serv: 47, adm: 15, vocacao: 'Mineração, Metalurgia e Agroindústria' },
    RS: { agro: 13, ind: 23, serv: 51, adm: 13, vocacao: 'Agroindústria e Metalmecânica' },
    PR: { agro: 14, ind: 25, serv: 49, adm: 12, vocacao: 'Complexo Agroindustrial e Logística' },
    SC: { agro: 7,  ind: 29, serv: 52, adm: 12, vocacao: 'Manufatura, Tecnologia e Portos' },
    BA: { agro: 11, ind: 22, serv: 47, adm: 20, vocacao: 'Petroquímica e Agronegócio' },
    DF: { agro: 1,  ind: 4,  serv: 48, adm: 47, vocacao: 'Centro Administrativo e Serviços' },
    GO: { agro: 18, ind: 21, serv: 45, adm: 16, vocacao: 'Potência Agroindustrial e Fármacos' },
    MT: { agro: 34, ind: 16, serv: 36, adm: 14, vocacao: 'Líder em Commodities Agrícolas' },
    MS: { agro: 26, ind: 21, serv: 37, adm: 16, vocacao: 'Agronegócio e Celulose' },
    PA: { agro: 13, ind: 36, serv: 31, adm: 20, vocacao: 'Complexo Mineral Exportador' },
    PE: { agro: 5,  ind: 20, serv: 52, adm: 23, vocacao: 'Hub de Tecnologia e Serviços' },
    CE: { agro: 6,  ind: 19, serv: 52, adm: 23, vocacao: 'Comércio, Turismo e Renováveis' },
    ES: { agro: 6,  ind: 32, serv: 47, adm: 15, vocacao: 'Siderurgia, Petróleo e Portos' },
    AM: { agro: 5,  ind: 38, serv: 37, adm: 20, vocacao: 'Polo Industrial de Manaus' },
    MA: { agro: 14, ind: 18, serv: 41, adm: 27, vocacao: 'Logística Portuária e Grãos' },
    RN: { agro: 5,  ind: 19, serv: 47, adm: 29, vocacao: 'Energia Eólica e Turismo' },
    PB: { agro: 5,  ind: 15, serv: 47, adm: 33, vocacao: 'Serviços e Administração Pública' },
    AL: { agro: 14, ind: 15, serv: 43, adm: 28, vocacao: 'Setor Sucroenergético e Turismo' },
    PI: { agro: 12, ind: 13, serv: 43, adm: 32, vocacao: 'Expansão Agrícola (Matopiba)' },
    SE: { agro: 6,  ind: 20, serv: 44, adm: 30, vocacao: 'Energia (Óleo e Gás)' },
    RO: { agro: 21, ind: 15, serv: 38, adm: 26, vocacao: 'Pecuária e Grãos' },
    TO: { agro: 24, ind: 12, serv: 36, adm: 28, vocacao: 'Fronteira Agrícola e Logística' },
    AC: { agro: 14, ind: 8,  serv: 38, adm: 40, vocacao: 'Serviços e Dependência Estatal' },
    AP: { agro: 4,  ind: 11, serv: 39, adm: 46, vocacao: 'Administração Pública Federal' },
    RR: { agro: 9,  ind: 9,  serv: 36, adm: 46, vocacao: 'Comércio Fronteiriço e Público' }
  };

  function obterMetricaMapa() {
    return modoMapa === 'perCapita' ? 'perCapita' : 'pibMil';
  }

  function calcularLimitesRecorte() {
    const lista = getEstadosFiltrados();
    const campo = obterMetricaMapa();
    if (!lista.length) return { min: 0, max: 1, minUf: null, maxUf: null };

    let minObj = lista[0], maxObj = lista[0];
    lista.forEach(d => {
      if (d[campo] < minObj[campo]) minObj = d;
      if (d[campo] > maxObj[campo]) maxObj = d;
    });
    return { min: minObj[campo], max: maxObj[campo], minUf: minObj, maxUf: maxObj };
  }

  function corTonalEstado(sigla) {
    const d = mapaDadosPorUf[sigla];
    if (!d || d.pibMil <= 0) return '#74E3B4';
    const campo = obterMetricaMapa();
    const { min, max } = calcularLimitesRecorte();
    if (max <= min) return '#046C4E';
    return BDUF.interpolarVerde((d[campo] - min) / (max - min));
  }

  function atualizarLegendaMapa() {
    const { minUf, maxUf } = calcularLimitesRecorte();
    if (!minUf || !maxUf) return;
    const ehPerCapita = modoMapa === 'perCapita';
    const fmt = d => ehPerCapita
      ? `R$ ${Math.round(d.perCapita).toLocaleString('pt-BR')}`
      : formatarMoedaCompacta(d.pibMil * 1000);

    document.getElementById('legMenorDestaque').innerText = `${minUf.sigla}: ${fmt(minUf)}`;
    document.getElementById('legMaiorDestaque').innerText = `Destaque · ${maxUf.sigla}: ${fmt(maxUf)}`;
  }

  function pertenceARegiao(sigla) {
    return regiaoSelecionada === 'Todas' || BDUF.REGIAO_UF[sigla] === regiaoSelecionada;
  }

  function getEstadosFiltrados() {
    return Object.values(mapaDadosPorUf).filter(d => d.pibMil > 0 && pertenceARegiao(d.sigla));
  }

  function sincronizarURL() {
    if (window.BDURL) {
      BDURL.escrever({
        ano: anoSelecionado || '',
        regiao: regiaoSelecionada && regiaoSelecionada !== 'Todas' ? regiaoSelecionada : '',
        uf: modoSelecao === 'estado' && ufSelecionada ? ufSelecionada : ''
      });
    }
  }

  function renderBotoesRegiao() {
    const container = document.getElementById('btnsRegiao');
    if (!container) return;
    container.innerHTML = BDUF.REGIOES.map(r => {
      const ativo = r === regiaoSelecionada;
      const label = r === 'Todas' ? 'Brasil' : r;
      return `<button type="button" onclick="setRegiao('${r}')"
        class="px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer shrink-0 ${ativo ? 'din-btn border-transparent shadow-sm' : 'din-secondary-bg din-border din-text-muted hover:din-text-main'}">${label}</button>`;
    }).join('');
  }

  function setRegiao(regiao) {
    regiaoSelecionada = regiao;
    modoSelecao = 'regiao';
    renderBotoesRegiao();
    atualizarVisaoFiltrada(true);
  }

  function voltarParaRegiao() {
    modoSelecao = 'regiao';
    atualizarVisaoFiltrada(false);
  }

  function setAbaLateral(aba) {
    abaLateral = aba;
    const on = 'py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'py-1.5 rounded-md din-text-muted hover:din-text-main transition cursor-pointer';
    document.getElementById('abaLatResumo').className = aba === 'resumo' ? on : off;
    document.getElementById('abaLatDestaques').className = aba === 'destaques' ? on : off;
    document.getElementById('abaLatEvolucao').className = aba === 'evolucao' ? on : off;

    document.getElementById('viewLatResumo').classList.toggle('hidden', aba !== 'resumo');
    document.getElementById('viewLatDestaques').classList.toggle('hidden', aba !== 'destaques');
    document.getElementById('viewLatEvolucao').classList.toggle('hidden', aba !== 'evolucao');

    if (aba === 'destaques') renderizarAbaDestaques();
    if (aba === 'evolucao') renderizarEvolucaoPainel();
  }

  window.addEventListener('keydown', function(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      if (modoSelecao === 'estado') voltarParaRegiao();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const sel = document.getElementById('selectAno');
      if (!sel || sel.options.length < 2) return;
      const novoIdx = e.key === 'ArrowLeft'
        ? Math.min(sel.options.length - 1, sel.selectedIndex + 1)
        : Math.max(0, sel.selectedIndex - 1);
      if (novoIdx !== sel.selectedIndex) {
        sel.selectedIndex = novoIdx;
        trocarAno(sel.value);
      }
    }
  });

  window.addEventListener('tema', () => {
    if (geoPronto) pintarMapaD3(false);
    if (Object.keys(mapaDadosPorUf).length > 0) {
      compararEstados();
      renderizarGraficoPizzaTop5();
      if (modoSelecao === 'regiao') exibirDetalhesRegiao();
      else renderizarVocacaoSetorial(ufSelecionada);
      if (abaLateral === 'evolucao') renderizarEvolucaoPainel();
    }
  });

  function formatarMoedaCompacta(valorReais) {
    if (window.BDFmt) return BDFmt.compactBRL(valorReais);
    if (!valorReais || valorReais <= 0) return 'R$ 0,00';
    if (valorReais >= 1e12) return 'R$ ' + (valorReais / 1e12).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' tri';
    if (valorReais >= 1e9)  return 'R$ ' + (valorReais / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
    if (valorReais >= 1e6)  return 'R$ ' + (valorReais / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi';
    return 'R$ ' + valorReais.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function popularSelects() {
    const s1 = document.getElementById('uf1');
    const s2 = document.getElementById('uf2');
    BDUF.UFS.forEach(uf => {
      s1.innerHTML += `<option value="${uf}" ${uf === 'SP' ? 'selected' : ''}>${uf}</option>`;
      s2.innerHTML += `<option value="${uf}" ${uf === 'RJ' ? 'selected' : ''}>${uf}</option>`;
    });
  }

  function obterSeriePibUf(sigla) {
    const porAno = {};
    todosIndicadores.forEach(ind => {
      if (!ind.estado || !ind.estado.sigla) return;
      if (ind.estado.sigla.toUpperCase() !== sigla) return;
      if ((ind.nome || '').toLowerCase() !== 'pib estadual') return;
      const ano = Number(ind.anoReferencia);
      const val = Number(ind.valor);
      if (!Number.isNaN(ano) && !Number.isNaN(val) && val > 0) {
        porAno[ano] = val * 1000;
      }
    });
    return Object.keys(porAno).map(Number).sort((a, b) => a - b).map(a => porAno[a]);
  }

  function montarVoceSabiaPib(ordenadosFiltrados) {
    if (!window.BDVoceSabia || !ordenadosFiltrados.length) return;
    const lider = ordenadosFiltrados[0];
    const top5Share = ordenadosFiltrados.slice(0, 5).reduce((acc, d) => acc + d.sharePib, 0);
    const notas = [
      {
        tag: 'LEITURA CRUZADA',
        titulo: `Concentração do PIB estadual (${anoSelecionado})`,
        texto: `Em <strong>${anoSelecionado}</strong>, <strong>${lider.nome} (${lider.sigla})</strong> lidera o PIB estadual com <strong>${lider.sharePib.toFixed(1)}%</strong> do total nacional (<strong>${formatarMoedaCompacta(lider.pibMil * 1000)}</strong>), e os 5 maiores estados somam <strong>${top5Share.toFixed(1)}%</strong> do PIB do país.`,
        ref: 'IBGE · Contas Regionais (SIDRA 5938)',
        linkHref: '/agro',
        linkTexto: 'Cruzar com Agronegócio (PAM)'
      },
      {
        tag: 'ESTRUTURA SETORIAL',
        titulo: 'PIB alto nem sempre reflete a mesma vocação econômica',
        texto: `Enquanto polos urbanos concentram mais peso em <strong>Serviços</strong> e <strong>Indústria</strong>, estados agrícolas apresentam maior participação da <strong>Agropecuária</strong> no Valor Adicionado — o que muda a sensibilidade a commodities e câmbio.`,
        ref: 'IBGE · Valor Adicionado Bruto',
        linkHref: '/imposto-idh',
        linkTexto: 'Ver Carga Tributária & IDH'
      }
    ];
    BDVoceSabia.render('bdVoceSabiaPib', notas);
  }

  async function atualizarBaseCompleta(forcar = false) {
    const btnAtualizar = document.getElementById('btnAtualizarDadosPib');
    if (forcar && btnAtualizar) {
      btnAtualizar.disabled = true;
      btnAtualizar.innerText = 'Atualizando...';
    }

    if (!forcar) {
      const emCache = window.BDUF && BDUF.obterCacheIndicadores ? BDUF.obterCacheIndicadores() : null;
      const cacheTemAnoPadrao = emCache && emCache.some(i => Number(i.anoReferencia) === ANO_PADRAO);
      if (emCache && emCache.length && cacheTemAnoPadrao) {
        todosIndicadores = emCache;
        processarDadosAno(anoSelecionado);
        return;
      }
    }

    const sufixo = forcar ? `?_t=${Date.now()}` : '';
    const urls = location.protocol !== 'file:' ? [`/api/indicadores${sufixo}`] : [];
    try {
      todosIndicadores = window.BDAPI
        ? await BDAPI.fetchWithFallback(urls, { timeoutMs: 8000 })
        : await (await fetch(`/api/indicadores${sufixo}`, { cache: 'no-store' })).json();

      if (window.BDUF && BDUF.salvarCacheIndicadores) BDUF.salvarCacheIndicadores(todosIndicadores);
      processarDadosAno(anoSelecionado);
    } catch (e) {
      console.error('Erro ao buscar base de indicadores:', e);
      document.getElementById('tabelaRankingBody').innerHTML =
        `<tr><td colspan="7" class="py-4 text-center din-text-muted">Base de indicadores indisponível no momento. <button type="button" onclick="atualizarBaseCompleta(true)" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button></td></tr>`;
    } finally {
      if (btnAtualizar) {
        btnAtualizar.disabled = false;
        btnAtualizar.innerText = '↻ Atualizar dados';
      }
    }
  }

  function processarDadosAno(ano) {
    mapaDadosPorUf = {};
    pibTotalBrasilMil = 0;

    BDUF.UFS.forEach(uf => {
      const comp = COMPOSICAO_SETORIAL_UF[uf] || { agro: 10, ind: 20, serv: 50, adm: 20, vocacao: 'Diversificada' };
      mapaDadosPorUf[uf] = {
        sigla: uf,
        nome: BDUF.NOMES_UF[uf] || uf,
        regiao: BDUF.REGIAO_UF[uf] || '',
        pibMil: 0,
        populacao: 0,
        perCapita: 0,
        sharePib: 0,
        impostoReais: 0,
        setores: comp
      };
    });

    const doAno = todosIndicadores.filter(i => Number(i.anoReferencia) === Number(ano));

    doAno.forEach(ind => {
      if (!ind.estado || !ind.estado.sigla) return;
      const uf = ind.estado.sigla.toUpperCase();
      if (!mapaDadosPorUf[uf]) return;

      if (ind.estado.nome) mapaDadosPorUf[uf].nome = ind.estado.nome;
      const nomeInd = (ind.nome || '').toLowerCase();
      const val = Number(ind.valor) || 0;

      if (nomeInd === 'pib estadual') {
        mapaDadosPorUf[uf].pibMil = val;
        pibTotalBrasilMil += val;
      } else if (nomeInd.includes('popula')) {
        mapaDadosPorUf[uf].populacao = val;
      } else if (nomeInd.includes('per capita')) {
        mapaDadosPorUf[uf].perCapita = val;
      }
    });

    Object.values(mapaDadosPorUf).forEach(d => {
      const pibReais = d.pibMil * 1000;
      d.sharePib = pibTotalBrasilMil > 0 ? (d.pibMil / pibTotalBrasilMil) * 100 : 0;
      d.impostoReais = pibReais * CARGA_TRIBUTARIA_PADRAO;
    });

    document.querySelectorAll('.labelAno').forEach(el => el.innerText = ano);
    atualizarVisaoFiltrada(false);
    compararEstados();
  }

  function atualizarVisaoFiltrada(ajustarZoom = false) {
    const filtrados = getEstadosFiltrados();
    const isBrasil = regiaoSelecionada === 'Todas';

    const pibRecorteMil = filtrados.reduce((acc, d) => acc + d.pibMil, 0);
    const popRecorte = filtrados.reduce((acc, d) => acc + d.populacao, 0);
    const pibRecorteReais = pibRecorteMil * 1000;
    const shareRecorteBR = pibTotalBrasilMil > 0 ? (pibRecorteMil / pibTotalBrasilMil) * 100 : 0;

    document.getElementById('badgeRegiaoAtiva').innerText = isBrasil
      ? `Exibindo todos os ${filtrados.length} estados`
      : `Região ${regiaoSelecionada}: ${filtrados.length} estados (${shareRecorteBR.toFixed(1)}% do PIB nacional)`;

    document.getElementById('kpiPibTitulo').innerHTML = isBrasil
      ? `PIB Nacional Consolidado (<span class="labelAno">${anoSelecionado}</span>)`
      : `PIB da Região ${regiaoSelecionada} (<span class="labelAno">${anoSelecionado}</span>)`;
    document.getElementById('kpiPibBrasil').innerText = formatarMoedaCompacta(pibRecorteReais);
    document.getElementById('kpiPibSub').innerText = isBrasil
      ? 'Fonte oficial: IBGE (SIDRA 5938)'
      : `Equivale a ${shareRecorteBR.toFixed(1)}% do PIB do Brasil`;

    document.getElementById('kpiPopTitulo').innerHTML = isBrasil
      ? `População Total (<span class="labelAno">${anoSelecionado}</span>)`
      : `População — ${regiaoSelecionada} (<span class="labelAno">${anoSelecionado}</span>)`;
    document.getElementById('kpiPopBrasil').innerText = popRecorte > 0
      ? (popRecorte / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' milhões'
      : 'Sincronize o ano';

    document.getElementById('kpiImpostoBrasil').innerText = formatarMoedaCompacta(pibRecorteReais * CARGA_TRIBUTARIA_PADRAO);

    const ordenados = [...filtrados].sort((a, b) => b.pibMil - a.pibMil);
    if (ordenados.length > 0) {
      const lider = ordenados[0];
      if (isBrasil) {
        const somaTop5 = ordenados.slice(0, 5).reduce((acc, d) => acc + d.sharePib, 0);
        document.getElementById('kpiTop5Titulo').innerHTML = `Concentração Top 5 UFs (<span class="labelAno">${anoSelecionado}</span>)`;
        document.getElementById('kpiTop5Share').innerText = `${somaTop5.toFixed(1)}% do PIB`;
        document.getElementById('kpiLiderShare').innerText = `Líder nacional: ${lider.sigla} (${lider.sharePib.toFixed(1)}%)`;
      } else {
        const shareLiderReg = pibRecorteMil > 0 ? (lider.pibMil / pibRecorteMil) * 100 : 0;
        document.getElementById('kpiTop5Titulo').innerHTML = `Peso no PIB Nacional (<span class="labelAno">${anoSelecionado}</span>)`;
        document.getElementById('kpiTop5Share').innerText = `${shareRecorteBR.toFixed(1)}% do Brasil`;
        document.getElementById('kpiLiderShare').innerText = `Destaque na região: ${lider.sigla} (${shareLiderReg.toFixed(1)}% da região)`;
      }
      montarVoceSabiaPib(ordenados);
    }

    document.getElementById('tituloRanking').innerHTML = isBrasil
      ? `Ranking & Concentração Nacional (<span class="labelAno">${anoSelecionado}</span>)`
      : `Ranking & Concentração — ${regiaoSelecionada} (<span class="labelAno">${anoSelecionado}</span>)`;

    atualizarLegendaMapa();
    renderizarTabelaRanking();
    renderizarGraficoPizzaTop5();

    if (geoPronto) pintarMapaD3(ajustarZoom);

    if (modoSelecao === 'regiao') {
      exibirDetalhesRegiao();
    } else {
      exibirDetalhesEstado(ufSelecionada, nomeUfSelecionada);
    }

    renderizarAbaDestaques();
    if (abaLateral === 'evolucao') renderizarEvolucaoPainel();
    atualizarSimulador();
    sincronizarURL();
  }

  function renderizarAbaDestaques() {
    const lista = getEstadosFiltrados();
    const campo = obterMetricaMapa();
    const ordenados = [...lista].sort((a, b) => b[campo] - a[campo]);
    const totalPibRecorte = ordenados.reduce((acc, d) => acc + d.pibMil, 0) || 1;
    const ehPerCapita = modoMapa === 'perCapita';

    document.getElementById('subDestaques').innerText = regiaoSelecionada === 'Todas'
      ? (ehPerCapita ? 'Destaques nacionais em PIB per Capita' : 'Destaques nacionais em PIB')
      : (ehPerCapita ? `Destaques de ${regiaoSelecionada} (PIB per Capita)` : `Destaques de ${regiaoSelecionada} (PIB)`);

    const container = document.getElementById('listaDestaquesRegiao');
    container.innerHTML = ordenados.map((d, idx) => {
      const cor = corTonalEstado(d.sigla);
      const shareReg = (d.pibMil / totalPibRecorte) * 100;
      const isSel = modoSelecao === 'estado' && d.sigla === ufSelecionada;
      const valorTxt = ehPerCapita
        ? `R$ ${Math.round(d.perCapita).toLocaleString('pt-BR')}`
        : formatarMoedaCompacta(d.pibMil * 1000);

      return `
        <div onclick="alternarSelecaoEstado('${d.sigla}', '${d.nome}')"
          class="p-2.5 rounded-lg border cursor-pointer transition flex items-center justify-between gap-3 ${isSel ? 'border-[#16C784] din-card-bg shadow-sm' : 'din-secondary-bg din-border hover:border-[#16C784]'}">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-3 h-3 rounded-sm shrink-0 border border-black/15" style="background:${cor}"></span>
            ${BDUF.htmlBandeira(d.sigla, 18)}
            <div class="min-w-0">
              <p class="text-xs font-bold din-text-main truncate flex items-center gap-1.5">
                <span>${idx + 1}º ${d.nome}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.2 rounded din-card-bg border din-border din-text-muted font-normal">${d.sigla}</span>
              </p>
              <p class="text-[10px] din-text-muted truncate">${d.setores.vocacao}</p>
            </div>
          </div>
          <div class="text-right shrink-0">
            <p class="text-xs font-extrabold din-green">${valorTxt}</p>
            <p class="text-[10px] din-text-muted">${shareReg.toFixed(1)}% ${regiaoSelecionada === 'Todas' ? 'do BR' : 'da região'}</p>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderizarEvolucaoPainel() {
    const porAno = {};
    const isRegiao = modoSelecao === 'regiao';
    const alvoLabel = isRegiao
      ? (regiaoSelecionada === 'Todas' ? 'Brasil' : `Região ${regiaoSelecionada}`)
      : `${nomeUfSelecionada} (${ufSelecionada})`;

    todosIndicadores.forEach(ind => {
      if (!ind.estado || !ind.estado.sigla) return;
      const sigla = ind.estado.sigla.toUpperCase();
      const nomeInd = (ind.nome || '').toLowerCase();
      if (nomeInd !== 'pib estadual') return;

      const inclui = isRegiao ? pertenceARegiao(sigla) : (sigla === ufSelecionada);
      if (!inclui) return;

      const ano = Number(ind.anoReferencia);
      porAno[ano] = (porAno[ano] || 0) + (Number(ind.valor) || 0) * 1000;
    });

    const anos = Object.keys(porAno).map(Number).sort((a, b) => a - b);
    document.getElementById('lblTituloEvolucao').innerText = `PIB histórico — ${alvoLabel}`;

    if (chartEvolucaoPainel) chartEvolucaoPainel.destroy();

    if (anos.length < 2) {
      document.getElementById('badgeCrescEvolucao').innerText = 'Série única';
      document.getElementById('notaEvolucaoPainel').innerText = 'Há apenas 1 ano disponível no banco para este recorte.';
      return;
    }

    const valoresPib = anos.map(a => porAno[a]);
    const valoresImp = valoresPib.map(v => v * CARGA_TRIBUTARIA_PADRAO);
    const cresc = ((valoresPib[valoresPib.length - 1] - valoresPib[0]) / valoresPib[0]) * 100;

    const badge = document.getElementById('badgeCrescEvolucao');
    badge.innerText = `${cresc >= 0 ? '+' : ''}${cresc.toFixed(1)}% (${anos[0]}–${anos[anos.length - 1]})`;
    badge.className = `font-bold tabular-nums ${cresc >= 0 ? 'din-green' : 'din-red'}`;

    document.getElementById('notaEvolucaoPainel').innerText =
      `Evolução nominal consolidada de ${alvoLabel} entre ${anos[0]} e ${anos[anos.length - 1]} (Fonte: IBGE SIDRA 5938).`;

    const opts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: v => formatarMoedaCompacta(v) })
      : { responsive: true, maintainAspectRatio: false };

    chartEvolucaoPainel = new Chart(document.getElementById('graficoEvolucaoPainel'), {
      type: 'line',
      data: {
        labels: anos,
        datasets: [
          { label: 'PIB', data: valoresPib, borderColor: '#046C4E', backgroundColor: 'rgba(22,199,132,0.12)', fill: true, borderWidth: 2.5, tension: 0.25, pointRadius: 4, pointBackgroundColor: '#16C784' },
          { label: 'Arrecadação est. (32,4%)', data: valoresImp, borderColor: '#EA3943', borderDash: [4, 3], borderWidth: 2, tension: 0.25, pointRadius: 3 }
        ]
      },
      options: opts
    });
  }

  function baixarEvolucaoPainelPNG() {
    if (!window.BDChart) return;
    const alvo = modoSelecao === 'regiao'
      ? (regiaoSelecionada === 'Todas' ? 'Brasil' : `Região ${regiaoSelecionada}`)
      : `${nomeUfSelecionada} (${ufSelecionada})`;
    BDChart.baixarPNG('graficoEvolucaoPainel', {
      titulo: `Evolução do PIB e Arrecadação Estimada — ${alvo}`,
      subtitulo: 'Série histórica consolidada',
      fonte: 'IBGE — Contas Regionais (SIDRA 5938)',
      nomeArquivo: `brasilemdados-evolucao-pib-${alvo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    });
  }

  function atualizarSimulador() {
    let pibInicialMil = 0;
    let nomeAlvo = `${nomeUfSelecionada} (${ufSelecionada})`;

    if (modoSelecao === 'regiao') {
      const filtrados = getEstadosFiltrados();
      pibInicialMil = filtrados.reduce((acc, d) => acc + d.pibMil, 0);
      nomeAlvo = regiaoSelecionada === 'Todas' ? 'o Brasil' : `a Região ${regiaoSelecionada}`;
    } else {
      const d = mapaDadosPorUf[ufSelecionada];
      pibInicialMil = d ? d.pibMil : 0;
    }

    if (pibInicialMil <= 0) return;

    document.getElementById('subtituloSimulador').innerText = `Projeção educativa para ${nomeAlvo}`;

    const taxaCrescimento = parseFloat(document.getElementById('sliderCrescimento').value);
    const anosProjecao = parseInt(document.getElementById('sliderAnos').value);

    const elValCresc = document.getElementById('valSliderCrescimento');
    elValCresc.innerText = `${taxaCrescimento >= 0 ? '+' : ''}${taxaCrescimento.toFixed(1)}% ao ano`;
    elValCresc.className = `font-bold ${taxaCrescimento >= 0 ? 'din-green' : 'din-red'}`;

    document.getElementById('valSliderAnos').innerText = `${anosProjecao} ${anosProjecao === 1 ? 'Ano' : 'Anos'}`;

    const pibInicialReais = pibInicialMil * 1000;
    const pibFinalReais = pibInicialReais * Math.pow(1 + (taxaCrescimento / 100), anosProjecao);

    let impostoAcumulado = 0;
    let pibCorrente = pibInicialReais;
    for (let i = 0; i < anosProjecao; i++) {
      pibCorrente *= (1 + (taxaCrescimento / 100));
      impostoAcumulado += (pibCorrente * CARGA_TRIBUTARIA_PADRAO);
    }

    document.getElementById('simResPibFinal').innerText = formatarMoedaCompacta(pibFinalReais);
    document.getElementById('simResImpostoAcumulado').innerText = formatarMoedaCompacta(impostoAcumulado);
  }

  function alternarVisaoRanking(modo) {
    visaoRanking = modo;
    const divTabela = document.getElementById('containerVisaoTabela');
    const divPizza = document.getElementById('containerVisaoPizza');
    const btnTab = document.getElementById('btnVerTabela');
    const btnPiz = document.getElementById('btnVerPizza');

    if (modo === 'pizza') {
      divTabela.classList.add('hidden');
      divPizza.classList.remove('hidden');
      btnPiz.className = 'px-3 py-1.5 rounded-md text-xs font-semibold din-btn transition cursor-pointer';
      btnTab.className = 'px-3 py-1.5 rounded-md text-xs font-semibold din-text-muted hover:din-text-main transition cursor-pointer';
      renderizarGraficoPizzaTop5();
    } else {
      divPizza.classList.add('hidden');
      divTabela.classList.remove('hidden');
      btnTab.className = 'px-3 py-1.5 rounded-md text-xs font-semibold din-btn transition cursor-pointer';
      btnPiz.className = 'px-3 py-1.5 rounded-md text-xs font-semibold din-text-muted hover:din-text-main transition cursor-pointer';
    }
  }

  function ordenarTabela(coluna) {
    if (colunaOrdenacao === coluna) {
      direcaoOrdenacao = direcaoOrdenacao === 'desc' ? 'asc' : 'desc';
    } else {
      colunaOrdenacao = coluna;
      direcaoOrdenacao = coluna === 'nome' ? 'asc' : 'desc';
    }
    renderizarTabelaRanking();
  }

  function renderizarTabelaRanking() {
    const tbody = document.getElementById('tabelaRankingBody');
    const termoBusca = (document.getElementById('inputBuscaUf').value || '').trim().toLowerCase();
    const limite = Number(document.getElementById('selectLimiteTabela').value || 5);

    const todosComPib = getEstadosFiltrados();
    if (todosComPib.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-4 text-center din-text-muted">Sem dados para ${anoSelecionado}. Sincronize no topo!</td></tr>`;
      return;
    }

    let filtrados = todosComPib.filter(d =>
      d.nome.toLowerCase().includes(termoBusca) ||
      d.sigla.toLowerCase().includes(termoBusca)
    );

    filtrados.sort((a, b) => {
      let va = a[colunaOrdenacao];
      let vb = b[colunaOrdenacao];
      if (typeof va === 'string') {
        return direcaoOrdenacao === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return direcaoOrdenacao === 'asc' ? va - vb : vb - va;
    });

    const exibidos = (termoBusca || regiaoSelecionada !== 'Todas') ? filtrados : filtrados.slice(0, limite);

    tbody.innerHTML = exibidos.map((d, idx) => {
      const pibReais = d.pibMil * 1000;
      const isSel = modoSelecao === 'estado' && d.sigla === ufSelecionada;
      const perfilDominante = d.setores.vocacao;
      const serie = obterSeriePibUf(d.sigla);
      const sparkHtml = window.BDUF && BDUF.htmlSparkline ? BDUF.htmlSparkline(serie) : '—';

      return `
        <tr onclick="alternarSelecaoEstado('${d.sigla}', '${d.nome}')"
          class="${isSel ? 'din-secondary-bg' : 'hover:opacity-80'} cursor-pointer transition">
          <td class="py-2.5 px-2 font-bold din-green font-mono sticky left-0 ${isSel ? 'din-secondary-bg' : 'din-card-bg'}">${idx + 1}º</td>
          <td class="py-2.5 px-2 whitespace-nowrap">
            <div class="flex items-center gap-2">
              ${BDUF.htmlBandeira(d.sigla, 18)}
              <span class="font-semibold din-text-main">${d.nome}</span>
              <span class="text-[10px] font-mono px-1.5 py-0.5 rounded din-secondary-bg border din-border din-text-muted">${d.sigla}</span>
            </div>
          </td>
          <td class="py-2.5 px-2 font-bold din-green whitespace-nowrap">${formatarMoedaCompacta(pibReais)}</td>
          <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${d.sharePib.toFixed(1)}%</td>
          <td class="py-2.5 px-2 din-text-main whitespace-nowrap">R$ ${d.perCapita.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</td>
          <td class="py-2.5 px-2 whitespace-nowrap">${sparkHtml}</td>
          <td class="py-2.5 px-2 din-text-muted text-[11px] whitespace-nowrap">${perfilDominante}</td>
        </tr>
      `;
    }).join('');
  }

  function renderizarGraficoPizzaTop5() {
    const listaOrdenada = getEstadosFiltrados().sort((a, b) => b.pibMil - a.pibMil);
    if (listaOrdenada.length === 0) return;

    const isBrasil = regiaoSelecionada === 'Todas';
    const totalRecorteMil = listaOrdenada.reduce((acc, d) => acc + d.pibMil, 0) || 1;
    const top = listaOrdenada.slice(0, 5);
    const outros = listaOrdenada.slice(5);

    const labels = top.map(d => `${d.nome} (${d.sigla})`);
    const valoresPercentuais = top.map(d => Number(((d.pibMil / totalRecorteMil) * 100).toFixed(2)));

    if (outros.length > 0) {
      const shareOutros = outros.reduce((acc, d) => acc + ((d.pibMil / totalRecorteMil) * 100), 0);
      labels.push(`Outros ${outros.length} Estados`);
      valoresPercentuais.push(Number(shareOutros.toFixed(2)));
    }

    document.getElementById('tituloResumoPizza').innerHTML = isBrasil
      ? `Concentração Produtiva (<span class="labelAno">${anoSelecionado}</span>)`
      : `Distribuição — Região ${regiaoSelecionada} (<span class="labelAno">${anoSelecionado}</span>)`;
    document.getElementById('descResumoPizza').innerText = isBrasil
      ? 'Os 5 maiores estados concentram a maior parte do PIB brasileiro, enquanto os outros 22 dividem o restante.'
      : `Participação de cada estado dentro do PIB consolidado da região ${regiaoSelecionada}.`;

    const cores = ['#046C4E', '#16C784', '#2563EB', '#06B6D4', '#F59E0B', '#737780'];
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    const ctx = document.getElementById('graficoPizzaTop5').getContext('2d');
    if (chartPizzaTop5) chartPizzaTop5.destroy();

    chartPizzaTop5 = new Chart(ctx, {
      type: 'pie',
      data: {
        labels: labels,
        datasets: [{
          data: valoresPercentuais,
          backgroundColor: cores.slice(0, labels.length),
          borderColor: isDark ? '#191C20' : '#FFFFFF',
          borderWidth: 2
        }]
      },
      options: {
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function(context) {
                const suf = isBrasil ? 'do PIB Nacional' : `da região ${regiaoSelecionada}`;
                return ` ${context.label}: ${context.parsed}% ${suf}`;
              }
            }
          }
        }
      }
    });

    const divLegenda = document.getElementById('legendaResumoPizza');
    divLegenda.innerHTML = labels.map((nome, i) => {
      const pct = valoresPercentuais[i];
      return `
        <div class="flex justify-between items-center border-b din-border pb-1">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${cores[i]}"></span>
            <span class="din-text-main font-medium">${nome}</span>
          </div>
          <span class="font-bold din-green">${pct}%</span>
        </div>
      `;
    }).join('');
  }

  function alterarModoMapa(novoModo) {
    modoMapa = novoModo;
    atualizarLegendaMapa();
    renderizarAbaDestaques();
    if (geoPronto) pintarMapaD3(false);
  }

  function alternarSelecaoEstado(sigla, nome) {
    if (!sigla) return;
    if (modoSelecao === 'estado' && ufSelecionada === sigla) {
      voltarParaRegiao();
    } else {
      selecionarEstado(sigla, nome);
    }
  }

  function selecionarEstado(sigla, nome) {
    ufSelecionada = sigla;
    nomeUfSelecionada = nome || mapaDadosPorUf[sigla]?.nome || BDUF.NOMES_UF[sigla] || sigla;
    modoSelecao = 'estado';

    if (!pertenceARegiao(sigla)) {
      regiaoSelecionada = 'Todas';
      renderBotoesRegiao();
      atualizarVisaoFiltrada(true);
      return;
    }

    if (geoPronto) pintarMapaD3(false);
    renderizarTabelaRanking();
    exibirDetalhesEstado(ufSelecionada, nomeUfSelecionada);
    renderizarAbaDestaques();
    if (abaLateral === 'evolucao') renderizarEvolucaoPainel();
    atualizarSimulador();
    sincronizarURL();
  }

  async function iniciarMapaD3() {
    const geo = await BDUF.obterGeoJsonBrasil();
    if (!geo) {
      document.getElementById('mapLoading').textContent = 'Não foi possível carregar a malha geográfica do Brasil.';
      return;
    }
    geoDataBrasil = geo;

    const svg = d3.select('#mapaPib');
    const tip = document.getElementById('mapTip');

    svg.on('click', ev => {
      if (ev.target === svg.node() && modoSelecao === 'estado') voltarParaRegiao();
    });

    svg.selectAll('path')
      .data(geo.features)
      .join('path')
      .attr('class', 'cursor-pointer transition-opacity')
      .attr('data-uf', f => f.properties.sigla || '')
      .on('mouseenter', function() {
        const uf = this.getAttribute('data-uf');
        const d = mapaDadosPorUf[uf];
        const nome = d ? d.nome : (BDUF.NOMES_UF[uf] || uf);
        document.getElementById('tipBand').innerHTML = BDUF.htmlBandeira(uf, 18);
        document.getElementById('tipNome').textContent = `${nome} (${uf})`;
        if (d && d.pibMil > 0) {
          document.getElementById('tipShare').textContent = `${d.sharePib.toFixed(1)}% do PIB`;
          document.getElementById('tipShare').classList.remove('hidden');
          document.getElementById('tipVal').textContent = `PIB: ${formatarMoedaCompacta(d.pibMil * 1000)}`;
          document.getElementById('tipSub').textContent = `Per capita: R$ ${Math.round(d.perCapita).toLocaleString('pt-BR')}`;
        } else {
          document.getElementById('tipShare').classList.add('hidden');
          document.getElementById('tipVal').textContent = 'Sem dados';
          document.getElementById('tipSub').textContent = '';
        }
        tip.classList.remove('hidden');
        d3.select(this).raise();
      })
      .on('mousemove', ev => {
        tip.style.left = (ev.clientX + 14) + 'px';
        tip.style.top = (ev.clientY + 14) + 'px';
      })
      .on('mouseleave', () => {
        tip.classList.add('hidden');
        if (modoSelecao === 'estado' && ufSelecionada) {
          svg.selectAll('path').filter(function() { return this.getAttribute('data-uf') === ufSelecionada; }).raise();
        }
      })
      .on('click', function(ev) {
        ev.stopPropagation();
        const uf = this.getAttribute('data-uf');
        const d = mapaDadosPorUf[uf];
        alternarSelecaoEstado(uf, d ? d.nome : BDUF.NOMES_UF[uf]);
      });

    document.getElementById('mapLoading').classList.add('hidden');
    svg.classed('hidden', false);
    geoPronto = true;
    pintarMapaD3(true);
  }

  function pintarMapaD3(ajustarZoom = false) {
    if (!geoPronto || !geoDataBrasil) return;
    const svg = d3.select('#mapaPib');
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const apagado = isDark ? '#14171A' : '#E5E7EB';
    const bordaApagada = isDark ? '#23282E' : '#CBD5E1';
    const bordaNormal = isDark ? '#101214' : '#FFFFFF';
    const bordaSel = isDark ? '#F5F6F7' : '#17191C';

    const paths = svg.selectAll('path');

    if (ajustarZoom) {
      const alvo = regiaoSelecionada === 'Todas'
        ? geoDataBrasil
        : { type: 'FeatureCollection', features: geoDataBrasil.features.filter(f => pertenceARegiao(f.properties.sigla)) };
      const pad = regiaoSelecionada === 'Todas' ? [[16, 16], [584, 544]] : [[34, 34], [566, 526]];
      const proj = d3.geoIdentity().reflectY(true).fitExtent(pad, alvo);
      const pathGen = d3.geoPath().projection(proj);
      paths.attr('d', pathGen);
    }

    paths
      .attr('fill', function() {
        const uf = this.getAttribute('data-uf');
        return pertenceARegiao(uf) ? corTonalEstado(uf) : apagado;
      })
      .attr('fill-opacity', function() {
        const uf = this.getAttribute('data-uf');
        if (!pertenceARegiao(uf)) return 0.35;
        return (modoSelecao === 'estado' && uf === ufSelecionada) ? 0.98 : 0.92;
      })
      .attr('stroke', function() {
        const uf = this.getAttribute('data-uf');
        if (!pertenceARegiao(uf)) return bordaApagada;
        if (modoSelecao === 'estado' && uf === ufSelecionada) return bordaSel;
        return bordaNormal;
      })
      .attr('stroke-width', function() {
        const uf = this.getAttribute('data-uf');
        if (!pertenceARegiao(uf)) return 0.7;
        if (modoSelecao === 'estado' && uf === ufSelecionada) return 2.8;
        return 1.1;
      });

    if (modoSelecao === 'estado' && ufSelecionada) {
      paths.filter(function() { return this.getAttribute('data-uf') === ufSelecionada; }).raise();
    }
  }

  function exibirDetalhesRegiao() {
    const filtrados = getEstadosFiltrados();
    if (!filtrados.length) return;

    const isBrasil = regiaoSelecionada === 'Todas';
    const pibMil = filtrados.reduce((acc, d) => acc + d.pibMil, 0);
    const pibReais = pibMil * 1000;
    const popTotal = filtrados.reduce((acc, d) => acc + d.populacao, 0);
    const perCapita = popTotal > 0 ? pibReais / popTotal : 0;
    const shareBR = pibTotalBrasilMil > 0 ? (pibMil / pibTotalBrasilMil) * 100 : 0;

    document.getElementById('btnVoltarRegiao').classList.add('hidden');
    document.getElementById('labelRegiaoEstado').innerText = isBrasil ? 'Consolidado Nacional' : 'Região Selecionada';
    document.getElementById('bandeiraEstado').innerHTML = BDUF.htmlBandeira('BR', 26);
    document.getElementById('tituloEstado').innerText = isBrasil ? 'Brasil (Consolidado)' : `Região ${regiaoSelecionada}`;
    document.getElementById('badgeUf').innerText = isBrasil ? 'BR' : `${filtrados.length} UFs`;

    document.getElementById('listaIndicadores').innerHTML = `
      <div class="din-secondary-bg border din-border rounded-lg p-2.5 flex justify-between items-center">
        <div>
          <p class="text-xs font-semibold din-text-main">${isBrasil ? 'PIB Nacional' : 'PIB Regional Consolidado'}</p>
          <p class="text-[11px] din-text-muted">IBGE · Soma das ${filtrados.length} UFs (${anoSelecionado})</p>
        </div>
        <div class="text-right">
          <p class="text-sm font-bold din-green">${formatarMoedaCompacta(pibReais)}</p>
          <p class="text-[11px] din-text-muted">${shareBR.toFixed(1)}% do Brasil</p>
        </div>
      </div>
      <div class="din-secondary-bg border din-border rounded-lg p-2.5 flex justify-between items-center">
        <div>
          <p class="text-xs font-semibold din-text-main">População Total</p>
          <p class="text-[11px] din-text-muted">IBGE (${anoSelecionado})</p>
        </div>
        <div class="text-right">
          <p class="text-sm font-bold din-text-main">${popTotal.toLocaleString('pt-BR')}</p>
          <p class="text-[11px] din-text-muted">habitantes</p>
        </div>
      </div>
      <div class="din-secondary-bg border din-border rounded-lg p-2.5 flex justify-between items-center">
        <div>
          <p class="text-xs font-semibold din-text-main">PIB per Capita Médio</p>
          <p class="text-[11px] din-text-muted">Média ponderada do recorte</p>
        </div>
        <div class="text-right">
          <p class="text-sm font-bold din-green">R$ ${Math.round(perCapita).toLocaleString('pt-BR')}</p>
          <p class="text-[11px] din-text-muted">por habitante</p>
        </div>
      </div>
    `;

    let agro = 0, ind = 0, serv = 0, adm = 0;
    const pesoTotal = pibMil || 1;
    filtrados.forEach(d => {
      const p = d.pibMil / pesoTotal;
      agro += d.setores.agro * p;
      ind += d.setores.ind * p;
      serv += d.setores.serv * p;
      adm += d.setores.adm * p;
    });

    const compRegiao = {
      serv: Math.round(serv),
      ind: Math.round(ind),
      agro: Math.round(agro),
      adm: Math.max(0, 100 - Math.round(serv) - Math.round(ind) - Math.round(agro)),
      vocacao: isBrasil
        ? 'Composição ponderada do PIB brasileiro'
        : `Composição ponderada da Região ${regiaoSelecionada}`
    };
    desenharVocacao(compRegiao);
  }

  function exibirDetalhesEstado(sigla, nomeOpcional) {
    ufSelecionada = sigla;
    if (nomeOpcional) nomeUfSelecionada = nomeOpcional;

    const btnVoltar = document.getElementById('btnVoltarRegiao');
    btnVoltar.innerText = regiaoSelecionada === 'Todas' ? '← Ver Brasil' : `← Ver ${regiaoSelecionada}`;
    btnVoltar.classList.remove('hidden');

    document.getElementById('badgeUf').innerText = sigla;
    document.getElementById('labelRegiaoEstado').innerText = `Estado Selecionado · ${BDUF.REGIAO_UF[sigla] || 'Brasil'}`;
    document.getElementById('bandeiraEstado').innerHTML = BDUF.htmlBandeira(sigla, 26);
    document.getElementById('tituloEstado').innerText = nomeUfSelecionada;

    const container = document.getElementById('listaIndicadores');
    const indicadoresUfAno = todosIndicadores.filter(i =>
      i.estado && i.estado.sigla && i.estado.sigla.toUpperCase() === sigla && Number(i.anoReferencia) === Number(anoSelecionado)
    );

    if (indicadoresUfAno.length === 0) {
      container.innerHTML = `<div class="border din-border rounded-lg p-3 text-xs din-red">Sem dados salvos para ${sigla} em ${anoSelecionado}.</div>`;
    } else {
      container.innerHTML = indicadoresUfAno.map(ind => `
        <div class="din-secondary-bg border din-border rounded-lg p-2.5 flex justify-between items-center">
          <div>
            <p class="text-xs font-semibold din-text-main">${ind.nome}</p>
            <p class="text-[11px] din-text-muted">${ind.fonte || 'IBGE'}</p>
          </div>
          <div class="text-right">
            <p class="text-sm font-bold din-green">${Number(ind.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p class="text-[11px] din-text-muted">${ind.unidade || ''}</p>
          </div>
        </div>
      `).join('');
    }

    renderizarVocacaoSetorial(sigla);
  }

  function renderizarVocacaoSetorial(sigla) {
    const comp = COMPOSICAO_SETORIAL_UF[sigla] || { agro: 10, ind: 20, serv: 50, adm: 20, vocacao: 'Diversificada' };
    desenharVocacao(comp);
  }

  function desenharVocacao(comp) {
    document.getElementById('lblVocacaoDominante').innerText = comp.vocacao;

    const setores = [
      { nome: 'Serviços', valor: comp.serv, cor: '#16C784' },
      { nome: 'Indústria', valor: comp.ind,  cor: '#2563EB' },
      { nome: 'Agropecuária', valor: comp.agro, cor: '#F59E0B' },
      { nome: 'Adm. Pública', valor: comp.adm, cor: '#EA3943' }
    ];

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const ctx = document.getElementById('graficoSetorialUf').getContext('2d');
    if (chartSetorialUf) chartSetorialUf.destroy();

    chartSetorialUf = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: setores.map(s => s.nome),
        datasets: [{
          data: setores.map(s => s.valor),
          backgroundColor: setores.map(s => s.cor),
          borderColor: isDark ? '#22262B' : '#F0F2F5',
          borderWidth: 2
        }]
      },
      options: { cutout: '60%', plugins: { legend: { display: false } } }
    });

    document.getElementById('listaBarrasSetoriais').innerHTML = setores.map(s => `
      <div>
        <div class="flex justify-between text-[11px] mb-0.5">
          <span class="din-text-muted">${s.nome}</span>
          <span class="font-bold din-text-main">${s.valor}%</span>
        </div>
        <div class="w-full din-card-bg border din-border h-1.5 rounded-full overflow-hidden">
          <div class="h-full" style="width:${s.valor}%; background:${s.cor}"></div>
        </div>
      </div>
    `).join('');
  }

  async function trocarAno(novoAno) {
    anoSelecionado = Number(novoAno);
    processarDadosAno(anoSelecionado);
  }

  function compararEstados() {
    const uf1 = document.getElementById('uf1').value;
    const uf2 = document.getElementById('uf2').value;

    const d1 = mapaDadosPorUf[uf1] || { pibMil: 0, perCapita: 0 };
    const d2 = mapaDadosPorUf[uf2] || { pibMil: 0, perCapita: 0 };

    const ctx1 = document.getElementById('graficoPib').getContext('2d');
    const ctx2 = document.getElementById('graficoPerCapita').getContext('2d');

    if (chartPib) chartPib.destroy();
    if (chartPerCapita) chartPerCapita.destroy();

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#F5F6F7' : '#17191C';
    const mutedColor = isDark ? '#9299A3' : '#737780';
    const gridColor = isDark ? '#2B3036' : '#E5E7EB';

    const opcoesPadrao = {
      plugins: { legend: { labels: { color: textColor } } },
      scales: {
        x: { ticks: { color: mutedColor }, grid: { color: gridColor } },
        y: { ticks: { color: mutedColor }, grid: { color: gridColor } }
      }
    };

    chartPib = new Chart(ctx1, {
      type: 'bar',
      data: {
        labels: [uf1, uf2],
        datasets: [{
          label: `PIB Estadual ${anoSelecionado} (em Mil R$)`,
          data: [d1.pibMil, d2.pibMil],
          backgroundColor: ['#16C784', '#2563EB'],
          borderRadius: 6
        }]
      },
      options: opcoesPadrao
    });

    chartPerCapita = new Chart(ctx2, {
      type: 'bar',
      data: {
        labels: [uf1, uf2],
        datasets: [{
          label: `PIB per capita ${anoSelecionado} (R$)`,
          data: [d1.perCapita, d2.perCapita],
          backgroundColor: ['#16C784', '#EA3943'],
          borderRadius: 6
        }]
      },
      options: opcoesPadrao
    });
  }

  Object.assign(window, {
    trocarAno,
    setRegiao,
    voltarParaRegiao,
    setAbaLateral,
    baixarEvolucaoPainelPNG,
    atualizarSimulador,
    alternarVisaoRanking,
    ordenarTabela,
    renderizarTabelaRanking,
    alterarModoMapa,
    alternarSelecaoEstado,
    compararEstados,
    atualizarBaseCompleta
  });

  window.onload = async () => {
    const urlParams = window.BDURL
      ? BDURL.ler({ ano: ANO_PADRAO, regiao: 'Todas', uf: '' })
      : { ano: ANO_PADRAO, regiao: 'Todas', uf: '' };

    const paramAno = Number(urlParams.ano);
    const selAno = document.getElementById('selectAno');
    if (paramAno && Array.from(selAno.options).some(o => Number(o.value) === paramAno)) {
      anoSelecionado = paramAno;
      selAno.value = String(paramAno);
    }
    if (urlParams.regiao && BDUF.REGIOES.includes(urlParams.regiao)) {
      regiaoSelecionada = urlParams.regiao;
    }

    renderBotoesRegiao();
    popularSelects();
    await iniciarMapaD3();
    await atualizarBaseCompleta(false);

    const paramUf = String(urlParams.uf || '').toUpperCase();
    if (paramUf && BDUF.UFS.includes(paramUf)) {
      selecionarEstado(paramUf, mapaDadosPorUf[paramUf]?.nome);
    }
  };
})();