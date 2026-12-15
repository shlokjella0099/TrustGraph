from __future__ import annotations

import re
import unicodedata
import base64
import difflib
import io
import os
import secrets
from datetime import datetime, timezone
from typing import Any

import fitz
import pytesseract
from docx import Document as DocxDocument
from fastapi import FastAPI, HTTPException, Header, Depends
from PIL import Image, ExifTags
from pydantic import BaseModel, Field
from visual_forensics import analyze_visual_evidence
from risk_assessment import assess_risk
from evidence_correlation import correlate_evidence

app = FastAPI(title="TrustGraph Intelligence Service", version="1.0.0")


def verify_service_key(
    service_key: str | None = Header(default=None, alias="X-TrustGraph-Service-Key")
):
    expected = os.environ.get("TRUSTGRAPH_AI_SERVICE_SECRET")

    if not expected:
        raise HTTPException(
            status_code=503, detail="AI service authentication is not configured."
        )

    if not service_key or not secrets.compare_digest(service_key, expected):
        raise HTTPException(status_code=401, detail="Unauthorized.")


MAX_BYTES = 25 * 1024 * 1024


class FilePayload(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = "application/octet-stream"
    content_base64: str = Field(min_length=1)
    verification_status: str | None = None


class ComparePayload(BaseModel):
    first: FilePayload
    second: FilePayload


def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = text.casefold()
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def extract_travel_fields(text: str) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "bookingReference": None,
        "flightNumber": None,
        "route": None,
        "travelDate": None,
    }

    # Search a short region after the PNR label because some tickets
    # place route information between the label and the reference.
    pnr_match = re.search(r"\bPNR\b", text, re.IGNORECASE)

    if pnr_match:
        pnr_context = text[pnr_match.end() : pnr_match.end() + 160]

        for candidate_match in re.finditer(
            r"\b[A-Z0-9]{5,10}\b",
            pnr_context,
            re.IGNORECASE,
        ):
            candidate = candidate_match.group(0).upper()

            if any(char.isdigit() for char in candidate):
                fields["bookingReference"] = candidate
                break

    # Identify supported airline flight numbers.
    flight_match = re.search(
        r"\b(6E|AI|UK|SG|QP|IX)\s*[- ]?\s*(\d{3,4})\b",
        text,
        re.IGNORECASE,
    )

    if flight_match:
        fields["flightNumber"] = flight_match.group(1).upper() + flight_match.group(2)

    # Prefer explicit airport-sector codes over generic city-name matches.
    airport_names = {
        "AMD": "Ahmedabad",
        "BOM": "Mumbai",
        "HYD": "Hyderabad",
        "DEL": "Delhi",
        "BLR": "Bengaluru",
        "MAA": "Chennai",
        "CCU": "Kolkata",
        "PNQ": "Pune",
        "GOI": "Goa",
        "COK": "Kochi",
        "SIN": "Singapore",
    }

    sector_match = re.search(
        r"\b(BOM|AMD|HYD|DEL|BLR|MAA|CCU|PNQ|GOI|COK|SIN)"
        r"\s*[-–]\s*"
        r"(BOM|AMD|HYD|DEL|BLR|MAA|CCU|PNQ|GOI|COK|SIN)\b",
        text,
        re.IGNORECASE,
    )

    if sector_match:
        origin, destination = (value.upper() for value in sector_match.groups())
        fields["route"] = airport_names[origin] + " → " + airport_names[destination]

    # Use text close to the flight number for route and date extraction.
    if flight_match:
        window_start = max(0, flight_match.start() - 500)
        window_end = min(len(text), flight_match.end() + 500)
        flight_context = text[window_start:window_end]

        if not fields["route"]:
            city_route = re.search(
                r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+to\s+"
                r"([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b",
                flight_context,
            )

            if city_route:
                fields["route"] = (
                    city_route.group(1).strip() + " → " + city_route.group(2).strip()
                )

        date_pattern = (
            r"\b\d{1,2}\s+"
            r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|"
            r"May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|"
            r"Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
            r",?\s+\d{4}\b"
        )

        date_matches = list(re.finditer(date_pattern, flight_context, re.IGNORECASE))

        if date_matches:
            nearest_date = min(
                date_matches,
                key=lambda match: abs(
                    (window_start + match.start()) - flight_match.start()
                ),
            )
            fields["travelDate"] = re.sub(r"\s+", " ", nearest_date.group(0).strip())

    return fields


