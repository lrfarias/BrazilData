(() => {
  document.querySelectorAll('.card-modulo').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const destino = card.getAttribute('data-href');
      if (destino && window.BD && typeof BD.rota === 'function') {
        window.location.href = BD.rota(destino);
      } else if (destino) {
        window.location.href = destino;
      }
    });
  });

  if (window.BDVoceSabia) {
    BDVoceSabia.render('bdVoceSabiaHub', [
      {
        tag: 'ROTEIRO DE LEITURA',
        titulo: 'Juro nominal, inflação e dívida pública conversam entre si',
        texto: 'Para entender o cenário macro completo, vale cruzar <strong>Inflação & Poder de Compra</strong> (IPCA × IGP-M e Salário Mínimo), <strong>Simulador Selic</strong> (juro real pela equação de Fisher e IR regressivo) e <strong>Contas Públicas</strong> (DBGG/PIB, DLSP/PIB e resultado primário).',
        ref: 'Hub BrasilEmDados • BCB SGS & IBGE SIDRA',
        linkHref: '/inflacao',
        linkTexto: 'Começar por Inflação'
      },
      {
        tag: 'RECORTES REGIONAIS',
        titulo: 'Vocação produtiva e desenvolvimento regional',
        texto: 'Compare a distribuição física e o rendimento por hectare em <strong>Agronegócio & Safras</strong> (PAM 5457) com a estrutura econômica e o desenvolvimento em <strong>Contas Regionais (PIB)</strong> e <strong>Carga Tributária & IDH</strong>.',
        ref: 'Hub BrasilEmDados • IBGE & PNUD/Ipea',
        linkHref: '/agro',
        linkTexto: 'Explorar Agronegócio'
      }
    ]);
  }
})();