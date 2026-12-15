from __future__ import annotations

from typing import Any

EVIDENCE_GROUPS = {
    "INTEGRITY": {
        "CONTENT_HASH_MISMATCH",
    },
    "METADATA": {
        "CREATION_METADATA_PRESENT",
    },
    "EXTRACTION": {
        "PDF_TEXT_LAYER_ABSENT",
        "NO_TEXT_EXTRACTED",
        "LEGACY_DOC_UNSUPPORTED",
        "FORMAT_NOT_SUPPORTED",
    },
    "VISUAL": {
        "JPEG_COMPRESSION_DATA_UNAVAILABLE",
        "REGIONAL_CONTRAST_VARIATION",
    },
}


PRIORITY_RULES = {
    "CONTENT_HASH_MISMATCH": 1,
    "LEGACY_DOC_UNSUPPORTED": 2,
    "FORMAT_NOT_SUPPORTED": 2,
    "NO_TEXT_EXTRACTED": 2,
    "PDF_TEXT_LAYER_ABSENT": 3,
    "CREATION_METADATA_PRESENT": 4,
    "REGIONAL_CONTRAST_VARIATION": 4,
    "JPEG_COMPRESSION_DATA_UNAVAILABLE": 5,
}


def _collect_findings(
    findings: list[dict[str, Any]] | None,
    visual_forensics: dict[str, Any] | None,
) -> list[dict[str, Any]]:

    collected = list(findings or [])

    if isinstance(visual_forensics, dict):
        visual_findings = visual_forensics.get("findings", [])

        if isinstance(visual_findings, list):
            collected.extend(visual_findings)

    return [item for item in collected if isinstance(item, dict) and item.get("code")]


def correlate_evidence(
    findings: list[dict[str, Any]] | None = None,
    visual_forensics: dict[str, Any] | None = None,
) -> dict[str, Any]:

    sources = _collect_findings(findings, visual_forensics)

    unique_findings = {}
    for finding in sources:
        code = str(finding["code"]).upper()
        if code not in unique_findings:
            unique_findings[code] = finding

    groups = []
    for group_name, codes in EVIDENCE_GROUPS.items():
        matched = [
            {
                "code": code,
                "severity": str(finding.get("severity", "info")),
                "message": str(finding.get("message", "")),
                "priority": PRIORITY_RULES.get(code, 5),
            }
            for code, finding in unique_findings.items()
            if code in codes
        ]

        if matched:
            matched.sort(key=lambda item: item["priority"])
            groups.append(
                {
                    "group": group_name,
                    "findingCount": len(matched),
                    "findings": matched,
                }
            )

    correlations = []

    extraction_codes = {
        "PDF_TEXT_LAYER_ABSENT",
        "NO_TEXT_EXTRACTED",
    }

    matched_extraction = extraction_codes.intersection(unique_findings.keys())

    if len(matched_extraction) > 1:
        correlations.append(
            {
                "type": "SHARED_EXTRACTION_LIMITATION",
                "findingCodes": sorted(matched_extraction),
                "relationship": "OVERLAPPING",
                "explanation": (
                    "Both findings concern limited text extraction. "
                    "They should not be treated as independent evidence "
                    "of document manipulation."
                ),
            }
        )

    prioritized = []

    for code, finding in unique_findings.items():
        group = next(
            (name for name, codes in EVIDENCE_GROUPS.items() if code in codes),
            "OTHER",
        )

        prioritized.append(
            {
                "code": code,
                "group": group,
                "priority": PRIORITY_RULES.get(code, 5),
                "severity": str(finding.get("severity", "info")),
                "message": str(finding.get("message", "")),
            }
        )

    prioritized.sort(key=lambda item: (item["priority"], item["code"]))

    return {
        "status": "COMPLETED",
        "findingCount": len(unique_findings),
        "groupCount": len(groups),
        "groups": groups,
        "correlations": correlations,
        "prioritizedFindings": prioritized,
        "independentEvidenceCount": len(unique_findings)
        - max(0, len(matched_extraction) - 1),
        "limitations": [
            "Grouping indicates related evidence domains, not proof of causation.",
            "Co-occurring observations are not automatically independent evidence.",
            "Informational visual findings do not establish image manipulation.",
            "The priority ranking guides review and does not represent fraud probability.",
        ],
    }
