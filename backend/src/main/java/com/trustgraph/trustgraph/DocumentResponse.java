package com.trustgraph.trustgraph;

import java.time.LocalDateTime;

public record DocumentResponse(
    Long id,
    String filename,
    String fileType,
    Long fileSize,
    String sha256Hash,
    String status,
    LocalDateTime createdAt,
    String previewUrl,
    String downloadUrl
) {
    public static DocumentResponse from(Document document) {
        Long id = document.getId();
        return new DocumentResponse(
            id, document.getFilename(), document.getFileType(), document.getFileSize(),
            document.getSha256Hash(), document.getStatus(), document.getCreatedAt(),
            "/api/documents/" + id + "/preview",
            "/api/documents/" + id + "/download"
        );
    }
}
