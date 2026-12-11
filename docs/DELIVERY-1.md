# TrustGraph — Delivery 1: Secure document-management foundation

## Included
- Upload validation for empty files, supported extensions, and a 25 MB maximum.
- Random UUID storage keys; original filenames are retained only as display metadata.
- SHA-256 computed from the saved bytes using streaming I/O.
- `POST /api/documents/{id}/verify` records every check in `verification_record`.
- Verification outcomes: `VERIFIED`, `MODIFIED`, and `MISSING`.
- Controlled preview and download endpoints; the old public `/uploads/**` resource mapping has been removed.
- Response DTOs so storage paths and JPA entities are not exposed by the document API.
- Frontend upload state, status, preview/download, deletion, detail panel, and verification history integration.
- Environment-variable overrides for database connection and storage directory.

## Existing database compatibility
The `document` table is retained. Hibernate `ddl-auto=update` adds `created_at` and the new `verification_record` table. Existing `file_path` values in the old `uploads/<filename>` form are still resolved by the storage service. New uploads store a UUID filename key, so new database paths do not depend on the original display filename.

Back up the database and `backend/uploads` before applying this delivery. Do not delete the old upload directory: existing database rows still refer to it.

## API changes
- Verification changed from `GET /api/documents/{id}/verify` to `POST /api/documents/{id}/verify` because it changes state and creates a history record.
- `GET /api/documents/{id}/history` returns verification events.
- Preview and download are now `GET /api/documents/{id}/preview` and `/download`.
- Document responses include `previewUrl` and `downloadUrl`, not the physical storage path.
- Delete returns HTTP 204 on success.

## Important security boundary
This is a local development foundation, not a production deployment. Authentication/authorization, malware scanning, content-signature inspection, rate limiting, audit actor identity, and cloud object storage are not included yet. The extension allowlist is not a guarantee that file contents match their extension. Do not expose this service publicly until the next security/authentication delivery is complete.

## Integrity interpretation
A `VERIFIED` result means the bytes currently stored match the SHA-256 fingerprint calculated at upload. It does not prove that the source document was genuine, issued by an authority, or trustworthy before upload. `MODIFIED` means the bytes differ from the recorded fingerprint. `MISSING` means the stored file could not be read or found.

## Local run
Backend:
```bash
cd ~/Desktop/TrustGraph/backend
./mvnw spring-boot:run
```

Frontend, in another terminal:
```bash
cd ~/Desktop/TrustGraph/frontend
npm install
npm run dev
```

The database defaults preserve the supplied local configuration. Override using `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, and `TRUSTGRAPH_STORAGE` when needed. The frontend API base defaults to `http://localhost:8080`; optionally set `VITE_API_URL` in a frontend `.env.local` file.

## Consolidated smoke test
1. Open the Vite URL and confirm the document list loads.
2. Upload a small PDF or PNG; confirm it appears with `UPLOADED` status.
3. Preview and download it.
4. Click **Verify integrity**; expect `VERIFIED` and a history entry.
5. Modify the stored file under `backend/uploads` using its UUID storage name, then verify again; expect `MODIFIED` and a second history entry.
6. Delete a test document; confirm it disappears from the list.
7. Confirm existing legacy documents still preview and verify. If a legacy file is missing, do not delete its database row until you have checked the old `backend/uploads` folder.
