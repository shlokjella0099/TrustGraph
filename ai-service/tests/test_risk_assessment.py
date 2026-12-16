from risk_assessment import assess_risk


def test_no_findings_produces_limited_low_risk():
    result = assess_risk()

    assert result["score"] == 0
    assert result["level"] == "LOW"
    assert result["confidence"] == "LIMITED"
    assert result["evidenceCount"] == 0
    assert "does not establish" in result["recommendation"]


def test_hash_mismatch_produces_high_confidence():
    result = assess_risk([{"code": "CONTENT_HASH_MISMATCH"}])

    assert result["score"] == 45
    assert result["level"] == "MEDIUM"
    assert result["confidence"] == "HIGH"
    assert result["evidenceCount"] == 1


def test_duplicate_evidence_is_counted_only_once():
    result = assess_risk([
        {"code": "CONTENT_HASH_MISMATCH"},
        {"code": "content_hash_mismatch"},
    ])

    assert result["score"] == 45
    assert result["evidenceCount"] == 1


def test_unknown_findings_do_not_increase_score():
    result = assess_risk([{"code": "UNKNOWN_INDICATOR"}])

    assert result["score"] == 0
    assert result["evidenceCount"] == 0


def test_visual_findings_are_included():
    result = assess_risk(
        visual_forensics={
            "findings": [{"code": "SUSPICIOUS_IMAGE_REGION"}]
        }
    )

    assert result["score"] == 15
    assert result["confidence"] == "MODERATE"


def test_risk_score_is_capped_at_one_hundred():
    result = assess_risk([
        {"code": "CONTENT_HASH_MISMATCH"},
        {"code": "SIGNATURE_INVALID"},
        {"code": "UNEXPECTED_CONTENT_MODIFICATION"},
        {"code": "SUSPICIOUS_IMAGE_REGION"},
        {"code": "INCONSISTENT_DOCUMENT_METADATA"},
    ])

    assert result["score"] == 100
    assert result["level"] == "CRITICAL"
