package com.trustgraph.trustgraph;

import java.time.LocalDateTime;

public record VerificationHistoryResponse(
    Long id, String result, String originalHash, String observedHash, String details, LocalDateTime checkedAt
) {
    public static VerificationHistoryResponse from(VerificationRecord record) {
        return new VerificationHistoryResponse(record.getId(), record.getResult(), record.getOriginalHash(),
            record.getObservedHash(), record.getDetails(), record.getCheckedAt());
    }
}
