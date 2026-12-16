package com.trustgraph.trustgraph;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDateTime;
import java.util.List;
import java.util.ArrayList;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DocumentService {

    private final DocumentRepository documents;
    private final AppUserRepository users;
    private final VerificationRecordRepository history;
    private final DocumentVersionRepository versions;
    private final FileStorageService storage;
    private final AuditEventRepository auditEvents;

    public DocumentService(
            DocumentRepository documents,
            AppUserRepository users,
            VerificationRecordRepository history,
            DocumentVersionRepository versions,
            FileStorageService storage,
            AuditEventRepository auditEvents) {
        this.documents = documents;
        this.users = users;
        this.history = history;
        this.versions = versions;
        this.storage = storage;
        this.auditEvents = auditEvents;
    }

    private void recordAudit(
            Document document,
            String eventType,
            String description,
            Long actorUserId) {

        AuditEvent event = new AuditEvent();
        event.setDocument(document);
        event.setEventType(eventType);
        event.setDescription(description);
        event.setActorUserId(actorUserId);
        auditEvents.save(event);
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> list(Long ownerId) {
        return documents.findAllByOwner_IdAndDeletedFalseOrderByCreatedAtDesc(ownerId)
                .stream()
                .map(DocumentResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ProvenanceEventResponse> provenance(Long id, Long ownerId) {
        Document document = documents.findByIdAndOwner_Id(id, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Document not found."));

        List<ProvenanceEventResponse> events = new ArrayList<>();

        versions.findByDocumentIdOrderByVersionNumberDesc(id)
                .forEach(version -> events.add(new ProvenanceEventResponse(
                        "VERSION_UPLOADED",
                        "Version " + version.getVersionNumber() + " uploaded.",
                        version.getUploadedAt(),
                        version.getUploadedByUserId(),
                        version.getVersionNumber(),
                        version.getFilename(),
                        version.getSha256Hash(),
                        null,
                        version.isFileAvailable()
                )));

        history.findByDocumentIdOrderByCheckedAtDesc(id)
                .forEach(record -> events.add(new ProvenanceEventResponse(
                        "DOCUMENT_" + record.getResult(),
                        record.getDetails(),
                        record.getCheckedAt(),
                        null,
                        null,
                        null,
                        record.getObservedHash(),
                        record.getResult(),
                        null
                )));

        auditEvents.findByDocumentIdOrderByEventAtDesc(id)
                .forEach(event -> events.add(new ProvenanceEventResponse(
                        event.getEventType(),
                        event.getDescription(),
                        event.getEventAt(),
                        event.getActorUserId(),
                        null,
                        null,
                        null,
                        null,
                        null
                )));

        events.sort((first, second)
                -> second.eventAt().compareTo(first.eventAt()));

        return events;
    }

    @Transactional(readOnly = true)
    public DocumentVersion getVerifiedVersion(
            Long id, Integer versionNumber, Long ownerId) throws IOException {

        get(id, ownerId);

        DocumentVersion version = versions
                .findByDocumentIdAndVersionNumber(id, versionNumber)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Document version not found."));

        String snapshotPath = version.getSnapshotPath();

        if (!version.isFileAvailable()
                || snapshotPath == null
                || snapshotPath.isBlank()
                || !storage.exists(snapshotPath)) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "Historical version snapshot is unavailable.");
        }

        String expectedHash = version.getSha256Hash();

        if (expectedHash == null || expectedHash.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Historical version has no recorded SHA-256 fingerprint.");
        }

        String actualHash = storage.hash(snapshotPath);

        if (!expectedHash.equalsIgnoreCase(actualHash)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Historical version integrity check failed. Download blocked.");
        }

        return version;
    }

    @Transactional(readOnly = true)
    public Document get(Long id, Long ownerId) {
        return documents.findByIdAndOwner_IdAndDeletedFalse(id, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Document not found."));
    }

    @Transactional(rollbackFor = Exception.class)
    public DocumentResponse upload(MultipartFile file, Long ownerId) throws IOException {
        AppUser owner = users.findById(ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Authenticated user not found."));

        FileStorageService.StoredFile stored = storage.store(file);
        String snapshotPath = null;

        try {
            Document document = new Document();
            document.setFilename(stored.originalName());
            document.setFileType(stored.contentType());
            document.setFileSize(stored.size());
            document.setFilePath(stored.storedPath());
            document.setSha256Hash(stored.sha256());
            document.setStatus("UPLOADED");
            document.setOwner(owner);

            Document savedDocument = documents.save(document);

            snapshotPath = storage.createSnapshot(
                    stored.storedPath(),
                    savedDocument.getId(),
                    1,
                    stored.sha256());

            DocumentVersion version = new DocumentVersion();
            version.setDocument(savedDocument);
            version.setVersionNumber(1);
            version.setFilename(stored.originalName());
            version.setFileType(stored.contentType());
            version.setFileSize(stored.size());
            version.setSha256Hash(stored.sha256());
            version.setSourceFilePath(stored.storedPath());
            version.setSnapshotPath(snapshotPath);
            version.setFileAvailable(true);
            version.setUploadedByUserId(ownerId);
            versions.save(version);

            savedDocument.setCurrentVersionNumber(1);
            documents.save(savedDocument);

            recordAudit(
                    savedDocument,
                    "DOCUMENT_UPLOADED",
                    "Document uploaded as Version 1. SHA-256: " + stored.sha256(),
                    ownerId);

            return DocumentResponse.from(savedDocument);

        } catch (IOException | RuntimeException ex) {
            if (snapshotPath != null) {
                try {
                    storage.delete(snapshotPath);
                } catch (IOException cleanupException) {
                    ex.addSuppressed(cleanupException);
                }
            }

            try {
                storage.delete(stored.storedPath());
            } catch (IOException cleanupException) {
                ex.addSuppressed(cleanupException);
            }

            throw ex;
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public DocumentResponse uploadNewVersion(
            Long id, MultipartFile file, Long ownerId) throws IOException {

        Document document = get(id, ownerId);
        FileStorageService.StoredFile stored = storage.store(file);
        String snapshotPath = null;

        try {
            Integer currentVersion = document.getCurrentVersionNumber();

            if (currentVersion == null) {
                currentVersion = versions.findTopByDocumentIdOrderByVersionNumberDesc(id)
                        .map(DocumentVersion::getVersionNumber)
                        .orElse(0);
            }

            int nextVersion = currentVersion + 1;

            snapshotPath = storage.createSnapshot(
                    stored.storedPath(),
                    id,
                    nextVersion,
                    stored.sha256());

            DocumentVersion version = new DocumentVersion();
            version.setDocument(document);
            version.setVersionNumber(nextVersion);
            version.setFilename(stored.originalName());
            version.setFileType(stored.contentType());
            version.setFileSize(stored.size());
            version.setSha256Hash(stored.sha256());
            version.setSourceFilePath(stored.storedPath());
            version.setSnapshotPath(snapshotPath);
            version.setFileAvailable(true);
            version.setUploadedByUserId(ownerId);
            versions.save(version);

            document.setFilename(stored.originalName());
            document.setFileType(stored.contentType());
            document.setFileSize(stored.size());
            document.setFilePath(stored.storedPath());
            document.setSha256Hash(stored.sha256());
            document.setStatus("UPLOADED");
            document.setCurrentVersionNumber(nextVersion);

            Document savedDocument = documents.save(document);

            recordAudit(
                    savedDocument,
                    "NEW_VERSION_UPLOADED",
                    "Version " + nextVersion + " uploaded. SHA-256: " + stored.sha256(),
                    ownerId);

            return DocumentResponse.from(savedDocument);

        } catch (IOException | RuntimeException ex) {
            if (snapshotPath != null) {
                try {
                    storage.delete(snapshotPath);
                } catch (IOException cleanupException) {
                    ex.addSuppressed(cleanupException);
                }
            }

            try {
                storage.delete(stored.storedPath());
            } catch (IOException cleanupException) {
                ex.addSuppressed(cleanupException);
            }

            throw ex;
        }
    }

    @Transactional
    public VerificationResponse verify(Long id, Long ownerId) throws IOException {
        Document document = get(id, ownerId);
        String observedHash = null;
        String result;
        String explanation;
        try {
            if (!storage.exists(document.getFilePath())) {
                result = "MISSING";
                explanation = "The stored file could not be found. No integrity conclusion can be made.";
            } else {
                observedHash = storage.hash(document.getFilePath());
                boolean same = observedHash.equalsIgnoreCase(document.getSha256Hash());
                result = same ? "VERIFIED" : "MODIFIED";
                explanation = same
                        ? "The current file bytes match the SHA-256 fingerprint recorded at upload time."
                        : "The current file bytes differ from the SHA-256 fingerprint recorded at upload time.";
            }

        } catch (IOException ex) {
            result = "MISSING";
            explanation = "The stored file could not be read. No integrity conclusion can be made.";
        }

        document.setStatus(result);
        documents.save(document);

        VerificationRecord record = new VerificationRecord();
        record.setDocument(document);
        record.setOriginalHash(document.getSha256Hash());
        record.setObservedHash(observedHash);
        record.setResult(result);
        record.setDetails(explanation);
        history.save(record);

        String eventType = switch (result) {
            case "VERIFIED" ->
                "DOCUMENT_VERIFIED";
            case "MODIFIED" ->
                "DOCUMENT_MODIFIED";
            default ->
                "DOCUMENT_MISSING";
        };

        recordAudit(
                document,
                eventType,
                explanation,
                ownerId);

        return new VerificationResponse(
                id,
                result,
                document.getSha256Hash(),
                observedHash,
                "VERIFIED".equals(result),
                explanation,
                LocalDateTime.now());
    }

    @Transactional(readOnly = true)
    public List<VerificationHistoryResponse> history(Long id, Long ownerId) {
        get(id, ownerId);

        return history.findByDocumentIdOrderByCheckedAtDesc(id)
                .stream()
                .map(VerificationHistoryResponse::from)
                .toList();
    }

    @Transactional
    public void delete(Long id, Long ownerId) {
        Document document = get(id, ownerId);

        document.setDeleted(true);
        document.setDeletedAt(LocalDateTime.now());

        documents.save(document);

        recordAudit(
                document,
                "DOCUMENT_DELETED",
                "Document soft-deleted. Original file and version history retained.",
                ownerId);
    }

    @Transactional(rollbackFor = Exception.class)
    public int backfillExistingVersions() throws IOException {
        List<String> createdSnapshots = new ArrayList<>();
        int createdCount = 0;

        try {
            for (Document document : documents.findAll()) {
                Long documentId = document.getId();

                if (versions.existsByDocumentIdAndVersionNumber(documentId, 1)) {
                    if (document.getCurrentVersionNumber() == null) {
                        document.setCurrentVersionNumber(1);
                        documents.save(document);
                    }
                    continue;
                }

                String snapshotPath = null;
                boolean fileAvailable = false;
                if (storage.exists(document.getFilePath())) {
                    snapshotPath = storage.createSnapshot(
                            document.getFilePath(),
                            documentId,
                            1,
                            document.getSha256Hash());

                    createdSnapshots.add(snapshotPath);
                    fileAvailable = true;
                }

                DocumentVersion version = new DocumentVersion();
                version.setDocument(document);
                version.setVersionNumber(1);
                version.setFilename(document.getFilename());
                version.setFileType(document.getFileType());
                version.setFileSize(document.getFileSize());
                version.setSha256Hash(document.getSha256Hash());
                version.setSourceFilePath(document.getFilePath());
                version.setSnapshotPath(snapshotPath);
                version.setFileAvailable(fileAvailable);

                if (document.getCreatedAt() != null) {
                    version.setUploadedAt(document.getCreatedAt());
                }

                version.setUploadedByUserId(
                        document.getOwner() == null
                        ? null
                        : document.getOwner().getId());

                versions.save(version);
                document.setCurrentVersionNumber(1);
                documents.save(document);
                createdCount++;
            }

            return createdCount;

        } catch (IOException | RuntimeException ex) {
            for (String snapshot : createdSnapshots) {
                try {
                    storage.delete(snapshot);
                } catch (IOException cleanupException) {
                    ex.addSuppressed(cleanupException);
                }
            }

            throw ex;
        }
    }
}
