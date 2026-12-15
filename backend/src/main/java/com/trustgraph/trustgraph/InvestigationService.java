package com.trustgraph.trustgraph;

import java.util.List;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.TreeMap;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;

@Service
public class InvestigationService {

    private final InvestigationRecordRepository investigations;
    private final AppUserRepository users;
    private final DocumentRepository documents;
    private final ObjectMapper mapper;

    public InvestigationService(
            InvestigationRecordRepository investigations,
            AppUserRepository users,
            DocumentRepository documents,
            ObjectMapper mapper) {
        this.investigations = investigations;
        this.users = users;
        this.documents = documents;
        this.mapper = mapper;
    }

    @Transactional
    public InvestigationRecord save(
            Long ownerId,
            String type,
            Long primaryDocumentId,
            Long secondaryDocumentId,
            Map<String, Object> result) {

        AppUser owner = users.findById(ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "Authenticated user not found."));

        Document primary = documents.findByIdAndOwner_Id(
                primaryDocumentId, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Primary document not found."));

        Document secondary = null;

        if (secondaryDocumentId != null) {
            secondary = documents.findByIdAndOwner_Id(
                    secondaryDocumentId, ownerId)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Secondary document not found."));
        }

        InvestigationRecord record = new InvestigationRecord();
        record.setOwner(owner);
        record.setInvestigationType(type);
        record.setPrimaryDocument(primary);
        record.setSecondaryDocument(secondary);

        try {
            record.setResultJson(mapper.writeValueAsString(result));
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Could not store investigation result.");
        }

        Object riskObject = result.get("riskAssessment");

        if (riskObject instanceof Map<?, ?> risk) {
            Object score = risk.get("score");
            Object level = risk.get("level");

            if (score instanceof Number number) {
                record.setRiskScore(number.intValue());
            }

            if (level instanceof String value) {
                record.setRiskLevel(value);
            }
        }

        return investigations.save(record);
    }

    @Transactional(readOnly = true)
    public List<InvestigationRecord> history(Long ownerId) {
        return investigations
                .findAllByOwner_IdOrderByCreatedAtDesc(ownerId);
    }


