
package com.trustgraph.trustgraph;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;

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
    private final FileStorageService storage;

    public DocumentService(
            DocumentRepository documents,
            AppUserRepository users,
            VerificationRecordRepository history,
            FileStorageService storage) {

        this.documents = documents;
        this.users = users;
        this.history = history;
        this.storage = storage;
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> list(Long ownerId) {
        return documents.findAllByOwner_IdOrderByCreatedAtDesc(ownerId)
                .stream()
                .map(DocumentResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public Document get(Long id, Long ownerId) {
        return documents.findByIdAndOwner_Id(id, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Document not found."));
    }

    @Transactional
    public DocumentResponse upload(MultipartFile file, Long ownerId) throws IOException {

        AppUser owner = users.findById(ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Authenticated user not found."));

        FileStorageService.StoredFile stored = storage.store(file);

        try {
            Document document = new Document();
            document.setFilename(stored.originalName());
            document.setFileType(stored.contentType());
            document.setFileSize(stored.size());
            document.setFilePath(stored.storedPath());
            document.setSha256Hash(stored.sha256());
            document.setStatus("UPLOADED");
            document.setOwner(owner);

            return DocumentResponse.from(documents.save(document));

        } catch (RuntimeException ex) {
            storage.delete(stored.storedPath());
            throw ex;
        }
    }

    @Transactional
    public VerificationResponse verify(Long id, Long ownerId) throws IOException {

        Document document = get(id, ownerId);

        String observedHash = null;
        String result;
        String explanation;
        Path path;

        try {
            path = storage.resolveStoredPath(document.getFilePath());

            if (!Files.isRegularFile(path)) {
                result = "MISSING";
                explanation = "The stored file could not be found. No integrity conclusion can be made.";
            } else {
                observedHash = storage.hash(path);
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
    public void delete(Long id, Long ownerId) throws IOException {

        Document document = get(id, ownerId);

        storage.delete(document.getFilePath());
        documents.delete(document);
    }
}
