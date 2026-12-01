package br.com.BrasilEmDados.service;

import br.com.BrasilEmDados.dto.CotacaoCambioResponse;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class CambioService {

    private static final String URL_CAMBIO_USD = "https://open.er-api.com/v6/latest/USD";
    private static final Duration TTL_CACHE = Duration.ofMinutes(5);

    private final RestClient restClient;
    private final ReentrantLock lock = new ReentrantLock();

    private volatile CotacaoCambioResponse cacheAtual;
    private volatile Instant ultimaTentativaFalha;
    private volatile String ultimoErro;

    public CambioService() {
        this.restClient = RestClient.create();
    }

    public CotacaoCambioResponse obterCotacoesUsd() {
        CotacaoCambioResponse atual = this.cacheAtual;
        Instant agora = Instant.now();

        if (atual != null && Duration.between(atual.atualizadoEm(), agora).compareTo(TTL_CACHE) < 0) {
            return atual;
        }

        lock.lock();
        try {
            atual = this.cacheAtual;
            agora = Instant.now();
            if (atual != null && Duration.between(atual.atualizadoEm(), agora).compareTo(TTL_CACHE) < 0) {
                return atual;
            }

            ExternalRateApiResponse externa = restClient.get()
                    .uri(URL_CAMBIO_USD)
                    .retrieve()
                    .body(ExternalRateApiResponse.class);

            if (externa != null && externa.rates() != null && !externa.rates().isEmpty()) {
                CotacaoCambioResponse nova = new CotacaoCambioResponse(
                        externa.base_code() != null ? externa.base_code() : "USD",
                        agora,
                        "ExchangeRate-API (open.er-api.com · cache 5min)",
                        Collections.unmodifiableMap(externa.rates()));
                this.cacheAtual = nova;
                this.ultimoErro = null;
                return nova;
            }

            if (atual != null) {
                return atual;
            }

            throw new IllegalStateException("Não foi possível obter as cotações de câmbio no momento.");
        } catch (Exception ex) {
            this.ultimaTentativaFalha = Instant.now();
            this.ultimoErro = ex.getMessage();
            if (this.cacheAtual != null) {
                return this.cacheAtual;
            }
            throw ex;
        } finally {
            lock.unlock();
        }
    }

    public void limparCache() {
        lock.lock();
        try {
            this.cacheAtual = null;
        } finally {
            lock.unlock();
        }
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 15_000)
    public void atualizarEmSegundoPlano() {
        try {
            obterCotacoesUsd();
        } catch (Exception ignored) {
        }
    }

    public Map<String, Object> obterStatus() {
        CotacaoCambioResponse atual = this.cacheAtual;
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("entidade", "ExchangeRate-API (Open Access)");
        status.put("urlFonte", URL_CAMBIO_USD);
        status.put("cacheAtivo", atual != null);
        status.put("ultimaColeta", atual != null ? atual.atualizadoEm().toString() : null);
        status.put("qtdMoedas", atual != null && atual.rates() != null ? atual.rates().size() : 0);
        if (this.ultimoErro != null) {
            status.put("ultimoErro", this.ultimoErro);
            status.put("ultimaTentativaFalha",
                    this.ultimaTentativaFalha != null ? this.ultimaTentativaFalha.toString() : null);
        }
        return status;
    }

    private record ExternalRateApiResponse(
            String base_code,
            Map<String, Double> rates) {
    }
}