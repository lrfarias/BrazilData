(() => {
  const $ = id => document.getElementById(id);
  const fmtNum = (v, d = 0) => window.BDFmt ? BDFmt.num(v, d) : Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtMoeda = v => window.BDFmt ? BDFmt.compactBRL(v) : Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const fmtTon = t => window.BDFmt ? BDFmt.ton(t) : fmtNum(t, 0) + ' t';

  const CULTURAS = [
    { id: '40124', nome: 'Soja em grão' },
    { id: '40122', nome: 'Milho em grão' },
    { id: '40092', nome: 'Café em grão' },
    { id: '40096', nome: 'Cana-de-açúcar' },
    { id: '40076', nome: 'Arroz em casca' },
    { id: '40075', nome: 'Algodão herbáceo' },
    { id: '40106', nome: 'Feijão em grão' }
  ];

  const AGRO_CACHE_TTL_MS = 15 * 60 * 1000;
  let culturaSel = CULTURAS[0];
  let anoSafra = '';
  let dadosUf = [];
  let totaisBrasil = { prod: 0, valor: 0, area: 0, rend: 0 };
  let ufInspecionada = null;
  let geoPronto = false;
  let chartAgro = null;

  window.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape' && ufInspecionada) limparSelecaoAgro();
  });

  window.addEventListener('tema', () => {
    if (dadosUf.length) atualizarVisualizacaoAgro();
  });

  function fmtMetricaAgro(d, k) {
    if (!d) return '—';
    if (k === 'prod') return fmtTon(d.prod);
    if (k === 'valor') return fmtMoeda(d.valor);
    if (k === 'area') return fmtNum(d.area, 0) + ' ha';
    if (k === 'rend') return fmtNum(d.rend, 0) + ' kg/ha';
    return '—';
  }

  function alternarSelecaoUf(uf) {
    if (!uf) return;
    ufInspecionada = (ufInspecionada === uf) ? null : uf;
    atualizarVisualizacaoAgro();
  }

  function limparSelecaoAgro() {
    ufInspecionada = null;
    atualizarVisualizacaoAgro();
  }

  function renderBotoesCultura() {
    $('btnsCultura').innerHTML = CULTURAS.map(c => {
      const on = c.id === culturaSel.id;
      return `<button type="button" onclick="selecionarCultura('${c.id}')"
        class="px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer shrink-0 ${on ? 'din-btn border-transparent shadow-sm' : 'din-secondary-bg din-border din-text-muted hover:din-text-main'}">${c.nome}</button>`;
    }).join('');
  }

  async function selecionarCultura(id) {
    culturaSel = CULTURAS.find(c => c.id === id) || CULTURAS[0];
    renderBotoesCultura();
    $('titMapaAgro').textContent = `Mapa da Produção — ${culturaSel.nome}`;
    await carregarDadosCultura();
  }

  function processarLinhasSidra(linhas) {
    const porAnoUf = {};
    let ultimoAno = '';

    linhas.forEach(row => {
      const ano = String(row.D3N || '').trim();
      const codUf = String(row.D1C || '').slice(0, 2);
      const sigla = BDUF.IBGE_UF[codUf];
      if (!sigla || !ano) return;
      if (!ultimoAno || ano > ultimoAno) ultimoAno = ano;

      const nome = String(row.D1N || sigla).replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();
      const varCod = String(row.D2C || '');
      const valNum = parseFloat(String(row.V || '').replace(',', '.'));
      if (Number.isNaN(valNum)) return;

      const chave = `${ano}__${sigla}`;
      if (!porAnoUf[chave]) porAnoUf[chave] = { ano, sigla, nome, area: 0, prod: 0, valor: 0 };
      if (varCod === '216') porAnoUf[chave].area = valNum;
      else if (varCod === '214') porAnoUf[chave].prod = valNum;
      else if (varCod === '215') porAnoUf[chave].valor = valNum * 1000;
    });

    const anosOrdenados = [...new Set(Object.values(porAnoUf).map(x => x.ano))].sort();
    anoSafra = ultimoAno || anosOrdenados[anosOrdenados.length - 1] || '';

    const porUf = {};
    const seriesPorUf = {};

    anosOrdenados.forEach(ano => {
      Object.values(porAnoUf)
        .filter(x => x.ano === ano)
        .forEach(x => {
          if (!seriesPorUf[x.sigla]) seriesPorUf[x.sigla] = [];
          seriesPorUf[x.sigla].push(x.prod);
        });
    });

    Object.values(porAnoUf)
      .filter(x => x.ano === anoSafra)
      .forEach(x => {
        porUf[x.sigla] = {
          sigla: x.sigla,
          nome: x.nome,
          area: x.area,
          prod: x.prod,
          valor: x.valor,
          serieProd: seriesPorUf[x.sigla] || []
        };
      });

    const lista = Object.values(porUf).filter(d => d.prod > 0 || d.valor > 0);
    const totProd = lista.reduce((a, d) => a + d.prod, 0);
    const totValor = lista.reduce((a, d) => a + d.valor, 0);
    const totArea = lista.reduce((a, d) => a + d.area, 0);

    totaisBrasil = {
      prod: totProd,
      valor: totValor,
      area: totArea,
      rend: totArea > 0 ? (totProd * 1000) / totArea : 0
    };

    lista.forEach(d => {
      d.shareProd = totProd > 0 ? (d.prod / totProd) * 100 : 0;
      d.shareValor = totValor > 0 ? (d.valor / totValor) * 100 : 0;
      d.rend = d.area > 0 ? (d.prod * 1000) / d.area : 0;
    });

    return lista.sort((a, b) => b.prod - a.prod);
  }

  async function carregarDadosCultura() {
    const cacheKey = `bd_agro_sidra_v1_${culturaSel.id}`;
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.linhas) && parsed.linhas.length && (Date.now() - parsed.ts) < AGRO_CACHE_TTL_MS) {
          dadosUf = processarLinhasSidra(parsed.linhas);
          dadosUf.forEach((d, idx) => d.rankProd = idx + 1);
          aplicarEstadoCulturaCarregado();
          return;
        }
      }
    } catch {}

    $('statusAgro').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#16C784] animate-pulse"></span><span>Carregando ${culturaSel.nome} (IBGE PAM)...</span>`;
    const pathSidra = `/values/t/5457/n3/all/v/216,214,215/p/last%205/c782/${culturaSel.id}`;

    try {
      const json = await BDAPI.sidra(pathSidra);
      const linhas = json.slice(1);
      if (!linhas.length) throw new Error('Sem dados');

      try { sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), linhas })); } catch {}

      dadosUf = processarLinhasSidra(linhas);
      dadosUf.forEach((d, idx) => d.rankProd = idx + 1);
      aplicarEstadoCulturaCarregado();
    } catch (e) {
      console.error(e);
      $('statusAgro').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#EA3943]"></span><span>IBGE PAM indisponível no momento. <button type="button" onclick="carregarDadosCultura()" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button></span>`;
    }
  }

  function montarVoceSabiaAgro(lider) {
    if (!window.BDVoceSabia || !dadosUf.length) return;
    const notas = [];

    if (lider) {
      const top3Share = dadosUf.slice(0, 3).reduce((acc, item) => acc + item.shareProd, 0);
      notas.push({
        tag: 'LEITURA CRUZADA',
        titulo: `Concentração regional em ${culturaSel.nome}`,
        texto: `Em <strong>${anoSafra || 'IBGE PAM'}</strong>, <strong>${lider.nome} (${lider.sigla})</strong> lidera a produção nacional de <strong>${culturaSel.nome}</strong> com <strong>${fmtNum(lider.shareProd, 1)}%</strong> do total (<strong>${fmtTon(lider.prod)}</strong>). Os 3 maiores estados concentram <strong>${fmtNum(top3Share, 1)}%</strong> da colheita.`,
        ref: `IBGE PAM · Tabela SIDRA 5457 (${culturaSel.nome})`,
        linkHref: '/terminal-pib',
        linkTexto: 'Ver PIB e vocação estadual'
      });
    }

    const maiorRend = [...dadosUf].sort((a, b) => b.rend - a.rend)[0];
    if (maiorRend && totaisBrasil.rend > 0) {
      const diff = ((maiorRend.rend - totaisBrasil.rend) / totaisBrasil.rend) * 100;
      notas.push({
        tag: 'PRODUTIVIDADE',
        titulo: 'Volume colhido nem sempre é o maior rendimento por hectare',
        texto: `A média nacional ponderada de <strong>${culturaSel.nome}</strong> é de <strong>${fmtNum(totaisBrasil.rend, 0)} kg/ha</strong>, enquanto <strong>${maiorRend.nome} (${maiorRend.sigla})</strong> alcança <strong>${fmtNum(maiorRend.rend, 0)} kg/ha</strong> (${diff >= 0 ? '+' : ''}${fmtNum(diff, 1)}% frente à média do Brasil).`,
        ref: 'IBGE PAM · Rendimento médio (kg/ha)'
      });
    }

    BDVoceSabia.render('bdVoceSabiaAgro', notas);
  }

  function aplicarEstadoCulturaCarregado() {
    $('lblAnoSafra').textContent = `Ano de referência: ${anoSafra}`;
    $('kProdTotal').textContent = fmtTon(totaisBrasil.prod);
    $('kValorTotal').textContent = fmtMoeda(totaisBrasil.valor);
    $('kAreaTotal').textContent = fmtNum(totaisBrasil.area, 0) + ' ha';

    let lider = null;
    if (dadosUf.length) {
      lider = dadosUf[0];
      $('kLiderAgro').textContent = `${lider.sigla} · ${fmtTon(lider.prod)}`;
      $('kLiderShare').textContent = `${lider.nome} (${fmtNum(lider.shareProd, 1)}% do Brasil)`;
      if (ufInspecionada && !dadosUf.some(x => x.sigla === ufInspecionada)) ufInspecionada = null;
    }

    $('statusAgro').innerHTML = `<span class="w-2 h-2 rounded-full bg-[#16C784]"></span><span>IBGE PAM (${anoSafra}) · ${culturaSel.nome}</span>`;
    atualizarVisualizacaoAgro();
    montarVoceSabiaAgro(lider);
  }

  function atualizarVisualizacaoAgro() {
    if (!dadosUf.length) return;
    const k = $('selMetricaAgro').value;
    if (window.BDURL) {
      BDURL.escrever({
        cultura: culturaSel.id,
        uf: ufInspecionada || '',
        metrica: k
      });
    }
    const ordenados = [...dadosUf].sort((a, b) => b[k] - a[k]);
    const dMin = ordenados[ordenados.length - 1];
    const dMax = ordenados[0];

    $('legMinAgro').textContent = `${dMin.sigla}: ${fmtMetricaAgro(dMin, k)}`;
    $('legMaxAgro').textContent = `Destaque · ${dMax.sigla}: ${fmtMetricaAgro(dMax, k)}`;

    pintarMapaAgro(k, dMin[k], dMax[k]);
    pintarRaioXAgro();
    desenharTopAgro(k, ordenados);
    renderizarTabelaAgro(ordenados);
  }

  function pintarRaioXAgro() {
    const d = ufInspecionada ? dadosUf.find(x => x.sigla === ufInspecionada) : null;

    if (!d) {
      $('btnVoltarBrasilAgro').classList.add('hidden');
      $('rxScopeLbl').textContent = 'Consolidado Nacional';
      $('rxUfBand').innerHTML = BDUF.htmlBandeira('BR', 24);
      $('rxUfNome').textContent = 'Brasil (Consolidado)';
      $('rxUfBadge').textContent = `${dadosUf.length} UFs`;
      $('rxProd').textContent = fmtTon(totaisBrasil.prod);
      $('rxShareProd').textContent = `100% da safra nacional (${culturaSel.nome})`;
      $('rxValor').textContent = fmtMoeda(totaisBrasil.valor);
      $('rxShareValor').textContent = 'Valor total na lavoura';
      $('rxArea').textContent = fmtNum(totaisBrasil.area, 0) + ' ha';
      $('rxRend').textContent = fmtNum(totaisBrasil.rend, 0) + ' kg/ha';
      $('rxRendSub').textContent = 'média nacional ponderada';
      return;
    }

    const regiao = BDUF.REGIAO_UF[d.sigla] || 'Brasil';
    $('btnVoltarBrasilAgro').classList.remove('hidden');
    $('rxScopeLbl').textContent = `${regiao} · #${d.rankProd}º produtor nacional`;
    $('rxUfBand').innerHTML = BDUF.htmlBandeira(d.sigla, 24);
    $('rxUfNome').textContent = d.nome;
    $('rxUfBadge').textContent = d.sigla;
    $('rxProd').textContent = fmtTon(d.prod);
    $('rxShareProd').textContent = `${fmtNum(d.shareProd, 1)}% da produção nacional`;
    $('rxValor').textContent = fmtMoeda(d.valor);
    $('rxShareValor').textContent = `${fmtNum(d.shareValor, 1)}% do valor nacional`;
    $('rxArea').textContent = fmtNum(d.area, 0) + ' ha';
    $('rxRend').textContent = fmtNum(d.rend, 0) + ' kg/ha';
    const diffRend = totaisBrasil.rend > 0 ? ((d.rend - totaisBrasil.rend) / totaisBrasil.rend) * 100 : 0;
    $('rxRendSub').innerHTML = `<span class="${diffRend >= 0 ? 'din-green' : 'din-red'} font-semibold">${diffRend >= 0 ? '+' : ''}${fmtNum(diffRend, 1)}% vs média BR</span>`;
  }

  function desenharTopAgro(k, ordenados) {
    const top8 = ordenados.slice(0, 8);
    const c = window.BDChart ? BDChart.getCoresTema() : { tx: '#17191C', mu: '#737780', grid: '#E5E7EB' };

    if (chartAgro) chartAgro.destroy();
    chartAgro = new Chart($('grafTopAgro'), {
      type: 'bar',
      data: {
        labels: top8.map(x => x.sigla),
        datasets: [{
          label: culturaSel.nome,
          data: top8.map(x => Number(x[k].toFixed(2))),
          backgroundColor: top8.map((x, idx) =>
            x.sigla === ufInspecionada
              ? '#2563EB'
              : BDUF.interpolarVerde(1 - idx / Math.max(1, top8.length - 1))
          ),
          borderRadius: 5
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        onHover: (ev, els) => { ev.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
        onClick: (_, els) => {
          if (els.length && top8[els[0].index]) alternarSelecaoUf(top8[els[0].index].sigla);
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => ` ${top8[ctx.dataIndex].nome}: ${fmtMetricaAgro(top8[ctx.dataIndex], k)}`
            }
          }
        },
        scales: {
          x: { ticks: { color: c.mu, maxTicksLimit: 5 }, grid: { color: c.grid } },
          y: { ticks: { color: c.tx, font: { weight: 'bold' } }, grid: { display: false } }
        }
      }
    });
  }

  function renderizarTabelaAgro(ordenados) {
    const termo = ($('buscaUfAgro')?.value || '').trim().toLowerCase();
    const filtrados = termo
      ? ordenados.filter(d => d.nome.toLowerCase().includes(termo) || d.sigla.toLowerCase().includes(termo))
      : ordenados;

    if (!filtrados.length) {
      $('tbodyAgro').innerHTML = `<tr><td colspan="8" class="py-4 text-center din-text-muted">Nenhum estado encontrado para "${termo}".</td></tr>`;
      return;
    }

    $('tbodyAgro').innerHTML = filtrados.map((d, idx) => {
      const sel = d.sigla === ufInspecionada;
      const sparkHtml = window.BDUF && BDUF.htmlSparkline ? BDUF.htmlSparkline(d.serieProd) : '—';
      return `<tr onclick="alternarSelecaoUf('${d.sigla}')"
        class="cursor-pointer transition hover:opacity-85 ${sel ? 'din-secondary-bg' : ''}">
        <td class="py-2.5 px-2 font-bold din-green font-mono sticky left-0 ${sel ? 'din-secondary-bg' : 'din-card-bg'}">${idx + 1}º</td>
        <td class="py-2.5 px-2 whitespace-nowrap">
          <div class="flex items-center gap-2">
            ${BDUF.htmlBandeira(d.sigla, 18)}
            <span class="font-semibold din-text-main">${d.nome}</span>
            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded din-secondary-bg border din-border din-text-muted">${d.sigla}</span>
          </div>
        </td>
        <td class="py-2.5 px-2 font-bold din-green whitespace-nowrap">${fmtTon(d.prod)}</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${fmtNum(d.shareProd, 1)}%</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${fmtMoeda(d.valor)}</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${fmtNum(d.area, 0)} ha</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${fmtNum(d.rend, 0)} kg/ha</td>
        <td class="py-2.5 px-2 whitespace-nowrap">${sparkHtml}</td>
      </tr>`;
    }).join('');
  }

  async function iniciarMapaAgro() {
    const geo = await BDUF.obterGeoJsonBrasil();
    if (!geo) { $('mapLoading').textContent = 'Não foi possível carregar a malha do Brasil.'; return; }

    const svg = d3.select('#mapaAgro');
    const proj = d3.geoIdentity().reflectY(true).fitExtent([[16, 16], [584, 544]], geo);
    const path = d3.geoPath().projection(proj);
    const tip = $('mapTip');

    svg.on('click', ev => {
      if (ev.target === svg.node() && ufInspecionada) limparSelecaoAgro();
    });

    svg.selectAll('path')
      .data(geo.features)
      .join('path')
      .attr('class', 'cursor-pointer transition-opacity')
      .attr('d', path)
      .attr('data-uf', f => f.properties.sigla || '')
      .on('mouseenter', function() {
        const uf = this.getAttribute('data-uf');
        const d = dadosUf.find(x => x.sigla === uf);
        const k = $('selMetricaAgro').value;
        const nome = d ? d.nome : (BDUF.NOMES_UF[uf] || uf);
        $('tipBand').innerHTML = BDUF.htmlBandeira(uf, 18);
        $('tipNome').textContent = `${nome} (${uf})`;
        $('tipVal').textContent = d ? fmtMetricaAgro(d, k) : 'Sem produção registrada';
        $('tipSub').textContent = d
          ? (uf === ufInspecionada ? 'Clique novamente para voltar ao Brasil' : `${fmtNum(d.shareProd, 1)}% da produção nacional · Clique para inspecionar`)
          : 'Sem registro na PAM';
        tip.classList.remove('hidden');
        d3.select(this).raise();
      })
      .on('mousemove', ev => { tip.style.left = (ev.clientX + 14) + 'px'; tip.style.top = (ev.clientY + 14) + 'px'; })
      .on('mouseleave', () => {
        tip.classList.add('hidden');
        if (ufInspecionada) {
          svg.selectAll('path').filter(function() { return this.getAttribute('data-uf') === ufInspecionada; }).raise();
        }
      })
      .on('click', function(ev) {
        ev.stopPropagation();
        const uf = this.getAttribute('data-uf');
        alternarSelecaoUf(uf);
      });

    $('mapLoading').classList.add('hidden');
    $('mapaAgro').classList.remove('hidden');
    geoPronto = true;
    if (dadosUf.length) atualizarVisualizacaoAgro();
  }

  function pintarMapaAgro(k, minVal, maxVal) {
    if (!geoPronto || !dadosUf.length) return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const semDado = dark ? '#16191D' : '#E5E7EB';
    const borda = dark ? '#101214' : '#FFFFFF';
    const bordaSel = dark ? '#F5F6F7' : '#17191C';

    const paths = d3.select('#mapaAgro').selectAll('path');
    paths
      .attr('fill', function() {
        const d = dadosUf.find(x => x.sigla === this.getAttribute('data-uf'));
        if (!d || maxVal <= minVal) return d ? '#046C4E' : semDado;
        return BDUF.interpolarVerde((d[k] - minVal) / (maxVal - minVal));
      })
      .attr('fill-opacity', function() {
        const d = dadosUf.find(x => x.sigla === this.getAttribute('data-uf'));
        return d ? 0.94 : 0.45;
      })
      .attr('stroke', function() {
        return this.getAttribute('data-uf') === ufInspecionada ? bordaSel : borda;
      })
      .attr('stroke-width', function() {
        return this.getAttribute('data-uf') === ufInspecionada ? 2.6 : 1.0;
      });

    if (ufInspecionada) {
      paths.filter(function() { return this.getAttribute('data-uf') === ufInspecionada; }).raise();
    }
  }

  function baixarGrafAgroPNG() {
    if (!window.BDChart) return;
    const sel = $('selMetricaAgro');
    const metTxt = sel ? sel.options[sel.selectedIndex].text : 'Produção';
    BDChart.baixarPNG('grafTopAgro', {
      titulo: `Top 8 Estados — ${culturaSel.nome} (${metTxt})`,
      subtitulo: `Ano de referência: ${anoSafra || 'IBGE PAM'}`,
      fonte: 'IBGE — Pesquisa Agrícola Municipal (PAM · Tabela SIDRA 5457)',
      nomeArquivo: `brasilemdados-agro-${culturaSel.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    });
  }

  function exportarCSV() {
    if (!dadosUf.length) return;
    const cab = ['Rank', 'Estado', 'Sigla', 'Ano', 'Cultura', 'Producao_t', 'Part_Producao_%', 'Valor_Producao_R$', 'Area_Colhida_ha', 'Rendimento_kg_ha'];
    const linhas = dadosUf.map((d, i) => [i + 1, d.nome, d.sigla, anoSafra, culturaSel.nome, d.prod, d.shareProd.toFixed(2), Math.round(d.valor), d.area, Math.round(d.rend)].join(';'));
    const blob = new Blob(['\uFEFF' + [cab.join(';'), ...linhas].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `brasilemdados_agro_${culturaSel.id}_${anoSafra || 'pam'}.csv`;
    a.click();
  }

  function citarAgroABNT(btn) {
    if (!window.BDChart) return;
    BDChart.copiarABNT({
      titulo: `Produção Agrícola Estadual — ${culturaSel.nome} (${anoSafra || 'IBGE PAM'})`,
      fonteOficial: 'IBGE',
      serie: 'Pesquisa Agrícola Municipal · SIDRA 5457'
    }, btn);
  }

  Object.assign(window, {
    selecionarCultura,
    atualizarVisualizacaoAgro,
    limparSelecaoAgro,
    carregarDadosCultura,
    baixarGrafAgroPNG,
    exportarCSV,
    citarAgroABNT
  });

  (async () => {
    const estadoUrl = window.BDURL
      ? BDURL.ler({ cultura: CULTURAS[0].id, uf: '', metrica: 'prod' })
      : { cultura: CULTURAS[0].id, uf: '', metrica: 'prod' };

    if (CULTURAS.some(c => c.id === estadoUrl.cultura)) {
      culturaSel = CULTURAS.find(c => c.id === estadoUrl.cultura);
    }
    if (estadoUrl.metrica && ['prod', 'valor', 'area', 'rend'].includes(estadoUrl.metrica) && $('selMetricaAgro')) {
      $('selMetricaAgro').value = estadoUrl.metrica;
    }
    if (estadoUrl.uf) {
      ufInspecionada = estadoUrl.uf.toUpperCase();
    }

    $('titMapaAgro').textContent = `Mapa da Produção — ${culturaSel.nome}`;
    renderBotoesCultura();
    iniciarMapaAgro();
    await carregarDadosCultura();
  })();
})();