def compare_structured_fields(
    first: dict[str, Any],
    second: dict[str, Any],
) -> dict[str, Any]:
    labels = {
        "bookingReference": "Booking reference",
        "flightNumber": "Flight number",
        "route": "Route",
        "travelDate": "Travel date",
    }

    comparisons = []

    for key, label in labels.items():
        first_value = first.get(key)
        second_value = second.get(key)

        if not first_value or not second_value:
            status = "NOT_FOUND"
        else:
            status = (
                "MATCH"
                if normalize_text(str(first_value)) == normalize_text(str(second_value))
                else "DIFFERENT"
            )

        comparisons.append(
            {
                "field": key,
                "label": label,
                "firstValue": first_value,
                "secondValue": second_value,
                "status": status,
            }
        )

    recognized = any(
        first.get(key) or second.get(key)
        for key in ("bookingReference", "flightNumber", "route")
    )

    return {
        "documentType": "travel_document" if recognized else "unclassified",
        "fields": comparisons,
        "limitations": [
            "Fields are extracted from document text and may contain OCR or parsing errors.",
            "A missing field means it could not be reliably extracted; it does not mean the field is absent from the original document.",
            "Different values are comparison evidence, not proof of tampering.",
        ],
    }


def decode_file(payload: FilePayload) -> bytes:
    try:
        data = base64.b64decode(payload.content_base64, validate=True)
    except Exception as exc:
        raise HTTPException(400, "Invalid base64 file payload.") from exc

    if not data:
        raise HTTPException(400, "The supplied file is empty.")

    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File exceeds the 25 MB analysis limit.")

    return data


def image_metadata(image: Image.Image) -> dict[str, Any]:
    info: dict[str, Any] = {
        "format": image.format,
        "width": image.width,
        "height": image.height,
        "mode": image.mode,
    }

    try:
        exif = image.getexif()

        if exif:
            decoded = {}

            for key, value in exif.items():
                name = ExifTags.TAGS.get(key, str(key))

                if isinstance(value, bytes):
                    value = value.decode("utf-8", errors="replace")[:300]

                decoded[name] = str(value)[:300]

            info["exif"] = decoded

    except Exception:
        info["exif"] = {}

    return info


