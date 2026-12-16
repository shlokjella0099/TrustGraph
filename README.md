# TrustGraph

### AI-Assisted Document Integrity, Provenance & Forensic Analysis Platform

TrustGraph is a full-stack document intelligence platform designed to help users manage, verify, compare, and investigate digital documents.

It combines SHA-256 integrity verification, document version history, provenance tracking, AI-assisted document analysis, and visual forensic indicators in one application.

**Live Application:** https://trustgraph.2410030359.workers.dev

**GitHub Repository:** https://github.com/shlokjella0099/TrustGraph

---

## Overview

Digital documents can be modified, replaced, or circulated without a reliable record of their changes.

TrustGraph provides a centralized environment for examining document integrity and maintaining a traceable history of document operations.

The platform focuses on three key areas:

- **Detect:** Identify changes in stored document bytes and examine document characteristics.
- **Analyze:** Extract document information, compare content, and evaluate forensic indicators.
- **Trace:** Maintain document versions, cryptographic fingerprints, and provenance events.

## Key Features

### 1. Document Management

- Secure document upload and management.
- File validation and controlled storage.
- Document preview and download.
- Document deletion and detail views.

### 2. Cryptographic Integrity Verification

- SHA-256 fingerprint generation during upload.
- Recalculation and comparison of document fingerprints.
- Verification outcomes including `VERIFIED`, `MODIFIED`, and `MISSING`.
- Verification history with timestamps and recorded results.

### 3. Document Version Control

- Upload new versions of existing documents.
- Maintain separate SHA-256 fingerprints for each version.
- Preserve downloadable version snapshots.
- Track version-upload events and associated metadata.

### 4. Provenance & Audit Trail

- Chronological document activity timeline.
- Upload, verification, and version events.
- Recorded actor information and timestamps.
- Downloadable audit reports.

### 5. AI-Assisted Document Intelligence

- PDF metadata and text extraction.
- OCR for image files and scanned PDFs.
- DOCX and TXT content extraction.
- Image metadata and EXIF inspection.
- Text-based document comparison.
- Similarity measurements and unified text differences.

### 6. Visual Forensic Analysis

- Image characteristics and visual indicators.
- Noise and edge-texture analysis.
- Error-level and heatmap-based forensic indicators.
- Evidence correlation and risk-assessment components.

_Forensic indicators are analytical signals, not conclusive proof of manipulation or authenticity._

### 7. Investigation & Risk Assessment

- Investigation management.
- AI-assisted risk assessment.
- Evidence-based analysis outputs.
- Risk-oriented dashboard information.

---

## Technology Stack

| Layer               | Technologies                                     |
| ------------------- | ------------------------------------------------ |
| Frontend            | React 19, Vite, JavaScript, CSS                  |
| Backend             | Java 21, Spring Boot, Maven                      |
| AI Service          | Python, FastAPI                                  |
| Database            | PostgreSQL                                       |
| Document Storage    | S3-compatible object storage                     |
| Integrity           | SHA-256, Java MessageDigest                      |
| Document Processing | PyMuPDF, Tesseract OCR                           |
| Image Analysis      | Python imaging and forensic-processing libraries |
| Deployment          | Cloudflare Workers, Render                       |
| Version Control     | Git, GitHub                                      |

---

## System Architecture

TrustGraph uses a three-service architecture.

```mermaid
flowchart TD
    U[User] --> F[React Frontend]
    F -->|HTTPS REST API| B[Spring Boot Backend]
    B --> D[(PostgreSQL)]
    B --> S[Private S3 Object Storage]
    B -->|Authenticated Requests| A[Python FastAPI AI Service]
    A --> B
```

### Service Responsibilities

**Frontend**

- User interface and authentication screens.
- Document management and dashboard.
- Integrity verification and version history.
- AI analysis and investigation views.

**Backend**

- Authentication and application security.
- Document lifecycle management.
- SHA-256 fingerprint generation and verification.
- Version management and provenance events.
- Database operations and AI-service integration.

**AI Service**

- Document extraction and analysis.
- OCR and metadata processing.
- Document comparison.
- Visual forensic and risk-assessment processing.

---

## Production Deployment

TrustGraph is deployed using separate frontend, backend, and AI services.

| Component      | Deployment                   |
| -------------- | ---------------------------- |
| Frontend       | Cloudflare Workers           |
| Backend API    | Render                       |
| AI Service     | Render                       |
| Database       | Supabase PostgreSQL          |
| Object Storage | S3-compatible private bucket |

**Live frontend:** https://trustgraph.2410030359.workers.dev

The production backend uses environment-based configuration for database connectivity, JWT authentication, AI-service communication, storage credentials, and CORS.

Hibernate schema validation is used in production to avoid automatic schema modification.