    @Transactional(readOnly = true)
    public Map<String, Object> intelligence(Long ownerId) {

        List<InvestigationRecord> records = investigations
                .findAllByOwner_IdOrderByCreatedAtDesc(ownerId);

        Map<Long, InvestigationRecord> latestByDocument = new LinkedHashMap<>();
        Map<String, Set<Long>> findingDocuments = new HashMap<>();
        Map<String, String> findingMessages = new HashMap<>();
        Map<String, Integer> riskDistribution = new LinkedHashMap<>();
        Map<LocalDate, Integer> activity = new TreeMap<>();

        for (String level : List.of("LOW", "MEDIUM", "HIGH", "CRITICAL", "UNASSESSED")) {
            riskDistribution.put(level, 0);
        }

        for (InvestigationRecord record : records) {
            if (record.getCreatedAt() != null) {
                activity.merge(record.getCreatedAt().toLocalDate(), 1, Integer::sum);
            }

            if (!"ANALYSIS".equalsIgnoreCase(record.getInvestigationType())) {
                continue;
            }

            Long documentId = record.getPrimaryDocument().getId();
            latestByDocument.putIfAbsent(documentId, record);

            try {
                Map<?, ?> result = mapper.readValue(
                        record.getResultJson(), Map.class);

                Object findingsObject = result.get("findings");

                if (findingsObject instanceof List<?> findings) {
                    for (Object item : findings) {
                        if (!(item instanceof Map<?, ?> finding)) {
                            continue;
                        }

                        Object codeObject = finding.get("code");
                        if (!(codeObject instanceof String code) || code.isBlank()) {
                            continue;
                        }

                        findingDocuments
                                .computeIfAbsent(code, key -> new LinkedHashSet<>())
                                .add(documentId);

                        Object messageObject = finding.get("message");
                        if (messageObject instanceof String message && !message.isBlank()) {
                            findingMessages.putIfAbsent(code, message);
                        }
                    }
                }
            } catch (Exception ignored) {
                // One unreadable historical result must not break the dashboard.
            }
        }

        int totalRisk = 0;
        int scoredDocuments = 0;

        for (InvestigationRecord record : latestByDocument.values()) {
            String level = record.getRiskLevel() == null
                    ? "UNASSESSED"
                    : record.getRiskLevel().trim().toUpperCase();

            if (!riskDistribution.containsKey(level)) {
                level = "UNASSESSED";
            }

            riskDistribution.merge(level, 1, Integer::sum);

            if (record.getRiskScore() != null) {
                totalRisk += record.getRiskScore();
                scoredDocuments++;
            }
        }

        double averageRiskScore = scoredDocuments == 0
                ? 0.0
                : Math.round((double) totalRisk / scoredDocuments * 10.0) / 10.0;

        List<InvestigationRecord> highestRisk = new ArrayList<>(
                latestByDocument.values());

        highestRisk.sort(
                Comparator.comparing(
                        InvestigationRecord::getRiskScore,
                        Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(
                        InvestigationRecord::getCreatedAt,
                        Comparator.nullsLast(Comparator.reverseOrder())));

        List<Map<String, Object>> highestRiskDocuments = highestRisk.stream()
                .filter(record -> record.getRiskScore() != null)
                .limit(8)
                .map(record -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("documentId", record.getPrimaryDocument().getId());
                    item.put("filename", record.getPrimaryDocument().getFilename());
                    item.put("riskScore", record.getRiskScore());
                    item.put("riskLevel", record.getRiskLevel());
                    item.put("analyzedAt", record.getCreatedAt());
                    return item;
                })
                .toList();

        List<Map<String, Object>> recurringFindings = findingDocuments.entrySet()
                .stream()
                .filter(entry -> entry.getValue().size() >= 2)
                .sorted(Comparator
                        .<Map.Entry<String, Set<Long>>>comparingInt(
                                entry -> entry.getValue().size())
                        .reversed())
                .limit(10)
                .map(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("code", entry.getKey());
                    item.put("documentCount", entry.getValue().size());
                    item.put("message", findingMessages.getOrDefault(
                            entry.getKey(), "Repeated evidence finding."));
                    return item;
                })
                .toList();

        List<Map<String, Object>> activityTrend = activity.entrySet()
                .stream()
                .skip(Math.max(0, activity.size() - 30))
                .map(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("date", entry.getKey().toString());
                    item.put("count", entry.getValue());
                    return item;
                })
                .toList();

        List<String> recommendations = new ArrayList<>();

        if (!recurringFindings.isEmpty()) {
            recommendations.add(
                    "Review recurring evidence findings across documents and independently verify the affected source records.");
            recommendations.add(
                    "Compare original documents and their provenance before treating repeated findings as evidence of a shared origin.");
        }

        if (riskDistribution.get("HIGH") + riskDistribution.get("CRITICAL") > 0) {
            recommendations.add(
                    "Prioritize documents with high or critical risk indicators for manual review.");
        }

        if (recommendations.isEmpty() && !latestByDocument.isEmpty()) {
            recommendations.add(
                    "Continue collecting independent source records so future investigations can identify recurring evidence patterns.");
        }

        if (latestByDocument.isEmpty()) {
            recommendations.add(
                    "Run document analyses to begin building cross-document intelligence.");
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("totalInvestigations", records.size());
        response.put("analyzedDocuments", latestByDocument.size());
        response.put("averageRiskScore", averageRiskScore);
        response.put("riskDistribution", riskDistribution);
        response.put("recurringFindings", recurringFindings);
        response.put("highestRiskDocuments", highestRiskDocuments);
        response.put("activityTrend", activityTrend);
        response.put("recommendations", recommendations);
        response.put("interpretationNote",
                "Risk indicators are review signals, not probabilities of fraud or proof of manipulation. "
                + "Repeated findings identify patterns for investigation, not proof that documents share an origin.");

        return response;
    }

    @Transactional(readOnly = true)
    public InvestigationRecord get(Long id, Long ownerId) {
        return investigations.findByIdAndOwner_Id(id, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Investigation not found."));
    }
}
