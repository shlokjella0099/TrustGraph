package com.trustgraph.trustgraph;

import java.time.LocalDateTime;

public record VerificationResponse(
    Long documentId,
    String status,
    String originalHash,
    String currentHash,
    boolean unchanged,
    String explanation,
    LocalDateTime checkedAt
) {}
