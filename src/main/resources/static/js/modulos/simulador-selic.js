(() => {
  const $ = i => document.getElementById(i);
  const v = i => parseFloat(String($(i).value).replace(',', '.')) || 0;

  let chartPat = null, chartFluxo = null, chartBC = null;
  let modoCalc = 'simular';
  let modoValor = 'nominal';
  let abaGraf = 'pat';
  let taxasBC = { selic: 10.75, cdi: 10.65, ipca: 4.5 };
  let histBC = null, ultimoEstado = null;

  window.addEventListener('tema', () => {
    calc();
    if (histBC) desenharBC();
  });

  function baixarGraficoAtivo() {
    if (!window.BDChart) return;
    const anos = v('anos');
    if (abaGraf === 'pat') {
      BDChart.baixarPNG('grafPat', {
        titulo: `Projeção de Patrimônio em Renda Fixa (${anos} ${anos === 1 ? 'ano' : 'anos'})`,
        subtitulo: modoValor === 'real' ? 'Valores corrigidos pelo IPCA (poder de compra atual)' : 'Saldo líquido nominal',
        fonte: 'Simulação BrasilEmDados • Parâmetros oficiais BCB (SGS 432, 4389, 13522)',
        nomeArquivo: `brasilemdados-renda-fixa-${anos}a`
      });
    } else if (abaGraf === 'fluxo') {
      BDChart.baixarPNG('grafFluxo', {
        titulo: `Aporte Anual vs. Juros Líquidos (${ultimoEstado?.win?.n || 'Renda Fixa'})`,
        subtitulo: `Horizonte de ${anos} ${anos === 1 ? 'ano' : 'anos'}`,
        fonte: 'Simulação BrasilEmDados • Parâmetros oficiais BCB (SGS 432, 4389, 13522)',
        nomeArquivo: `brasilemdados-fluxo-juros-${anos}a`
      });
    } else {
      BDChart.baixarPNG('grafBC', {
        titulo: 'Ciclo Monetário: Selic vs. IPCA acumulado 12m (Últimos 5 anos)',
        subtitulo: 'Séries mensais oficiais do Banco Central do Brasil',
        fonte: 'Banco Central do Brasil (SGS 4189 e 13522)',
        nomeArquivo: 'brasilemdados-selic-vs-ipca-5a'
      });
    }
  }

  function citarCenarioABNT(btn) {
    if (!window.BDChart) return;
    const ehBC = abaGraf === 'bc';
    BDChart.copiarABNT({
      titulo: ehBC
        ? 'Série Histórica Mensal: Taxa Selic vs. IPCA acumulado em 12 meses (últimos 5 anos)'
        : 'Simulador de Selic, Renda Fixa e Juro Real',
      fonteOficial: 'Banco Central do Brasil',
      serie: ehBC ? 'SGS 4189 e 13522' : 'SGS 432, 4389 e 13522'
    }, btn);
  }

  const IR = d => d <= 180 ? .225 : d <= 360 ? .20 : d <= 720 ? .175 : .15;
  const taxaMes = a => Math.pow(1 + a, 1 / 12) - 1;

  function sim(a, iso, m, c0, ap) {
    const i = taxaMes(a);
    let g = c0 * Math.pow(1 + i, m);
    let ir = iso ? 0 : Math.max(0, g - c0) * IR(m * 30);
    for (let k = 1; k <= m; k++) {
      const age = m - k;
      const f = ap * Math.pow(1 + i, age);
      g += f;
      if (!iso) ir += Math.max(0, f - ap) * IR(age * 30);
    }
    return { bruto: g, ir, liq: g - ir };
  }

  function prods() {
    const selic = v('selic') / 100;
    const cdi = v('cdi') / 100;
    const ipca = v('ipca') / 100;
    const spIpca = v('spreadIpca') / 100;
    const poup = selic > 0.085 ? (Math.pow(1.005, 12) - 1) : (selic * 0.70);

    return [
      { n: 'Tesouro IPCA+', d: `IPCA + ${BD.num(v('spreadIpca'), 1)}% a.a.`, a: (1 + ipca) * (1 + spIpca) - 1, iso: false, cor: '#8B5CF6' },
      { n: 'CDB', d: `${BD.num(v('pctCdb'), 0)}% do CDI`, a: cdi * v('pctCdb') / 100, iso: false, cor: '#2563EB' },
      { n: 'LCI / LCA', d: `${BD.num(v('pctLci'), 0)}% do CDI · isento`, a: cdi * v('pctLci') / 100, iso: true, cor: '#F59E0B' },
      { n: 'Tesouro Selic', d: 'Selic meta', a: selic, iso: false, cor: '#16C784' },
      { n: 'Poupança', d: selic > 0.085 ? '0,5% a.m. · isenta' : '70% Selic · isenta', a: poup, iso: true, cor: '#64748B' }
    ];
  }

  function taxaRealLiqAnual(p, m, ipca) {
    const aliq = p.iso ? 0 : IR(m * 30);
    const nomLiq = p.a * (1 - aliq);
    return (1 + nomLiq) / (1 + ipca) - 1;
  }

  function resolverAporteMeta(p, m, c0, ipca, tipo, alvo) {
    const fi = Math.pow(1 + ipca, m / 12);
    let patrimonioRealAlvo = alvo;

    if (tipo === 'renda') {
      const rRealLiq = taxaRealLiqAnual(p, m, ipca);
      if (rRealLiq <= 0.0005) return null;
      const rMesReal = taxaMes(rRealLiq);
      patrimonioRealAlvo = alvo / rMesReal;
    }

    const baseSemAporte = sim(p.a, p.iso, m, c0, 0).liq / fi;
    if (baseSemAporte >= patrimonioRealAlvo) return 0;

    let lo = 0, hi = Math.max(1000, (patrimonioRealAlvo - baseSemAporte) / Math.max(1, m) * 2);
    while (sim(p.a, p.iso, m, c0, hi).liq / fi < patrimonioRealAlvo && hi < 1e9) hi *= 2;
    for (let it = 0; it < 42; it++) {
      const mid = (lo + hi) / 2;
      if (sim(p.a, p.iso, m, c0, mid).liq / fi >= patrimonioRealAlvo) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  function calcularPontoInflexao(p, m, c0, ap) {
    if (ap <= 0) return null;
    let prevLiq = c0;
    for (let t = 1; t <= m; t++) {
      const curLiq = sim(p.a, p.iso, t, c0, ap).liq;
      const juroMes = curLiq - prevLiq - ap;
      if (juroMes >= ap) return { mes: t, juroMes };
      prevLiq = curLiq;
    }
    return null;
  }

  function setModoCalc(m) {
    modoCalc = m;
    const on = 'py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'py-1.5 rounded-md din-text-muted transition cursor-pointer';
    $('tabSimular').className = m === 'simular' ? on : off;
    $('tabMeta').className = m === 'meta' ? on : off;
    $('viewSimular').classList.toggle('hidden', m !== 'simular');
    $('viewMeta').classList.toggle('hidden', m !== 'meta');
    if (m === 'meta') $('c0Meta').value = $('c0').value;
    calc();
  }

  function preset(c0, ap, anos) {
    $('c0').value = c0;
    $('ap').value = ap;
    $('anos').value = anos;
    calc();
  }

  function cenarioMacro(tipo) {
    const on = 'py-1.5 px-2 rounded-md din-card-bg border din-border din-text-main hover:border-[#16C784] transition cursor-pointer';
    const off = 'py-1.5 px-2 rounded-md din-secondary-bg border din-border din-text-muted hover:din-text-main transition cursor-pointer';
    $('scBC').className = tipo === 'bc' ? on : off;
    $('scCorte').className = tipo === 'corte' ? on : off;
    $('scInfla').className = tipo === 'infla' ? on : off;

    if (tipo === 'bc') {
      $('selic').value = taxasBC.selic;
      $('cdi').value = taxasBC.cdi;
      $('ipca').value = taxasBC.ipca;
    } else if (tipo === 'corte') {
      $('selic').value = 8.0;
      $('cdi').value = 7.9;
      $('ipca').value = 3.5;
    } else if (tipo === 'infla') {
      $('selic').value = 12.0;
      $('cdi').value = 11.9;
      $('ipca').value = 8.5;
    }
    calc();
  }

  function setModoValor(m) {
    modoValor = m;
    const on = 'px-2.5 py-1 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'px-2.5 py-1 rounded-md din-text-muted transition cursor-pointer';
    $('btnNom').className = m === 'nominal' ? on : off;
    $('btnReal').className = m === 'real' ? on : off;
    $('subGrafPat').textContent = m === 'nominal'
      ? 'Evolução do saldo líquido em valores nominais.'
      : 'Evolução corrigida pelo IPCA (em poder de compra de hoje).';
    calc();
  }

  function setAbaGraf(a) {
    abaGraf = a;
    const on = 'px-3 py-1.5 rounded-md din-card-bg din-text-main border din-border transition cursor-pointer';
    const off = 'px-3 py-1.5 rounded-md din-text-muted transition cursor-pointer';
    $('tGrafPat').className = a === 'pat' ? on : off;
    $('tGrafFluxo').className = a === 'fluxo' ? on : off;
    $('tGrafBC').className = a === 'bc' ? on : off;

    $('viewGrafPat').classList.toggle('hidden', a !== 'pat');
    $('viewGrafFluxo').classList.toggle('hidden', a !== 'fluxo');
    $('viewGrafBC').classList.toggle('hidden', a !== 'bc');
    $('ctrlPat').classList.toggle('hidden', a !== 'pat');

    if (a === 'pat' && ultimoEstado) desenharPatrimonio();
    if (a === 'fluxo' && ultimoEstado) desenharFluxo();
    if (a === 'bc') {
      if (histBC) desenharBC();
      else carregarHistoricoBC();
    }
  }

  function montarVoceSabiaSelic(selicPct, ipcaPct, juroRealPct, win, anos, cdbEquiv) {
    if (!window.BDVoceSabia) return;
    const lciPct = v('pctLci');
    const notas = [
      {
        tag: 'LEITURA CRUZADA',
        titulo: 'Juro nominal alto não significa ganho real automático',
        texto: `Com Selic em <strong>${BD.num(selicPct, 2)}% a.a.</strong> e IPCA em <strong>${BD.num(ipcaPct, 2)}% a.a.</strong>, o juro real pela equação de Fisher é de <strong>${juroRealPct >= 0 ? '+' : ''}${BD.num(juroRealPct, 2)}% a.a.</strong> Quando a inflação sobe, parte do rendimento nominal apenas repõe a perda do poder de compra.`,
        ref: 'BCB SGS 432 & 13522',
        linkHref: '/inflacao',
        linkTexto: 'Ver inflação e poder de compra'
      },
      {
        tag: 'TRIBUTAÇÃO',
        titulo: 'Como comparar LCI/LCA isenta com CDB tributado',
        texto: `No horizonte de <strong>${anos} ${anos === 1 ? 'ano' : 'anos'}</strong>, uma LCI/LCA a <strong>${BD.num(lciPct, 0)}% do CDI</strong> (isenta de IR para pessoa física) entrega retorno líquido equivalente a um CDB de <strong class="din-green">${BD.num(cdbEquiv, 1)}% do CDI</strong> — e o líder líquido neste cenário é <strong>${win.n}</strong>.`,
        ref: 'Tabela regressiva de IR • Renda Fixa BR',
        linkHref: '/contas-publicas',
        linkTexto: 'Ver dinâmica fiscal e dívida'
      }
    ];
    BDVoceSabia.render('bdVoceSabiaSelic', notas);
  }

  function calc() {
    const c0 = v('c0');
    const anos = v('anos'), m = anos * 12;
    const ipca = v('ipca') / 100, fi = Math.pow(1 + ipca, anos);
    const P = prods();
    let ap = v('ap');

    $('lblAnos').textContent = anos + (anos === 1 ? ' ano' : ' anos');

    if (modoCalc === 'meta') {
      const tipo = $('metaTipo').value;
      $('lblMetaVal').textContent = tipo === 'renda' ? 'Renda mensal (hoje)' : 'Alvo em reais de hoje';
      const alvo = v('metaValor');
      const prodNome = $('metaProd').value;
      const pBase = P.find(x => x.n === prodNome) || P[0];
      const apCalc = resolverAporteMeta(pBase, m, c0, ipca, tipo, alvo);

      if (apCalc === null) {
        $('metaResAporte').innerHTML = '<span class="din-red">Juro real negativo</span>';
        ap = 0;
      } else {
        ap = Math.round(apCalc);
        $('ap').value = ap;
        $('metaResAporte').textContent = BD.brl(ap, 0) + ' / mês';
      }
    }

    if (window.BDURL) {
      BDURL.escrever({
        c0: c0,
        ap: ap,
        anos: anos,
        selic: v('selic'),
        cdi: v('cdi'),
        ipca: v('ipca'),
        cdb: v('pctCdb'),
        lci: v('pctLci'),
        ipcap: v('spreadIpca')
      });
    }

    const aliqVenc = IR(m * 30);
    const lciPct = v('pctLci');
    const cdbEquiv = lciPct / (1 - aliqVenc);
    $('txtEquiv').innerHTML = `No prazo de <strong>${anos} ${anos === 1 ? 'ano' : 'anos'}</strong> (IR ${BD.num(aliqVenc * 100, 1)}%), uma LCI/LCA a <strong>${BD.num(lciPct, 0)}% do CDI</strong> equivale a um CDB pagando <strong class="din-green">${BD.num(cdbEquiv, 1)}% do CDI</strong>.`;

    const totalInv = c0 + ap * m;
    $('inv').textContent = BD.brl(totalInv, 0);

    const R = P.map(p => ({ ...p, ...sim(p.a, p.iso, m, c0, ap) }));
    const ordenado = [...R].sort((a, b) => b.liq - a.liq);
    const win = ordenado[0], seg = ordenado[1];

    $('tbody').innerHTML = R.map(r => {
      const isWin = r.n === win.n;
      return `<tr class="border-t din-border ${isWin ? 'din-secondary-bg' : ''}">
        <td class="py-2.5 px-2 font-semibold din-text-main whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full inline-block" style="background:${r.cor}"></span>
            ${r.n}${isWin ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-[#16C784]/15 din-green font-bold">Maior líquido</span>' : ''}
          </span>
          <span class="block text-[11px] font-normal din-text-muted pl-3.5">${r.d}</span>
        </td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${BD.num(r.a * 100, 2)}%</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${BD.brl(r.bruto, 0)}</td>
        <td class="py-2.5 px-2 din-red whitespace-nowrap">${r.iso ? 'Isento' : BD.brl(r.ir, 0)}</td>
        <td class="py-2.5 px-2 font-bold din-green whitespace-nowrap">${BD.brl(r.liq, 0)}</td>
        <td class="py-2.5 px-2 din-text-main whitespace-nowrap">${BD.brl(r.liq / fi, 0)}</td>
      </tr>`;
    }).join('');

    $('badgeAliquota').textContent = `IR no vencimento: ${BD.num(aliqVenc * 100, 1)}% (exceto isentos)`;
    const jurosLiq = Math.max(0, win.liq - totalInv);
    const dif = win.liq - seg.liq;
    const pctJuros = win.liq > 0 ? (jurosLiq / win.liq) * 100 : 0;

    $('resumoDidatico').innerHTML = `Em <strong>${anos} ${anos === 1 ? 'ano' : 'anos'}</strong>, o instrumento <strong>${win.n}</strong> projeta o maior saldo líquido (<strong>${BD.brl(win.liq, 0)}</strong>, ou <strong>${BD.brl(win.liq / fi, 0)}</strong> em poder de compra atual), superando ${seg.n} em <strong class="din-green">${BD.brl(dif, 0)}</strong>. Juros líquidos respondem por <strong>${BD.num(pctJuros, 1)}%</strong> do montante final.`;

    const base = win.bruto || 1;
    $('winNome').textContent = win.n;
    $('winTotal').textContent = `Bruto: ${BD.brl(win.bruto, 0)}`;
    $('barInv').style.width = (totalInv / base * 100) + '%';
    $('barJur').style.width = (jurosLiq / base * 100) + '%';
    $('barIr').style.width = (win.ir / base * 100) + '%';
    $('legInv').textContent = BD.brl(totalInv, 0);
    $('legJur').textContent = BD.brl(jurosLiq, 0);
    $('legIr').textContent = win.iso ? 'R$ 0 (Isento)' : BD.brl(win.ir, 0);

    const inflx = calcularPontoInflexao(win, m, c0, ap);
    if (ap <= 0) {
      $('kpiInflexao').textContent = 'Sem aporte recorrente';
      $('kpiInflexaoSub').textContent = 'Defina um aporte mensal para calcular a inflexão.';
    } else if (inflx) {
      const aInf = Math.floor((inflx.mes - 1) / 12), mInf = ((inflx.mes - 1) % 12) + 1;
      $('kpiInflexao').textContent = aInf > 0 ? `Ano ${aInf}, mês ${mInf}` : `Mês ${mInf}`;
      $('kpiInflexaoSub').textContent = `Juros mensais superam o aporte de ${BD.brl(ap, 0)} (${win.n}).`;
    } else {
      $('kpiInflexao').textContent = `Além de ${anos} anos`;
      $('kpiInflexaoSub').textContent = `No horizonte atual, o aporte mensal permanece maior que o juro mensal.`;
    }

    const rRealLiq = taxaRealLiqAnual(win, m, ipca);
    const patReal = win.liq / fi;
    const rendaRealMes = rRealLiq > 0 ? patReal * taxaMes(rRealLiq) : 0;
    const nomLiqAnual = win.a * (1 - (win.iso ? 0 : aliqVenc));
    const rendaNomMes = win.liq * taxaMes(nomLiqAnual);

    $('kpiRendaReal').textContent = rRealLiq > 0 ? `${BD.brl(rendaRealMes, 0)} / mês` : 'R$ 0 (juro real ≤ 0)';
    $('kpiRendaNom').textContent = `Em valores de hoje sem corroer o principal · Nominal: ${BD.brl(rendaNomMes, 0)}/mês`;

    const selicVal = v('selic');
    const ipcaVal = v('ipca');
    const juroRealPct = ((1 + selicVal / 100) / (1 + ipcaVal / 100) - 1) * 100;
    $('kReal').textContent = BD.num(juroRealPct, 2) + '% a.a.';

    montarVoceSabiaSelic(selicVal, ipcaVal, juroRealPct, win, anos, cdbEquiv);

    ultimoEstado = { P, R, win, c0, ap, anos, ipca };
    if (abaGraf === 'pat') desenharPatrimonio();
    if (abaGraf === 'fluxo') desenharFluxo();
  }

  function desenharPatrimonio() {
    const { P, c0, ap, anos, ipca } = ultimoEstado;
    const c = BD.cor(), L = [...Array(anos + 1).keys()];
    const fator = y => modoValor === 'real' ? Math.pow(1 + ipca, y) : 1;

    const datasets = [
      {
        label: 'Capital aportado',
        data: L.map(y => Math.round((c0 + ap * 12 * y) / fator(y))),
        borderColor: '#9299A3',
        borderDash: [5, 4],
        borderWidth: 1.5,
        pointRadius: 0
      },
      ...P.map(p => ({
        label: p.n,
        data: L.map(y => Math.round(sim(p.a, p.iso, y * 12, c0, ap).liq / fator(y))),
        borderColor: p.cor,
        borderWidth: p.n === 'Poupança' ? 1.5 : 2,
        borderDash: p.n === 'Poupança' ? [3, 3] : [],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: .2
      }))
    ];

    if ($('chkParado').checked) {
      datasets.push({
        label: 'Dinheiro parado (corroído pelo IPCA)',
        data: L.map(y => Math.round((c0 + ap * 12 * y) / Math.pow(1 + ipca, y))),
        borderColor: '#EA3943',
        borderDash: [2, 3],
        borderWidth: 1.6,
        pointRadius: 0
      });
    }

    if (chartPat) chartPat.destroy();
    const baseOpts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: x => BD.compact(x) })
      : { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { color: c.mu }, grid: { display: false } }, y: { ticks: { color: c.mu, callback: x => BD.compact(x) }, grid: { color: c.grid } } } };

    baseOpts.plugins.tooltip.callbacks = {
      title: it => `Ano ${it[0].dataIndex}`,
      label: x => ` ${x.dataset.label}: ${BD.brl(x.parsed.y, 0)}`
    };

    chartPat = new Chart($('grafPat'), {
      type: 'line',
      data: { labels: L.map(y => y + 'a'), datasets },
      options: baseOpts
    });
  }

  function desenharFluxo() {
    const { win, c0, ap, anos } = ultimoEstado;
    const c = BD.cor();
    const labels = [], aportesAno = [], jurosAno = [];

    $('subGrafFluxo').textContent = `Aporte realizado no ano vs. juros líquidos gerados no mesmo ano (${win.n}).`;

    let prevLiq = c0;
    for (let y = 1; y <= anos; y++) {
      const curLiq = sim(win.a, win.iso, y * 12, c0, ap).liq;
      const apAno = ap * 12;
      const jur = Math.max(0, curLiq - prevLiq - apAno);
      labels.push(`Ano ${y}`);
      aportesAno.push(Math.round(apAno));
      jurosAno.push(Math.round(jur));
      prevLiq = curLiq;
    }

    if (chartFluxo) chartFluxo.destroy();
    const baseOpts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: x => BD.compact(x) })
      : { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { color: c.mu }, grid: { display: false } }, y: { ticks: { color: c.mu, callback: x => BD.compact(x) }, grid: { color: c.grid } } } };

    baseOpts.plugins.tooltip.callbacks = {
      label: x => ` ${x.dataset.label}: ${BD.brl(x.parsed.y, 0)}`
    };

    chartFluxo = new Chart($('grafFluxo'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Aporte no ano', data: aportesAno, backgroundColor: '#9299A3', borderRadius: 4 },
          { label: `Juros líquidos (${win.n})`, data: jurosAno, backgroundColor: '#16C784', borderRadius: 4 }
        ]
      },
      options: baseOpts
    });
  }

  async function fetchBcbSerie(id, ultimos) {
    const j = await BDAPI.bcb(id, ultimos);
    if (Array.isArray(j) && j.length) return j;
    throw new Error('SGS ' + id);
  }

  async function carregarHistoricoBC() {
    $('subGrafBC').textContent = 'Buscando séries mensais oficiais no Banco Central (últimos 5 anos)...';
    try {
      const [jSel, jIpc] = await Promise.all([
        fetchBcbSerie(4189, 60),
        fetchBcbSerie(13522, 60)
      ]);

      const mapIpc = {};
      jIpc.forEach(x => { mapIpc[x.data.slice(3)] = parseFloat(x.valor); });

      const labels = [], sel = [], ipc = [];
      jSel.forEach(x => {
        const mmAA = x.data.slice(3);
        if (mapIpc[mmAA] !== undefined) {
          labels.push(mmAA);
          sel.push(parseFloat(x.valor));
          ipc.push(mapIpc[mmAA]);
        }
      });
      histBC = { labels, sel, ipc };
      $('subGrafBC').textContent = 'Série histórica oficial (BCB SGS): Selic anualizada (4189) vs. IPCA acumulado em 12 meses (13522).';
      desenharBC();
    } catch {
      $('subGrafBC').innerHTML = 'Não foi possível carregar o histórico de 5 anos do Banco Central no momento. <button type="button" onclick="carregarHistoricoBC()" class="underline din-green font-semibold ml-1 cursor-pointer">Tentar novamente</button>';
    }
  }

  function desenharBC() {
    if (!histBC) return;
    const c = BD.cor();
    if (chartBC) chartBC.destroy();
    const baseOpts = window.BDChart
      ? BDChart.opcoesBase({ fmtY: x => `${BD.num(x, 2)}%` })
      : { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { color: c.mu, maxTicksLimit: 10 }, grid: { display: false } }, y: { ticks: { color: c.mu, callback: x => x + '%' }, grid: { color: c.grid } } } };

    chartBC = new Chart($('grafBC'), {
      type: 'line',
      data: {
        labels: histBC.labels,
        datasets: [
          { label: 'Selic (% a.a.)', data: histBC.sel, borderColor: '#16C784', backgroundColor: 'rgba(22,199,132,0.08)', fill: true, borderWidth: 2, pointRadius: 0, tension: .2 },
          { label: 'IPCA 12m (% a.a.)', data: histBC.ipc, borderColor: '#EA3943', borderWidth: 2, pointRadius: 0, tension: .2 }
        ]
      },
      options: baseOpts
    });
  }

  function exportarCSV() {
    if (!ultimoEstado) return;
    const { P, c0, ap, anos, ipca } = ultimoEstado;
    const cab = ['Ano', 'Capital_Aportado_R$', ...P.map(p => `${p.n.replace(/[^a-zA-Z0-9]/g, '_')}_Liquido_R$`), 'Fator_IPCA'];
    const linhas = [cab.join(';')];

    for (let y = 0; y <= anos; y++) {
      const cap = Math.round(c0 + ap * 12 * y);
      const vals = P.map(p => Math.round(sim(p.a, p.iso, y * 12, c0, ap).liq));
      const fi = Math.pow(1 + ipca, y).toFixed(4);
      linhas.push([y, cap, ...vals, fi].join(';'));
    }
    const blob = new Blob(['\uFEFF' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `brasilemdados_simulador_${anos}a.csv`;
    a.click();
  }

  function copiarLink() {
    const params = {
      c0: v('c0'), ap: v('ap'), anos: v('anos'),
      selic: v('selic'), cdi: v('cdi'), ipca: v('ipca'),
      cdb: v('pctCdb'), lci: v('pctLci'), ipcap: v('spreadIpca')
    };
    const qs = new URLSearchParams(params);
    const url = window.BDURL
      ? BDURL.linkAtual(params)
      : `${location.origin}${location.pathname}?${qs.toString()}`;
    navigator.clipboard?.writeText(url);
    const btn = $('btnLink');
    btn.textContent = 'Link copiado ✓';
    setTimeout(() => btn.textContent = 'Copiar link do cenário', 2000);
  }

  function lerURL() {
    const qs = new URLSearchParams(location.search);
    const mapa = { c0:'c0', ap:'ap', anos:'anos', selic:'selic', cdi:'cdi', ipca:'ipca', cdb:'pctCdb', lci:'pctLci', ipcap:'spreadIpca' };
    let temParam = false;
    Object.entries(mapa).forEach(([k, id]) => {
      if (qs.has(k)) { $(id).value = qs.get(k); temParam = true; }
    });
    return temParam;
  }

  async function sgs(c) {
    const j = await fetchBcbSerie(c, 1);
    return { v: parseFloat(j[0].valor), d: j[0].data };
  }

  Object.assign(window, {
    baixarGraficoAtivo,
    citarCenarioABNT,
    setModoCalc,
    preset,
    cenarioMacro,
    setModoValor,
    setAbaGraf,
    calc,
    carregarHistoricoBC,
    exportarCSV,
    copiarLink
  });

  const usouURL = lerURL();
  calc();

  (async () => {
    const r = await Promise.allSettled([sgs(432), sgs(4389), sgs(13522)]);
    const ok = r.filter(x => x.status === 'fulfilled');
    [['selic', 'kSelic'], ['cdi', 'kCdi'], ['ipca', 'kIpca']].forEach(([id, k], i) => {
      if (r[i].status === 'fulfilled') {
        taxasBC[id] = r[i].value.v;
        $(k).textContent = BD.num(r[i].value.v, 2) + '% a.a.';
        if (!usouURL) $(id).value = r[i].value.v;
      }
    });
    $('fonte').textContent = ok.length === 3
      ? 'Fonte: Banco Central do Brasil (SGS), dados oficiais de ' + ok[0].value.d + '.'
      : 'Não foi possível buscar todas as taxas no Banco Central. Os campos usam valores de referência editáveis.';
    calc();
  })();
})();