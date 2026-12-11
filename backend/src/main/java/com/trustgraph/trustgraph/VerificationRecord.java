package com.trustgraph.trustgraph;

import java.time.LocalDateTime;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

@Entity
@Table(name = "verification_record")
public class VerificationRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "document_id", nullable = false)
    private Document document;

    @Column(length = 64)
    private String originalHash;

    @Column(length = 64)
    private String observedHash;

    @Column(nullable = false, length = 32)
    private String result;

    @Column(length = 500)
    private String details;

    @Column(nullable = false)
    private LocalDateTime checkedAt;

    @PrePersist
    void onCreate() { if (checkedAt == null) checkedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public Document getDocument() { return document; }
    public void setDocument(Document document) { this.document = document; }
    public String getOriginalHash() { return originalHash; }
    public void setOriginalHash(String originalHash) { this.originalHash = originalHash; }
    public String getObservedHash() { return observedHash; }
    public void setObservedHash(String observedHash) { this.observedHash = observedHash; }
    public String getResult() { return result; }
    public void setResult(String result) { this.result = result; }
    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
    public LocalDateTime getCheckedAt() { return checkedAt; }
}
