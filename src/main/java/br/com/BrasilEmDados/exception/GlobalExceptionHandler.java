package br.com.BrasilEmDados.exception;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.Instant;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(IntegracaoExternaException.class)
    public ResponseEntity<?> handleIntegracaoExterna(IntegracaoExternaException ex) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of(
                "erro", "INTEGRACAO_EXTERNA_INDISPONIVEL",
                "mensagem", ex.getMessage(),
                "timestamp", Instant.now().toString()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> handleBadRequest(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                "erro", "PARAMETRO_INVALIDO",
                "mensagem", ex.getMessage(),
                "timestamp", Instant.now().toString()));
    }
}