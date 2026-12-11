package com.trustgraph.trustgraph;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/documents")
@CrossOrigin(origins = {"http://localhost:5173", "http://localhost:5174"})
public class DocumentController {
    private final DocumentService service;
    private final FileStorageService storage;

    public DocumentController(DocumentService service, FileStorageService storage) {
        this.service = service;
        this.storage = storage;
    }

    @GetMapping
    public List<DocumentResponse> list() { return service.list(); }

    @GetMapping("/{id}")
    public DocumentResponse get(@PathVariable Long id) { return DocumentResponse.from(service.get(id)); }

    @PostMapping("/upload")
    public ResponseEntity<DocumentResponse> upload(@RequestParam("file") MultipartFile file) throws IOException {
        return ResponseEntity.status(201).body(service.upload(file));
    }

    @PostMapping("/{id}/verify")
    public VerificationResponse verify(@PathVariable Long id) throws IOException { return service.verify(id); }

    @GetMapping("/{id}/history")
    public List<VerificationHistoryResponse> history(@PathVariable Long id) { return service.history(id); }

    @GetMapping("/{id}/preview")
    public ResponseEntity<Resource> preview(@PathVariable Long id) throws IOException { return fileResponse(id, false); }

    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> download(@PathVariable Long id) throws IOException { return fileResponse(id, true); }

    private ResponseEntity<Resource> fileResponse(Long id, boolean attachment) throws IOException {
        Document document = service.get(id);
        Path path = storage.resolveStoredPath(document.getFilePath());
        if (!Files.isRegularFile(path)) return ResponseEntity.notFound().build();
        MediaType mediaType;
        try { mediaType = MediaType.parseMediaType(document.getFileType()); }
        catch (Exception ignored) { mediaType = MediaType.APPLICATION_OCTET_STREAM; }
        String disposition = attachment ? "attachment" : "inline";
        return ResponseEntity.ok()
            .contentType(mediaType)
            .contentLength(Files.size(path))
            .header(HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.builder(disposition).filename(document.getFilename()).build().toString())
            .body(new FileSystemResource(path));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) throws IOException {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
