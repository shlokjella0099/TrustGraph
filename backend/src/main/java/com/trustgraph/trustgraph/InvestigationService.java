package com.trustgraph.trustgraph;

import java.util.List;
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
    public InvestigationRecord get(Long id, Long ownerId) {
        return investigations.findByIdAndOwner_Id(id, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Investigation not found."));
    }
}
