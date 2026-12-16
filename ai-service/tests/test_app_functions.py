import base64

import pytest
from fastapi import HTTPException

import app


def test_normalize_text_handles_unicode_case_and_whitespace():
    assert app.normalize_text("  ＨＥＬＬＯ \n WORLD  ") == "hello world"


def test_extract_travel_fields():
    text = (
        "PNR: ABC123 Flight 6E 204 "
        "BOM-HYD 16 December 2026"
    )

    result = app.extract_travel_fields(text)

    assert result["bookingReference"] == "ABC123"
    assert result["flightNumber"] == "6E204"
    assert result["route"] == "Mumbai → Hyderabad"
    assert result["travelDate"] == "16 December 2026"


def test_compare_structured_fields_detects_matches():
    fields = {
        "bookingReference": "ABC123",
        "flightNumber": "6E204",
        "route": "Mumbai → Hyderabad",
        "travelDate": "16 December 2026",
    }

    result = app.compare_structured_fields(fields, fields)

    assert result["documentType"] == "travel_document"
    assert all(item["status"] == "MATCH" for item in result["fields"])


def test_compare_structured_fields_detects_differences():
    first = {"flightNumber": "6E204"}
    second = {"flightNumber": "AI506"}

    result = app.compare_structured_fields(first, second)
    flight = next(
        item for item in result["fields"]
        if item["field"] == "flightNumber"
    )

    assert flight["status"] == "DIFFERENT"


def test_compare_structured_fields_reports_missing_values():
    result = app.compare_structured_fields({}, {})

    assert result["documentType"] == "unclassified"
    assert all(item["status"] == "NOT_FOUND" for item in result["fields"])


def test_decode_file_accepts_valid_base64():
    original = b"TrustGraph test content"
    payload = app.FilePayload(
        filename="test.txt",
        content_base64=base64.b64encode(original).decode("ascii"),
    )

    assert app.decode_file(payload) == original


def test_decode_file_rejects_invalid_base64():
    payload = app.FilePayload(
        filename="test.txt",
        content_base64="not-valid-base64!",
    )

    with pytest.raises(HTTPException) as error:
        app.decode_file(payload)

    assert error.value.status_code == 400


def test_decode_file_rejects_empty_decoded_content():
    payload = app.FilePayload.model_construct(
        filename="test.txt",
        content_base64="",
    )

    with pytest.raises(HTTPException) as error:
        app.decode_file(payload)

    assert error.value.status_code == 400


def test_decode_file_rejects_files_over_size_limit(monkeypatch):
    monkeypatch.setattr(app, "MAX_BYTES", 4)

    payload = app.FilePayload(
        filename="test.txt",
        content_base64=base64.b64encode(b"12345").decode("ascii"),
    )

    with pytest.raises(HTTPException) as error:
        app.decode_file(payload)

    assert error.value.status_code == 413
