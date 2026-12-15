package com.trustgraph.trustgraph;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DocumentRepository extends JpaRepository<Document, Long> {

    List<Document> findAllByOwner_IdAndDeletedFalseOrderByCreatedAtDesc(Long ownerId);

    Optional<Document> findByIdAndOwner_IdAndDeletedFalse(Long id, Long ownerId);

    Optional<Document> findByIdAndOwner_Id(Long id, Long ownerId);

    boolean existsByIdAndOwner_IdAndDeletedFalse(Long id, Long ownerId);

    boolean existsByIdAndOwner_Id(Long id, Long ownerId);
}
