package br.com.BrasilEmDados.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "snapshot_indicador")
public class SnapshotIndicador {

    @Id
    @Column(length = 180)
    private String chave;

    @Column(name = "payload_json", columnDefinition = "TEXT", nullable = false)
    private String payloadJson;

    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    public SnapshotIndicador() {
    }

    public SnapshotIndicador(String chave, String payloadJson, Instant atualizadoEm) {
        this.chave = chave;
        this.payloadJson = payloadJson;
        this.atualizadoEm = atualizadoEm;
    }

    public String getChave() {
        return chave;
    }

    public String getPayloadJson() {
        return payloadJson;
    }

    public Instant getAtualizadoEm() {
        return atualizadoEm;
    }
}