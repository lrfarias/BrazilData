package br.com.BrasilEmDados.exception;

public class IntegracaoExternaException extends RuntimeException {
    public IntegracaoExternaException(String message, Throwable cause) {
        super(message, cause);
    }

    public IntegracaoExternaException(String message) {
        super(message);
    }
}