---

## Running Locally

### Prerequisites

- Java 21
- PostgreSQL 16 or compatible
- Node.js 20.19+ or 22.12+
- Python 3
- Tesseract OCR for OCR functionality

### 1. Clone the repository

```bash
git clone https://github.com/shlokjella0099/TrustGraph.git
cd TrustGraph
```

### 2. Configure the database

Create a PostgreSQL database named `trustgraph`.

Configure the following environment variables for the backend:

```env
DB_URL=jdbc:postgresql://localhost:5432/trustgraph
DB_USERNAME=your_database_username
DB_PASSWORD=your_database_password
```

Configure the other required application settings using the project's environment configuration and `application.properties`.

Do not commit credentials or production secrets.

### 3. Start the backend

```bash
cd backend
./mvnw spring-boot:run
```

The backend runs on port `8080` by default.

### 4. Start the AI service

Open another terminal:

```bash
cd ai-service

python3 -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt

uvicorn app:app --host 127.0.0.1 --port 8001 --reload
```

The AI service health endpoint is:

`http://127.0.0.1:8001/health`

Configure the backend's `TRUSTGRAPH_AI_URL` and the required shared service authentication settings.

### 5. Start the frontend

Open another terminal:

```bash
cd frontend

npm install
npm run dev
```

Configure `VITE_API_URL` in the frontend environment if the backend is not running at its default URL.

Open the Vite URL displayed in the terminal.

---

## Important API Endpoints

### Document Management

| Method | Endpoint                       | Purpose                       |
| ------ | ------------------------------ | ----------------------------- |
| GET    | `/api/documents`               | List documents                |
| POST   | `/api/documents/upload`        | Upload a document             |
| GET    | `/api/documents/{id}`          | Retrieve document details     |
| POST   | `/api/documents/{id}/verify`   | Verify document integrity     |
| GET    | `/api/documents/{id}/history`  | Retrieve verification history |
| GET    | `/api/documents/{id}/preview`  | Preview a document            |
| GET    | `/api/documents/{id}/download` | Download a document           |
| DELETE | `/api/documents/{id}`          | Delete a document             |

### Document Intelligence

| Method | Endpoint                                   | Purpose               |
| ------ | ------------------------------------------ | --------------------- |
| POST   | `/api/intelligence/documents/{id}/analyze` | Analyze a document    |
| POST   | `/api/intelligence/compare`                | Compare two documents |

---

## Security & Integrity Considerations

TrustGraph uses cryptographic hashing to identify changes in stored document bytes.

A matching SHA-256 fingerprint establishes that the examined bytes match the bytes associated with the recorded fingerprint.

However:

- A matching hash does not prove that a document was originally authentic.
- OCR and metadata extraction can contain errors.
- Similarity measurements do not establish document authenticity.
- Visual forensic indicators should not be treated as definitive manipulation verdicts.
- Production credentials must remain in environment variables and must never be committed to source control.

---

## Automated Testing

TrustGraph includes automated tests for its Python AI service and Java backend.

### Test Results

| Component | Tests Passed | Status |
|---|---:|---|
| Python AI Service | 20/20 | Passed |
| Java Backend | 7/7 | Passed |
| **Total** | **27/27** | **Passed** |

### Running Python Tests

```bash
cd ai-service
source .venv/bin/activate
python3 -m pytest -q
```

### Running Java Tests

```bash
cd backend
./mvnw test
```

### Testing Coverage

**Python AI Service**
- Text normalization and travel-field extraction.
- Structured document-field comparison.
- Base64 validation and file-size limits.
- Evidence grouping, deduplication, and prioritization.
- Risk scoring and confidence assessment.

**Java Backend**
- File upload and validation.
- SHA-256 fingerprint calculation.
- Empty and unsupported file rejection.
- Document version snapshot creation and fingerprint verification.
- Spring application-context loading.

These tests cover selected unit-level functionality and application-context loading. They do not represent complete end-to-end testing of every production workflow.

The results above reflect the test run completed on December 16, 2026.

---

## Project Documentation

Additional implementation and deployment documentation is available in the repository:

- `docs/DELIVERY-1.md` — Document management and integrity foundation.
- `docs/DELIVERY-2.md` — Document intelligence and comparison.
- `docs/PRODUCTION-DEPLOYMENT.md` — Production deployment instructions.

---

## Project Status

TrustGraph has been deployed to production, with its core document-management, integrity-verification, version-history, and provenance workflows demonstrated in the live application.

Further improvements can extend forensic validation, automated analysis, and investigation capabilities.

---

## Author

**Shlok Jella**

GitHub: https://github.com/shlokjella0099

---

_TrustGraph — Building trust through document integrity, evidence, and traceability._
