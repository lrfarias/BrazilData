package br.com.BrasilEmDados.service;

import br.com.BrasilEmDados.exception.IntegracaoExternaException;
import br.com.BrasilEmDados.model.SnapshotIndicador;
import br.com.BrasilEmDados.repository.SnapshotIndicadorRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class MercadoCacheService {

    private static final Logger log = LoggerFactory.getLogger(MercadoCacheService.class);

    private final RestTemplate restTemplate;
    private final SnapshotIndicadorRepository snapshotRepository;
    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<>();

    public MercadoCacheService(SnapshotIndicadorRepository snapshotRepository) {
        this.snapshotRepository = snapshotRepository;

        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5_000);
        factory.setReadTimeout(8_000);
        this.restTemplate = new RestTemplate(factory);
    }

    private record CacheEntry(String payload, Instant expiresAt) {
        boolean isExpired() {
            return Instant.now().isAfter(expiresAt);
        }
    }

    public String getOrFetch(String key, String url, long ttlSeconds) {
        CacheEntry entry = cache.get(key);
        if (entry != null && !entry.isExpired()) {
            return entry.payload();
        }

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("User-Agent", "Mozilla/5.0 (compatible; BrasilEmDados/1.4; +https://brasilemdadosp.com)");
            headers.set("Accept", "application/json");

            ResponseEntity<String> resp = restTemplate.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), String.class);
            String body = resp.getBody();

            if (body != null && !body.isBlank()) {
                Instant agora = Instant.now();
                cache.put(key, new CacheEntry(body, agora.plusSeconds(ttlSeconds)));
                salvarSnapshot(key, body, agora);
                return body;
            }
        } catch (Exception e) {
            log.warn("Falha ao consultar API externa [chave={}, url={}]: {}", key, url, e.getMessage());

            if (entry != null) {
                log.info("Servindo cache em memória expirado para chave={}", key);
                return entry.payload();
            }

            Optional<SnapshotIndicador> snapshot = buscarSnapshot(key);
            if (snapshot.isPresent()) {
                String payload = snapshot.get().getPayloadJson();
                log.info("Servindo snapshot do PostgreSQL para chave={} (salvo em {})", key,
                        snapshot.get().getAtualizadoEm());
                cache.put(key, new CacheEntry(payload, Instant.now().plusSeconds(60)));
                return payload;
            }

            throw new IntegracaoExternaException("Serviço externo temporariamente indisponível para: " + key, e);
        }

        if (entry != null) {
            return entry.payload();
        }

        return buscarSnapshot(key)
                .map(SnapshotIndicador::getPayloadJson)
                .orElse("{}");
    }

    private void salvarSnapshot(String key, String payload, Instant agora) {
        try {
            snapshotRepository.save(new SnapshotIndicador(key, payload, agora));
        } catch (Exception e) {
            log.warn("Não foi possível persistir snapshot no PostgreSQL [chave={}]: {}", key, e.getMessage());
        }
    }

    private Optional<SnapshotIndicador> buscarSnapshot(String key) {
        try {
            return snapshotRepository.findById(key);
        } catch (Exception e) {
            log.warn("Erro ao ler snapshot do PostgreSQL [chave={}]: {}", key, e.getMessage());
            return Optional.empty();
        }
    }
}