# TrustGraph

AI-assisted document integrity and tampering-analysis platform. This delivery hardens the document-management foundation: UUID-based storage names, upload limits and extension validation, SHA-256 fingerprints, verification history, and controlled preview/download endpoints.

## Requirements
- Java 21
- PostgreSQL 16 (or compatible)
- Node.js 20.19+ or 22.12+

## Run locally
1. Ensure PostgreSQL is running and the `trustgraph` database exists.
2. From `backend`, run `./mvnw spring-boot:run`.
3. From `frontend`, run `npm install` once, then `npm run dev`.
4. Open the Vite URL printed in the terminal.

The backend defaults to `jdbc:postgresql://localhost:5432/trustgraph`, username `pujasvijella`, and an empty password to preserve the local setup in the supplied project. Override with `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` environment variables. Set `TRUSTGRAPH_STORAGE` to change the upload directory.

## Document API
- `GET /api/documents` list documents
- `POST /api/documents/upload` multipart field `file`
- `GET /api/documents/{id}` document details
- `POST /api/documents/{id}/verify` perform SHA-256 verification and save history
- `GET /api/documents/{id}/history` verification history
- `GET /api/documents/{id}/preview` inline preview
- `GET /api/documents/{id}/download` download
- `DELETE /api/documents/{id}` delete document and history

## Important interpretation
A matching SHA-256 fingerprint means the current bytes match the bytes recorded at upload. It does not prove that the original document was genuine or issued by a trusted authority. OCR, metadata, visual-forensics, authentication, and AI analysis are separate future modules and are not claimed as implemented in this delivery.

## Delivery 2 — Document intelligence
See [docs/DELIVERY-2.md](docs/DELIVERY-2.md) for Python OCR service setup, metadata/text extraction, and text comparison. Start the AI service on port 8001 before using Analyze document or Compare selected documents.
