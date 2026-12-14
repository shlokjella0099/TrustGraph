from __future__ import annotations

from typing import Any


RISK_LEVELS = [
    (20, "LOW"),
    (45, "MEDIUM"),
    (70, "HIGH"),
    (100, "CRITICAL"),
]

# Only explicit indicators of possible alteration contribute to risk.
# Informational observations and extraction limitations do not.
EVIDENCE_RULES = {
    "CONTENT_HASH_MISMATCH": {
        "points": 45,
        "label": "Document integrity mismatch",
        "explanation": "The document content does not match its recorded integrity hash.",
        "confidence": "HIGH",
    },
    "SIGNATURE_INVALID": {
        "points": 40,
        "label": "Digital signature validation failed",
        "explanation": "A digital signature could not be validated successfully.",
        "confidence": "HIGH",
    },
    "UNEXPECTED_CONTENT_MODIFICATION": {
        "points": 30,
        "label": "Unexpected content modification",
        "explanation": "A comparison identified an unexpected content modification.",
        "confidence": "MEDIUM",
    },
    "SUSPICIOUS_IMAGE_REGION": {
        "points": 15,
        "label": "Potentially suspicious image region",
        "explanation": "An image region requires additional forensic examination.",
        "confidence": "LOW",
    },
    "INCONSISTENT_DOCUMENT_METADATA": {
        "points": 10,
        "label": "Inconsistent document metadata",
        "explanation": "Document metadata contains an inconsistency that merits review.",
        "confidence": "LOW",
    },
}


def _risk_level(score: int) -> str:
    for maximum, level in RISK_LEVELS:
        if score <= maximum:
            return level
    return "CRITICAL"


def assess_risk(
    findings: list[dict[str, Any]] | None = None,
    visual_forensics: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Calculate an explainable risk indicator from explicitly recognized
    evidence codes. This is not a probability of fraud or manipulation.
    """
    findings = findings or []
    evidence: list[dict[str, Any]] = []
    seen_codes: set[str] = set()
    raw_score = 0

    sources = list(findings)

    if isinstance(visual_forensics, dict):
        visual_findings = visual_forensics.get("findings", [])
        if isinstance(visual_findings, list):
            sources.extend(visual_findings)

    for finding in sources:
        if not isinstance(finding, dict):
            continue

        code = str(finding.get("code", "")).upper()
        rule = EVIDENCE_RULES.get(code)

        if rule is None or code in seen_codes:
            continue

        seen_codes.add(code)
        raw_score += rule["points"]

        evidence.append({
            "code": code,
            "label": rule["label"],
            "explanation": rule["explanation"],
            "points": rule["points"],
            "confidence": rule["confidence"],
            "sourceMessage": str(finding.get("message", ""))[:500],
        })

    score = min(raw_score, 100)

    if not evidence:
        confidence = "LIMITED"
        recommendation = (
            "No recognized high-risk indicators were found. "
            "This does not establish that the document is authentic. "
            "Use independent verification when authenticity matters."
        )
        summary = (
            "No recognized alteration indicators were detected "
            "by the currently available risk rules."
        )
    elif any(item["confidence"] == "HIGH" for item in evidence):
        confidence = "HIGH"
        recommendation = (
            "Prioritize manual review and verify the document against "
            "an authoritative original or issuing source."
        )
        summary = "Strong integrity-related warning indicators require review."
    else:
        confidence = "MODERATE"
        recommendation = (
            "Request human review and compare the document with an "
            "authoritative original before relying on it."
        )
        summary = "One or more indicators require further examination."

    level = _risk_level(score)

    return {
        "score": score,
        "level": level,
        "confidence": confidence,
        "summary": summary,
        "evidenceCount": len(evidence),
        "evidence": evidence,
        "recommendation": recommendation,
        "scoringMethod": "Transparent weighted evidence rules",
        "limitations": [
            "The score is an indicator based only on recognized evidence rules.",
            "The score is not the probability that a document is fraudulent or manipulated.",
            "Unrecognized findings do not contribute to the score.",
            "A low score does not prove authenticity.",
            "Human review and independent source verification may still be necessary.",
        ],
    }
