package br.com.BrasilEmDados.controller;

import br.com.BrasilEmDados.service.CambioService;
import br.com.BrasilEmDados.service.IbgePibService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class StatusAdminController {

    private final IbgePibService ibgePibService;
    private final CambioService cambioService;

    @Value("${brasilemdados.admin.token:}")
    private String adminToken;

    public StatusAdminController(IbgePibService ibgePibService, CambioService cambioService) {
        this.ibgePibService = ibgePibService;
        this.cambioService = cambioService;
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        Map<String, Object> resposta = new LinkedHashMap<>();
        resposta.put("plataforma", "BrasilEmDados");
        resposta.put("status", "UP");
        resposta.put("timestamp", Instant.now().toString());
        resposta.put("fontes", Map.of(
                "ibge", ibgePibService.obterStatus(),
                "cambio", cambioService.obterStatus()));
        return resposta;
    }

    @PostMapping("/admin/sincronizar-ibge")
    public ResponseEntity<?> sincronizarIbge(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestParam(defaultValue = "2018") int inicio,
            @RequestParam(defaultValue = "2024") int fim) {

        if (!autorizado(token)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("erro", "Token administrativo inválido ou ausente."));
        }

        Map<String, Object> resultado = ibgePibService.sincronizarSerieCompleta(inicio, fim);
        return ResponseEntity.ok(resultado);
    }

    @PostMapping("/admin/cache/limpar")
    public ResponseEntity<?> limparCache(
            @RequestHeader(value = "X-Admin-Token", required = false) String token) {

        if (!autorizado(token)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("erro", "Token administrativo inválido ou ausente."));
        }

        cambioService.limparCache();
        return ResponseEntity.ok(Map.of(
                "mensagem", "Cache em memória limpo com sucesso.",
                "timestamp", Instant.now().toString()));
    }

    private boolean autorizado(String token) {
        // Em ambiente local sem token configurado, libera para testes; em produção,
        // defina a propriedade.
        if (adminToken == null || adminToken.isBlank()) {
            return true;
        }
        return adminToken.equals(token);
    }
}