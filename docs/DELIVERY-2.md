# TrustGraph — Delivery 2: Document intelligence foundation

## Included
- Python FastAPI intelligence service in `ai-service/`.
- PDF metadata and text extraction using PyMuPDF.
- OCR for image files and scanned PDFs using Tesseract (English language pack).
- DOCX paragraph extraction and TXT decoding.
- Image dimensions, format, mode, and available EXIF metadata extraction.
- Text-only comparison between two stored documents, including similarity percentage and unified diff.
- Spring Boot proxy endpoints that read stored files and call the local Python service.
- React actions to analyze a document and compare two selected documents.

## Start the Python service
```bash
cd ~/Desktop/TrustGraph/ai-service
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8001 --reload
```

Health check: `http://127.0.0.1:8001/health`.

## API additions
- `POST /api/intelligence/documents/{id}/analyze`
- `POST /api/intelligence/compare?firstDocumentId={id}&secondDocumentId={id}`

The backend expects the AI service at `http://localhost:8001`. Override with `TRUSTGRAPH_AI_URL` if needed.

## Important interpretation
- OCR output is an extraction aid, not a forensic verdict. OCR can misread low-quality scans, handwriting, and complex layouts.
- Metadata is descriptive evidence only. It can be missing or edited and does not prove origin.
- Comparison is text-based. It does not compare visual layout, images, signatures, fonts, or embedded objects.
- Similarity percentage is a text similarity measure, not an authenticity or trust score.
- Analysis responses are returned to the UI but are not yet persisted as historical reports. Persistent analysis/audit history is a later enhancement.
- Legacy binary `.doc` files are accepted by the upload foundation but are not parsed in this delivery; convert them to DOCX or PDF.

## Compatibility and safety
This delivery adds files and appends one property; it does not change existing document rows, fingerprints, verification history, or uploaded files. Keep `backend/uploads` and the PostgreSQL database intact. The AI service binds to localhost by default and should not be exposed publicly. Authentication, authorization, malware scanning, and validated forensic classifiers remain future work.
