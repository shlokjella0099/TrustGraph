package com.trustgraph.trustgraph;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/documents")
@CrossOrigin(origins = {"http://localhost:5173", "http://localhost:5174"})
public class DocumentController {

    private final DocumentService service;
    private final FileStorageService storage;
    private final AuditReportService auditReportService;

    public DocumentController(
            DocumentService service,
            FileStorageService storage,
            AuditReportService auditReportService) {

        this.service = service;
        this.storage = storage;
        this.auditReportService = auditReportService;
    }

    @GetMapping
    public List<DocumentResponse> list(@AuthenticationPrincipal Jwt jwt) {
        return service.list(currentUserId(jwt));
    }

    @GetMapping("/{id}")
    public DocumentResponse get(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) {

        return DocumentResponse.from(service.get(id, currentUserId(jwt)));
    }

    @PostMapping("/upload")
    public ResponseEntity<DocumentResponse> upload(
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.upload(file, currentUserId(jwt)));
    }

    @PostMapping("/{id}/versions")
    public ResponseEntity<DocumentResponse> uploadNewVersion(
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.uploadNewVersion(id, file, currentUserId(jwt)));
    }

    @GetMapping("/{id}/versions/{versionNumber}/download")
    public ResponseEntity<Resource> downloadVersion(
            @PathVariable Long id,
            @PathVariable Integer versionNumber,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        DocumentVersion version = service.getVerifiedVersion(
                id, versionNumber, currentUserId(jwt));

        MediaType mediaType;
        try {
            mediaType = MediaType.parseMediaType(version.getFileType());
        } catch (Exception ignored) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }

        String snapshotPath = version.getSnapshotPath();

        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(storage.size(snapshotPath))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(version.getFilename())
                                .build()
                                .toString())
                .header("X-TrustGraph-SHA256", version.getSha256Hash())
                .body(new InputStreamResource(storage.openStream(snapshotPath)));
    }

    @PostMapping("/{id}/verify")
    public VerificationResponse verify(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        return service.verify(id, currentUserId(jwt));
    }

    @GetMapping("/{id}/history")
    public List<VerificationHistoryResponse> history(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) {

        return service.history(id, currentUserId(jwt));
    }

    @GetMapping("/{id}/provenance")
    public List<ProvenanceEventResponse> provenance(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) {
        return service.provenance(id, currentUserId(jwt));
    }

    @GetMapping("/{id}/audit-report")
    public ResponseEntity<byte[]> downloadAuditReport(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        byte[] report = auditReportService.generateReport(
                id,
                currentUserId(jwt));

        HttpHeaders headers = new HttpHeaders();

        headers.setContentType(MediaType.APPLICATION_PDF);

        headers.setContentDisposition(
                ContentDisposition.attachment()
                        .filename("trustgraph-audit-" + id + ".pdf")
                        .build());

        return ResponseEntity.ok()
                .headers(headers)
                .body(report);
    }

    @GetMapping("/{id}/preview")
    public ResponseEntity<Resource> preview(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        return fileResponse(id, false, currentUserId(jwt));
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> download(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        return fileResponse(id, true, currentUserId(jwt));
    }

    private ResponseEntity<Resource> fileResponse(
            Long id, boolean attachment, Long ownerId) throws IOException {

        Document document = service.get(id, ownerId);
        String storageKey = document.getFilePath();

        if (!storage.exists(storageKey)) {
            return ResponseEntity.notFound().build();
        }

        MediaType mediaType;

        try {
            mediaType = MediaType.parseMediaType(document.getFileType());
        } catch (Exception ignored) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }

        String disposition = attachment ? "attachment" : "inline";

        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(storage.size(storageKey))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.builder(disposition)
                                .filename(document.getFilename())
                                .build()
                                .toString())
                .body(new InputStreamResource(storage.openStream(storageKey)));
    }

    private Long currentUserId(Jwt jwt) {

        if (jwt == null) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Authentication required.");
        }

        Object userId = jwt.getClaims().get("userId");

        if (userId instanceof Number number) {
            return number.longValue();
        }

        throw new ResponseStatusException(
                HttpStatus.UNAUTHORIZED, "Invalid authentication token.");
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        service.delete(id, currentUserId(jwt));
        return ResponseEntity.noContent().build();
    }
}
