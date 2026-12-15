package com.trustgraph.trustgraph;

import java.time.LocalDateTime;

public record ProvenanceEventResponse(
        String eventType,
        String description,
        LocalDateTime eventAt,
        Long actorUserId,
        Integer versionNumber,
        String filename,
        String sha256Hash,
        String result,
        Boolean fileAvailable
) {
}
