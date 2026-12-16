package com.trustgraph.trustgraph;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.io.InputStream;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;

import tools.jackson.databind.ObjectMapper;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/intelligence")
@CrossOrigin(origins = {"http://localhost:5173", "http://localhost:5174"})
public class DocumentIntelligenceController {

    private final DocumentService documents;
    private final FileStorageService storage;
    private final ObjectMapper mapper;
    private final InvestigationService investigations;

    private final HttpClient client = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    private final String serviceUrl;
    private final String serviceSecret;

    public DocumentIntelligenceController(
            DocumentService documents,
            FileStorageService storage,
            ObjectMapper mapper,
            @Value("${trustgraph.ai-service.url:http://localhost:8001}") String serviceUrl,
            @Value("${trustgraph.ai-service.secret}") String serviceSecret,
            InvestigationService investigations) {

        this.documents = documents;
        this.storage = storage;
        this.mapper = mapper;
        this.serviceUrl = serviceUrl;
        this.serviceSecret = serviceSecret;
        this.investigations = investigations;
    }

    @PostMapping("/documents/{id}/analyze")
    public Map<String, Object> analyze(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        Long ownerId = currentUserId(jwt);
        Document document = documents.get(id, ownerId);

        if (!storage.exists(document.getFilePath())) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "Stored document file is missing.");
        }
        Map<String, Object> result = callAi("/analyze", Map.of(
                "filename", document.getFilename(),
                "content_type", document.getFileType(),
                "content_base64", Base64.getEncoder()
                        .encodeToString(readStoredFile(document.getFilePath())),
                "verification_status", document.getStatus()));

        investigations.save(ownerId, "ANALYSIS", id, null, result);

        return result;
    }

    @PostMapping("/compare")
    public Map<String, Object> compare(
            @RequestParam Long firstDocumentId,
            @RequestParam Long secondDocumentId,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        if (firstDocumentId.equals(secondDocumentId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Choose two different documents to compare.");
        }

        Long ownerId = currentUserId(jwt);

        Document first = documents.get(firstDocumentId, ownerId);
        Document second = documents.get(secondDocumentId, ownerId);

        Map<String, Object> result = callAi("/compare", Map.of(
                "first", payload(first),
                "second", payload(second)));

        investigations.save(
                ownerId,
                "COMPARISON",
                firstDocumentId,
                secondDocumentId,
                result);

        return result;
    }

    private Map<String, Object> payload(Document document) throws IOException {

        if (!storage.exists(document.getFilePath())) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "A selected document file is missing.");
        }

        return Map.of(
                "filename", document.getFilename(),
                "content_type", document.getFileType(),
                "content_base64", Base64.getEncoder()
                        .encodeToString(readStoredFile(document.getFilePath())));
    }

    private byte[] readStoredFile(String key) throws IOException {
        try (InputStream input = storage.openStream(key)) {
            return input.readAllBytes();
        }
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

    @SuppressWarnings("unchecked")
    private Map<String, Object> callAi(
            String endpoint, Map<String, Object> body) {

        try {
            String json = mapper.writeValueAsString(body);

            HttpRequest request = HttpRequest.newBuilder(
                    URI.create(serviceUrl + endpoint))
                    .timeout(Duration.ofSeconds(90))
                    .header("Content-Type", "application/json")
                    .header("X-TrustGraph-Service-Key", serviceSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();

            HttpResponse<String> response = client.send(
                    request, HttpResponse.BodyHandlers.ofString());

            Map<String, Object> result = mapper.readValue(
                    response.body(), Map.class);

            if (response.statusCode() >= 400) {
                String message = String.valueOf(
                        result.getOrDefault(
                                "detail",
                                "Document intelligence request failed."));

                throw new ResponseStatusException(
                        HttpStatus.UNPROCESSABLE_ENTITY, message);
            }

            return result;

        } catch (ResponseStatusException ex) {
            throw ex;

        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "TrustGraph Intelligence Service is unavailable. Start the Python AI service and retry.");
        }
    }
}
