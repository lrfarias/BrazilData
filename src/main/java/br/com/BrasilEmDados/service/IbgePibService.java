package br.com.BrasilEmDados.service;

import br.com.BrasilEmDados.dto.PibEstadualDTO;
import br.com.BrasilEmDados.model.Estado;
import br.com.BrasilEmDados.model.IndicadorEconomico;
import br.com.BrasilEmDados.repository.EstadoRepository;
import br.com.BrasilEmDados.repository.IndicadorEconomicoRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class IbgePibService {

    public static final int ANO_INICIO_PADRAO = 2018;
    public static final int ANO_FIM_PADRAO = 2024;

    private static final String URL_FONTE_PIB = "https://www.ibge.gov.br/estatisticas/economicas/contas-nacionais/9054-contas-regionais-do-brasil.html";
    private static final String URL_FONTE_POP = "https://www.ibge.gov.br/estatisticas/sociais/populacao/9103-estimativas-de-populacao.html";

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final EstadoRepository estadoRepository;
    private final IndicadorEconomicoRepository indicadorRepository;

    private volatile Instant ultimaSincronizacao;
    private volatile String ultimoErro;
    private volatile List<Integer> anosSincronizados = List.of();

    private static final Map<String, String> CODIGO_IBGE_PARA_SIGLA = Map.ofEntries(
            Map.entry("11", "RO"), Map.entry("12", "AC"), Map.entry("13", "AM"),
            Map.entry("14", "RR"), Map.entry("15", "PA"), Map.entry("16", "AP"),
            Map.entry("17", "TO"), Map.entry("21", "MA"), Map.entry("22", "PI"),
            Map.entry("23", "CE"), Map.entry("24", "RN"), Map.entry("25", "PB"),
            Map.entry("26", "PE"), Map.entry("27", "AL"), Map.entry("28", "SE"),
            Map.entry("29", "BA"), Map.entry("31", "MG"), Map.entry("32", "ES"),
            Map.entry("33", "RJ"), Map.entry("35", "SP"), Map.entry("41", "PR"),
            Map.entry("42", "SC"), Map.entry("43", "RS"), Map.entry("50", "MS"),
            Map.entry("51", "MT"), Map.entry("52", "GO"), Map.entry("53", "DF"));

    public IbgePibService(ObjectMapper objectMapper,
            EstadoRepository estadoRepository,
            IndicadorEconomicoRepository indicadorRepository) {
        this.objectMapper = objectMapper;
        this.estadoRepository = estadoRepository;
        this.indicadorRepository = indicadorRepository;
        this.restClient = RestClient.builder().build();
    }

    @Transactional
    public List<PibEstadualDTO> consultarPibEstadual(int ano) {
        try {
            String url = "https://servicodados.ibge.gov.br/api/v3/agregados/5938/periodos/"
                    + ano + "/variaveis/37?localidades=N3%5Ball%5D";

            String respostaJson = restClient.get()
                    .uri(URI.create(url))
                    .retrieve()
                    .body(String.class);

            JsonNode root = objectMapper.readTree(respostaJson);
            List<PibEstadualDTO> listaPib = new ArrayList<>();

            if (root == null || !root.isArray() || root.isEmpty()) {
                return listaPib;
            }

            JsonNode resultados = root.get(0).path("resultados");
            if (!resultados.isArray() || resultados.isEmpty()) {
                return listaPib;
            }

            JsonNode series = resultados.get(0).path("series");

            for (JsonNode item : series) {
                String codigoIbge = item.path("localidade").path("id").asString("");
                String nomeEstado = item.path("localidade").path("nome").asString("");
                String valorStr = item.path("serie").path(String.valueOf(ano)).asString("0");

                BigDecimal valorPib = parseBigDecimal(valorStr);
                listaPib.add(new PibEstadualDTO(codigoIbge, nomeEstado, ano, valorPib));

                String sigla = CODIGO_IBGE_PARA_SIGLA.get(codigoIbge);
                if (sigla != null && valorPib.compareTo(BigDecimal.ZERO) > 0) {
                    Optional<Estado> estadoOpt = estadoRepository.findBySiglaIgnoreCase(sigla);

                    if (estadoOpt.isPresent()) {
                        Estado estado = estadoOpt.get();

                        IndicadorEconomico indicador = indicadorRepository
                                .findByNomeAndAnoReferenciaAndEstado("PIB Estadual", ano, estado)
                                .orElse(new IndicadorEconomico());

                        indicador.setNome("PIB Estadual");
                        indicador.setValor(valorPib);
                        indicador.setAnoReferencia(ano);
                        indicador.setUnidade("Mil Reais");
                        indicador.setFonte("IBGE (SIDRA 5938 · Contas Regionais)");
                        indicador.setEstado(estado);

                        indicadorRepository.save(indicador);
                    }
                }
            }

            return listaPib;

        } catch (Exception e) {
            this.ultimoErro = "PIB " + ano + ": " + e.getMessage();
            throw new RuntimeException("Erro ao consultar e salvar PIB do IBGE (" + ano + "): " + e.getMessage(), e);
        }
    }

    @Transactional
    public List<IndicadorEconomico> sincronizarPopulacaoEPibPerCapita(int ano) {
        try {
            String urlEstimativa = "https://servicodados.ibge.gov.br/api/v3/agregados/6579/periodos/"
                    + ano + "/variaveis/9324?localidades=N3%5Ball%5D";
            String fontePop = "IBGE (SIDRA 6579 · Estimativas)";

            JsonNode series = buscarSeriesIbge(urlEstimativa);

            // Anos de Censo (ex: 2022) não constam na tabela 6579; usa Censo Demográfico
            // (4714 / var 93)
            if (series == null || series.isEmpty()) {
                String urlCenso = "https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/"
                        + ano + "/variaveis/93?localidades=N3%5Ball%5D";
                series = buscarSeriesIbge(urlCenso);
                fontePop = "IBGE (SIDRA 4714 · Censo Demográfico)";
            }

            List<IndicadorEconomico> salvos = new ArrayList<>();
            if (series == null || series.isEmpty()) {
                return salvos;
            }

            for (JsonNode item : series) {
                String codigoIbge = item.path("localidade").path("id").asString("");
                String valorStr = item.path("serie").path(String.valueOf(ano)).asString("0");

                BigDecimal populacao = parseBigDecimal(valorStr);
                String sigla = CODIGO_IBGE_PARA_SIGLA.get(codigoIbge);

                if (sigla != null && populacao.compareTo(BigDecimal.ZERO) > 0) {
                    Optional<Estado> estadoOpt = estadoRepository.findBySiglaIgnoreCase(sigla);

                    if (estadoOpt.isPresent()) {
                        Estado estado = estadoOpt.get();

                        // 1. Salva a População
                        IndicadorEconomico indPop = indicadorRepository
                                .findByNomeAndAnoReferenciaAndEstado("População", ano, estado)
                                .orElse(new IndicadorEconomico());
                        indPop.setNome("População");
                        indPop.setValor(populacao);
                        indPop.setAnoReferencia(ano);
                        indPop.setUnidade("Habitantes");
                        indPop.setFonte(fontePop);
                        indPop.setEstado(estado);
                        salvos.add(indicadorRepository.save(indPop));

                        // 2. Calcula e salva o PIB per capita se houver PIB salvo para este ano
                        Optional<IndicadorEconomico> pibOpt = indicadorRepository
                                .findByNomeAndAnoReferenciaAndEstado("PIB Estadual", ano, estado);

                        if (pibOpt.isPresent()) {
                            BigDecimal pibReais = pibOpt.get().getValor().multiply(new BigDecimal("1000"));
                            BigDecimal pibPerCapita = pibReais.divide(populacao, 2, RoundingMode.HALF_UP);

                            IndicadorEconomico indPerCapita = indicadorRepository
                                    .findByNomeAndAnoReferenciaAndEstado("PIB per capita", ano, estado)
                                    .orElse(new IndicadorEconomico());
                            indPerCapita.setNome("PIB per capita");
                            indPerCapita.setValor(pibPerCapita);
                            indPerCapita.setAnoReferencia(ano);
                            indPerCapita.setUnidade("R$");
                            indPerCapita.setFonte("IBGE (SIDRA 5938/6579 · Derivado)");
                            indPerCapita.setEstado(estado);
                            salvos.add(indicadorRepository.save(indPerCapita));
                        }
                    }
                }
            }
            return salvos;
        } catch (Exception e) {
            this.ultimoErro = "População " + ano + ": " + e.getMessage();
            throw new RuntimeException("Erro ao sincronizar população do IBGE (" + ano + "): " + e.getMessage(), e);
        }
    }

    public Map<String, Object> sincronizarSerieCompleta(int anoInicio, int anoFim) {
        List<Integer> ok = new ArrayList<>();
        Map<Integer, String> falhas = new LinkedHashMap<>();

        for (int ano = anoInicio; ano <= anoFim; ano++) {
            try {
                List<PibEstadualDTO> pibs = consultarPibEstadual(ano);
                List<IndicadorEconomico> pops = sincronizarPopulacaoEPibPerCapita(ano);
                if (!pibs.isEmpty() || !pops.isEmpty()) {
                    ok.add(ano);
                }
            } catch (Exception e) {
                falhas.put(ano, e.getMessage());
            }
        }

        this.ultimaSincronizacao = Instant.now();
        this.anosSincronizados = List.copyOf(ok);
        this.ultimoErro = falhas.isEmpty() ? null : falhas.toString();

        Map<String, Object> resumo = new LinkedHashMap<>();
        resumo.put("anosSincronizados", ok);
        resumo.put("falhas", falhas);
        resumo.put("sincronizadoEm", this.ultimaSincronizacao.toString());
        return resumo;
    }

    // Roda automaticamente toda segunda-feira às 04:00 (horário do servidor)
    @Scheduled(cron = "0 0 4 * * MON")
    public void sincronizarAgendado() {
        sincronizarSerieCompleta(ANO_INICIO_PADRAO, ANO_FIM_PADRAO);
    }

    public Map<String, Object> obterStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("entidade", "IBGE — Instituto Brasileiro de Geografia e Estatística");
        status.put("tabelas",
                List.of("SIDRA 5938 (PIB Estadual)", "SIDRA 6579 (População)", "SIDRA 4714 (Censo 2022)"));
        status.put("periodoAlvo", ANO_INICIO_PADRAO + "-" + ANO_FIM_PADRAO);
        status.put("anosSincronizados", this.anosSincronizados);
        status.put("ultimaColeta", this.ultimaSincronizacao != null ? this.ultimaSincronizacao.toString() : null);
        status.put("urlsOficiais", Map.of("pib", URL_FONTE_PIB, "populacao", URL_FONTE_POP));
        if (this.ultimoErro != null) {
            status.put("ultimoErro", this.ultimoErro);
        }
        return status;
    }

    private JsonNode buscarSeriesIbge(String url) {
        try {
            String respostaJson = restClient.get()
                    .uri(URI.create(url))
                    .retrieve()
                    .body(String.class);

            JsonNode root = objectMapper.readTree(respostaJson);
            if (root == null || !root.isArray() || root.isEmpty()) {
                return null;
            }
            JsonNode resultados = root.get(0).path("resultados");
            if (!resultados.isArray() || resultados.isEmpty()) {
                return null;
            }
            return resultados.get(0).path("series");
        } catch (Exception e) {
            return null;
        }
    }

    private BigDecimal parseBigDecimal(String valorStr) {
        if (valorStr != null && valorStr.matches("\\d+(\\.\\d+)?")) {
            return new BigDecimal(valorStr);
        }
        return BigDecimal.ZERO;
    }
}