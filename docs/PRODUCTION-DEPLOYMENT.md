# TrustGraph Production Deployment

## Architecture

- Frontend: Cloudflare Pages
- Backend: Render Docker web service
- AI service: Render Docker web service
- PostgreSQL: existing Supabase project
- File storage: existing private Supabase S3-compatible bucket

## 1. Deploy the AI service

Create a Render Blueprint from this repository using `render.yaml`,
or create the `trustgraph-ai` Docker web service manually.

Set `TRUSTGRAPH_AI_SERVICE_SECRET` to a strong randomly generated secret.
The value must match the backend's corresponding environment variable.

After deployment, check the `/health` endpoint.

## 2. Deploy the backend

Set these environment variables in Render:

- DB_URL: Supabase PostgreSQL connection URL, using the appropriate
  connection method and SSL requirements shown by Supabase.
- DB_USERNAME
- DB_PASSWORD
- TRUSTGRAPH_JWT_SECRET: Base64-encoded random key containing at least
  32 decoded bytes.
- TRUSTGRAPH_AI_SERVICE_SECRET: same secret configured on the AI service.
- TRUSTGRAPH_AI_URL: full HTTPS URL of the deployed AI service.
- TRUSTGRAPH_STORAGE_PROVIDER: s3
- TRUSTGRAPH_S3_ENDPOINT
- TRUSTGRAPH_S3_REGION: ap-south-1
- TRUSTGRAPH_S3_BUCKET: trustgraph-documents
- TRUSTGRAPH_S3_ACCESS_KEY
- TRUSTGRAPH_S3_SECRET_KEY
- TRUSTGRAPH_CORS_ALLOWED_ORIGINS: exact deployed frontend origin,
  without a trailing slash.
- SPRING_JPA_HIBERNATE_DDL_AUTO: validate

Do not put secrets in Git, Dockerfiles, frontend variables, or this document.

The production database must already contain the expected schema.
The `validate` setting deliberately prevents Hibernate from modifying it.
Back up the database before deployment and verify schema compatibility first.

## 3. Deploy the frontend

Create a Cloudflare Pages project connected to this repository:

- Root directory: frontend
- Build command: npm run build
- Output directory: dist
- Environment variable: VITE_API_URL = the full HTTPS backend URL

Set the backend's TRUSTGRAPH_CORS_ALLOWED_ORIGINS to the exact
Cloudflare Pages site origin.

VITE_API_URL is public frontend configuration, never a secret.

## 4. Production verification

1. Open the frontend over HTTPS.
2. Register and log in.
3. Upload an allowed document.
4. Confirm its SHA-256 fingerprint is recorded.
5. Run document analysis and comparison.
6. Download the current document and an older version.
7. Verify provenance and audit history.
8. Confirm unauthorized API requests are rejected.
9. Confirm the private storage bucket remains private.
10. Inspect backend and AI service logs for errors.

## Important operational notes

Free hosting plans can sleep, restart, or have resource limits.
Treat free deployment as a demonstration environment, not a guarantee
of production availability.

Do not migrate or overwrite the existing database as part of the
initial deployment. Confirm a verified backup and schema compatibility
before connecting the production backend.
