from evidence_correlation import correlate_evidence


def test_findings_are_grouped_by_evidence_domain():
    result = correlate_evidence([
        {"code": "CONTENT_HASH_MISMATCH"},
        {"code": "CREATION_METADATA_PRESENT"},
    ])

    assert result["status"] == "COMPLETED"
    assert result["findingCount"] == 2
    assert result["groupCount"] == 2
    assert {group["group"] for group in result["groups"]} == {
        "INTEGRITY", "METADATA"
    }


def test_duplicate_codes_are_deduplicated():
    result = correlate_evidence([
        {"code": "CONTENT_HASH_MISMATCH"},
        {"code": "content_hash_mismatch"},
    ])

    assert result["findingCount"] == 1
    assert result["independentEvidenceCount"] == 1


def test_priorities_are_sorted():
    result = correlate_evidence([
        {"code": "JPEG_COMPRESSION_DATA_UNAVAILABLE"},
        {"code": "CONTENT_HASH_MISMATCH"},
        {"code": "NO_TEXT_EXTRACTED"},
    ])

    priorities = [
        item["priority"] for item in result["prioritizedFindings"]
    ]

    assert priorities == sorted(priorities)
    assert result["prioritizedFindings"][0]["code"] == "CONTENT_HASH_MISMATCH"


def test_overlapping_extraction_findings_are_not_counted_as_independent():
    result = correlate_evidence([
        {"code": "PDF_TEXT_LAYER_ABSENT"},
        {"code": "NO_TEXT_EXTRACTED"},
    ])

    assert result["findingCount"] == 2
    assert result["independentEvidenceCount"] == 1
    assert result["correlations"][0]["type"] == "SHARED_EXTRACTION_LIMITATION"


def test_unknown_findings_remain_in_other_priority_group():
    result = correlate_evidence([{"code": "UNRECOGNIZED_CODE"}])

    assert result["findingCount"] == 1
    assert result["prioritizedFindings"][0]["group"] == "OTHER"
