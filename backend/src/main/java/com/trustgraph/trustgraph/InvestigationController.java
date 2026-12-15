package com.trustgraph.trustgraph;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/investigations")
@CrossOrigin(origins = {
    "http://localhost:5173",
    "http://localhost:5174"
})
public class InvestigationController {

    private final InvestigationService investigations;
    private final InvestigationReportService reportService;
    private final ObjectMapper mapper;

    public InvestigationController(
            InvestigationService investigations,
            InvestigationReportService reportService,
            ObjectMapper mapper) {
        this.investigations = investigations;
        this.reportService = reportService;
        this.mapper = mapper;
    }

    @GetMapping
    public List<InvestigationResponse> history(
            @AuthenticationPrincipal Jwt jwt) {

        Long ownerId = currentUserId(jwt);

        return investigations.history(ownerId)
                .stream()
                .map(record -> InvestigationResponse.from(record, mapper))
                .toList();
    }

    @GetMapping("/intelligence")
    public Map<String, Object> intelligence(
            @AuthenticationPrincipal Jwt jwt) {

        return investigations.intelligence(currentUserId(jwt));
    }

    @GetMapping("/{id}")
    public InvestigationResponse get(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) {

        InvestigationRecord record
                = investigations.get(id, currentUserId(jwt));

        return InvestigationResponse.from(record, mapper);
    }

    @GetMapping("/{id}/report")
    public ResponseEntity<byte[]> downloadReport(
            @PathVariable Long id,
            @AuthenticationPrincipal Jwt jwt) throws IOException {

        byte[] pdf = reportService.generateReport(
                id, currentUserId(jwt));

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"TrustGraph-Investigation-"
                        + id + ".pdf\"")
                .body(pdf);
    }

    private Long currentUserId(Jwt jwt) {

        if (jwt == null) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authentication required.");
        }

        Object userId = jwt.getClaims().get("userId");

        if (userId instanceof Number number) {
            return number.longValue();
        }

        throw new ResponseStatusException(
                HttpStatus.UNAUTHORIZED,
                "Invalid authentication token.");
    }
}
