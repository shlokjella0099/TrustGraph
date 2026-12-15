package com.trustgraph.trustgraph;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InvestigationRecordRepository
        extends JpaRepository<InvestigationRecord, Long> {

    @EntityGraph(attributePaths = {"primaryDocument", "secondaryDocument"})
    List<InvestigationRecord> findAllByOwner_IdOrderByCreatedAtDesc(Long ownerId);

    @EntityGraph(attributePaths = {"primaryDocument", "secondaryDocument"})
    Optional<InvestigationRecord> findByIdAndOwner_Id(Long id, Long ownerId);
}