def analyze_bytes(payload: FilePayload) -> dict[str, Any]:
    data = decode_file(payload)

    ext = payload.filename.rsplit(".", 1)[-1].lower() if "." in payload.filename else ""

    metadata: dict[str, Any] = {
        "filename": payload.filename,
        "sizeBytes": len(data),
        "contentType": payload.content_type,
    }

    findings: list[dict[str, str]] = []

    if (payload.verification_status or "").upper() == "MODIFIED":
        findings.append(
            {
                "severity": "warning",
                "code": "CONTENT_HASH_MISMATCH",
                "message": (
                    "Backend SHA-256 verification found that the current stored "
                    "file bytes differ from the fingerprint recorded at upload."
                ),
            }
        )

    extracted = ""
    method = "none"
    pages = 0
    visual_forensics = None
    formatting_data = None

    try:
        if ext == "pdf" or data.startswith(b"%PDF-"):
            pdf = fitz.open(stream=data, filetype="pdf")
            pages = pdf.page_count

            metadata.update(
                {
                    "format": "PDF",
                    "pageCount": pages,
                    "pdfMetadata": {
                        k: str(v)[:500]
                        for k, v in pdf.metadata.items()
                        if v not in (None, "")
                    },
                    "encrypted": bool(pdf.is_encrypted),
                }
            )

            chunks = [page.get_text("text") for page in pdf]
            extracted = "\n\n".join(chunks).strip()

            if len(extracted) >= 30:
                method = "pdf_text_layer"
            else:
                ocr_chunks = []

                for page in pdf:
                    pix = page.get_pixmap(
                        matrix=fitz.Matrix(2, 2),
                        alpha=False,
                    )
                    image = Image.open(io.BytesIO(pix.tobytes("png")))
                    ocr_chunks.append(pytesseract.image_to_string(image, lang="eng"))

                extracted = "\n\n".join(ocr_chunks).strip()
                method = "tesseract_ocr" if extracted else "no_text_detected"

                findings.append(
                    {
                        "severity": "info",
                        "code": "PDF_TEXT_LAYER_ABSENT",
                        "message": (
                            "Little or no selectable text was found; "
                            "OCR was attempted on rendered pages."
                        ),
                    }
                )

            pdf.close()

        elif ext in {
            "png",
            "jpg",
            "jpeg",
            "tif",
            "tiff",
            "bmp",
            "webp",
        } or payload.content_type.startswith("image/"):
            image = Image.open(io.BytesIO(data))

            metadata.update(image_metadata(image))

            visual_forensics = analyze_visual_evidence(data)

            extracted = pytesseract.image_to_string(
                image,
                lang="eng",
            ).strip()

            method = "tesseract_ocr" if extracted else "no_text_detected"

        elif ext == "docx":
            doc = DocxDocument(io.BytesIO(data))

            extracted = "\n".join(p.text for p in doc.paragraphs if p.text).strip()

            formatting_data = []

            def collect_paragraph_formatting(paragraphs):
                for paragraph_index, paragraph in enumerate(paragraphs):
                    for run_index, run in enumerate(paragraph.runs):
                        if run.text.strip():
                            formatting_data.append(
                                {
                                    "paragraph": paragraph_index,
                                    "run": run_index,
                                    "text": run.text,
                                    "bold": run.bold,
                                    "italic": run.italic,
                                    "underline": run.underline,
                                    "fontSize": (
                                        run.font.size.pt if run.font.size else None
                                    ),
                                    "fontFamily": run.font.name,
                                }
                            )

            collect_paragraph_formatting(doc.paragraphs)

            for table in doc.tables:
                for row in table.rows:
                    for cell in row.cells:
                        collect_paragraph_formatting(cell.paragraphs)

            method = "docx_text"
            metadata.update(
                {
                    "format": "DOCX",
                    "paragraphCount": len(doc.paragraphs),
                    "tableCount": len(doc.tables),
                }
            )

        elif ext == "txt":
            extracted = data.decode(
                "utf-8",
                errors="replace",
            ).strip()

            method = "plain_text"
            metadata["format"] = "TXT"

        elif ext == "doc":
            findings.append(
                {
                    "severity": "warning",
                    "code": "LEGACY_DOC_UNSUPPORTED",
                    "message": (
                        "Legacy .doc extraction is not enabled. "
                        "Convert the file to DOCX or PDF for text analysis."
                    ),
                }
            )

            metadata["format"] = "DOC"

        else:
            findings.append(
                {
                    "severity": "warning",
                    "code": "FORMAT_NOT_SUPPORTED",
                    "message": (
                        "This file type is not supported by "
                        "the intelligence extractor."
                    ),
                }
            )

    except (fitz.FileDataError, OSError, ValueError) as exc:
        raise HTTPException(
            422,
            "The supplied document could not be processed.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            422,
            "Document analysis could not be completed.",
        ) from exc
    if not extracted:
        findings.append(
            {
                "severity": "warning",
                "code": "NO_TEXT_EXTRACTED",
                "message": (
                    "No readable text was extracted. "
                    "This does not mean the document is blank or manipulated."
                ),
            }
        )

    if "created" in metadata.get("pdfMetadata", {}) or "creationDate" in metadata.get(
        "pdfMetadata", {}
    ):
        findings.append(
            {
                "severity": "info",
                "code": "CREATION_METADATA_PRESENT",
                "message": (
                    "The file contains creation metadata. "
                    "Metadata can be edited and is not proof of origin."
                ),
            }
        )

    return {
        "filename": payload.filename,
        "integrityVerification": payload.verification_status or "NOT_CHECKED",
        "analyzedAt": datetime.now(timezone.utc).isoformat(),
        "metadata": metadata,
        "extraction": {
            "method": method,
            "pageCount": pages,
            "characterCount": len(extracted),
            "text": extracted[:100000],
            "formatting": formatting_data,
        },
        "visualForensics": visual_forensics,
        "riskAssessment": assess_risk(findings, visual_forensics),
        "evidenceCorrelation": correlate_evidence(findings, visual_forensics),
        "findings": findings,
        "limitations": [
            "Metadata may be absent, modified, or rewritten by software and is not proof of authenticity.",
            "OCR can misread characters, especially in low-resolution, rotated, handwritten, or complex documents.",
            "Text extraction and OCR do not independently determine whether a document is genuine or manipulated.",
        ],
    }


@app.get("/health")
def health():
    return {
        "status": "UP",
        "service": "trustgraph-intelligence",
        "ocrEngine": pytesseract.get_tesseract_version().__str__(),
        "languages": pytesseract.get_languages(config=""),
    }


