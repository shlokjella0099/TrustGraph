package com.trustgraph.trustgraph;

import java.time.LocalDateTime;

import tools.jackson.databind.ObjectMapper;

public record InvestigationResponse(
        Long id,
        String investigationType,
        Long primaryDocumentId,
        String primaryFilename,
        Long secondaryDocumentId,
        String secondaryFilename,
        Integer riskScore,
        String riskLevel,
        LocalDateTime createdAt,
        Object result
        ) {

    public static InvestigationResponse from(
            InvestigationRecord record,
            ObjectMapper mapper) {

        Object result = null;

        try {
            result = mapper.readValue(
                    record.getResultJson(),
                    Object.class);
        } catch (Exception ignored) {
            // Preserve the history entry even if its saved result is unreadable.
        }

        return new InvestigationResponse(
                record.getId(),
                record.getInvestigationType(),
                record.getPrimaryDocument().getId(),
                record.getPrimaryDocument().getFilename(),
                record.getSecondaryDocument() == null
                ? null : record.getSecondaryDocument().getId(),
                record.getSecondaryDocument() == null
                ? null : record.getSecondaryDocument().getFilename(),
                record.getRiskScore(),
                record.getRiskLevel(),
                record.getCreatedAt(),
                result
        );
    }
}