@app.post("/analyze")
def analyze(payload: FilePayload, _: None = Depends(verify_service_key)):
    return analyze_bytes(payload)


def compare_docx_formatting(first_data, second_data):
    if first_data is None or second_data is None:
        return {
            "supported": False,
            "changes": [],
            "message": "Formatting comparison requires two DOCX files.",
        }

    properties = [
        "bold",
        "italic",
        "underline",
        "fontSize",
        "fontFamily",
    ]

    first_paragraphs = {}
    second_paragraphs = {}

    for run in first_data:
        first_paragraphs.setdefault(run["paragraph"], []).append(run)

    for run in second_data:
        second_paragraphs.setdefault(run["paragraph"], []).append(run)

    changes = []

    for paragraph_index, first_runs in first_paragraphs.items():
        second_runs = second_paragraphs.get(paragraph_index)

        if not second_runs:
            continue

        first_text = "".join(run["text"] for run in first_runs)
        second_text = "".join(run["text"] for run in second_runs)

        if first_text != second_text:
            continue

        def expand_runs(runs):
            characters = []

            for run in runs:
                for character in run["text"]:
                    characters.append(
                        {
                            "text": character,
                            **{prop: run.get(prop) for prop in properties},
                        }
                    )

            return characters

        first_chars = expand_runs(first_runs)
        second_chars = expand_runs(second_runs)

        for prop in properties:
            start = None

            for index in range(len(first_chars) + 1):
                different = (
                    index < len(first_chars)
                    and first_chars[index][prop] != second_chars[index][prop]
                )

                if different and start is None:
                    start = index

                elif not different and start is not None:
                    changes.append(
                        {
                            "paragraph": paragraph_index + 1,
                            "text": first_text[start:index],
                            "property": prop,
                            "before": first_chars[start][prop],
                            "after": second_chars[start][prop],
                        }
                    )
                    start = None

    return {
        "supported": True,
        "changes": changes,
        "changeCount": len(changes),
    }


@app.post("/compare")
def compare(payload: ComparePayload, _: None = Depends(verify_service_key)):
    first = analyze_bytes(payload.first)
    second = analyze_bytes(payload.second)

    first_text = first["extraction"]["text"]
    second_text = second["extraction"]["text"]

    normalized_first = normalize_text(first_text)
    normalized_second = normalize_text(second_text)

    first_words = normalized_first.split()
    second_words = normalized_second.split()

    matcher = difflib.SequenceMatcher(
        a=first_words,
        b=second_words,
        autojunk=False,
    )

    added = removed = changed = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "insert":
            added += j2 - j1

        elif tag == "delete":
            removed += i2 - i1

        elif tag == "replace":
            removed += i2 - i1
            added += j2 - j1
            changed += 1

    raw_first = first_text.splitlines()
    raw_second = second_text.splitlines()

    raw_matcher = difflib.SequenceMatcher(
        a=raw_first,
        b=raw_second,
        autojunk=False,
    )

    diff = list(
        difflib.unified_diff(
            raw_first,
            raw_second,
            fromfile=payload.first.filename,
            tofile=payload.second.filename,
            lineterm="",
        )
    )

    return {
        "firstFilename": payload.first.filename,
        "secondFilename": payload.second.filename,
        "comparedAt": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "addedLines": added,
            "removedLines": removed,
            "changedBlocks": changed,
            "similarityPercent": round(matcher.ratio() * 100, 2),
            "rawLineSimilarityPercent": round(
                raw_matcher.ratio() * 100,
                2,
            ),
            "comparisonUnit": "normalized_words",
        },
        "structuredComparison": compare_structured_fields(
            extract_travel_fields(first_text),
            extract_travel_fields(second_text),
        ),
        "formattingComparison": compare_docx_formatting(
            first["extraction"]["formatting"],
            second["extraction"]["formatting"],
        ),
        "diff": diff[:500],
        "limitations": [
            "Similarity is calculated using normalized extracted words; capitalization, spacing, and line-break differences are reduced.",
            "Raw line similarity is provided separately and may reflect formatting or extraction differences.",
            "Comparison uses extracted text only; layout, images, signatures, and visual changes are not compared.",
            "OCR errors can appear as text differences. Review the original documents before drawing conclusions.",
            "Text similarity is not a determination of document authenticity or tampering.",
        ],
    }
