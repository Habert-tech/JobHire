# JobHire Deployment Guide

## 1. Prerequisites

- Node.js 22 or newer and npm.
- A MongoDB database. MongoDB Atlas is recommended for production.
- Docker Engine with Docker Compose v2 for container deployment.
- Atlas Vector Search support if the AI retrieval features will be enabled.

The backend and frontend have separate environment templates. Copy them rather than renaming or editing the templates:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Never commit `.env` files or put secrets in frontend variables. Anything named `VITE_*` is bundled into public browser code.

## 2. Configure the backend

Edit `backend\.env` and set at least:

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGO_URI` | Yes | MongoDB connection string. |
| `JWT_SECRET` | Yes | Signs API access tokens. Use a unique random value of at least 32 characters. |
| `SESSION_SECRET` | Yes | Signs OAuth/session cookies. Generate a different random value of at least 32 characters. |
| `NODE_ENV` | No | Use `development` locally and `production` for deployment. |
| `PORT` | No | Backend listen port; defaults to `5000`. |
| `CLIENT_URL` | Recommended | Public frontend origin used by CORS and OAuth redirects. `FRONTEND_URL` remains a supported legacy alias. |
| `BACKEND_URL` | OAuth only | Public backend/proxy URL used to form OAuth callback URLs. |
| `JWT_EXPIRE` | No | Token lifetime; defaults to `7d`. |
| `RESUME_UPLOAD_DIR` | No | Private CV storage path; defaults to the backend upload directory. |

Generate two different secrets from PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

For OAuth, configure the relevant provider values: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, and optionally `FACEBOOK_CALLBACK_URL`; or `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`. These are optional unless that sign-in provider is enabled.

For email delivery, set `BREVO_API_KEY` and `FROM_EMAIL` to use Brevo's HTTP API (the sender address must be verified with Brevo). If `BREVO_API_KEY` is missing, delivery falls back to Gmail SMTP and requires both `EMAIL_USER` and `EMAIL_APP_PASSWORD`. A Brevo request failure is reported rather than silently switching providers. AI chat requires `AI_LLM_API_KEY` or `OPENROUTER_API_KEY`; without a key, the API reports that AI is unavailable rather than returning a fabricated response.

Embedding configuration is optional. The default is the local Xenova model (`AI_EMBEDDING_PROVIDER=local`, `AI_LOCAL_EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2`, 384 dimensions). For a remote OpenAI-compatible embedding service, set `AI_EMBEDDING_PROVIDER=openai-compatible`, `AI_EMBEDDING_API_KEY` (or `OPENAI_API_KEY`), `AI_EMBEDDING_BASE_URL`, `AI_EMBEDDING_MODEL`, and the matching `AI_VECTOR_DIMENSIONS`. `AI_VECTOR_INDEX_NAME` selects the Atlas index name. `AI_LLM_PROVIDER`, `AI_LLM_BASE_URL`, `AI_LLM_MODEL`, and `AI_REQUEST_TIMEOUT_MS` configure the LLM provider.

## 3. Run locally

Ensure MongoDB is reachable using the `MONGO_URI` in `backend\.env`, then install and start the backend:

```powershell
Set-Location backend
npm ci
npm start
```

In another terminal, copy `frontend\.env.example` to `frontend\.env`, keep `VITE_API_URL=http://localhost:5000/api`, and start Vite:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). For OAuth, set `CLIENT_URL=http://localhost:5173` and `BACKEND_URL=http://localhost:5000` and register the matching callback URLs with the provider.

## 4. Run checks

The backend suite includes workflow and production-configuration tests:

```powershell
Set-Location backend
npm test
```

Build the frontend production bundle:

```powershell
Set-Location frontend
npm run build
```

## 5. Build and run with Docker Compose

The Compose stack builds a production-mode backend and a multi-stage frontend image. The backend has no host-published port. Nginx is the only public service and forwards `/api` (and OAuth `/auth`) requests to the backend service.

1. Copy `backend\.env.example` to `backend\.env`.
2. Set `MONGO_URI`, distinct strong `JWT_SECRET` and `SESSION_SECRET`, and the public `CLIENT_URL`. For OAuth, also set the public `BACKEND_URL` and provider credentials.
3. Build and start:

```powershell
Set-Location C:\Users\NRC\Desktop\JobHire
docker compose -f docker-compose.yml up --build -d
```

The frontend is available on port 80 by default. Set `FRONTEND_PORT` in the shell or Compose interpolation environment to choose another host port. To enable the production Compose overrides (including `no-new-privileges`):

```powershell
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

Check service health and logs:

```powershell
docker compose ps
docker compose logs -f backend frontend
```

The backend and frontend share a private `app` network. The backend is also attached to an egress network so it can resolve and connect to MongoDB Atlas and configured AI providers. Only Nginx publishes a host port. A named `resumes` volume is mounted at `/app/uploads/resumes`; it persists private CV uploads when containers are recreated. Back up this volume as part of production backup operations.

The backend's production startup validation rejects a missing MongoDB URI, localhost database URIs, missing JWT/session secrets, secrets shorter than 32 characters, template/default secret values, and identical JWT/session secrets. `/api/health` returns HTTP 200 only while MongoDB is connected and HTTP 503 otherwise. Compose waits for that health check before starting the frontend.

## 6. Configure Atlas Vector Search for AI retrieval

The RAG pipeline uses the `jobhire_ai_documents` collection and an Atlas Vector Search index named by `AI_VECTOR_INDEX_NAME` (default `jobhire_ai_vector_index`). The ingestion script synchronizes published, verified, non-expired jobs and public career resources, and creates the index if it is missing:

```powershell
Set-Location backend
node ingest.js
```

The index definition uses:

- Vector field `embedding`, cosine similarity, and `AI_VECTOR_DIMENSIONS` (384 for the default local model).
- Filter fields `visibility`, `accessRoles`, `sourceType`, `publicationStatus`, `verificationStatus`, `organizationVerificationStatus`, and `applicationDeadline`.

Use an Atlas deployment and database user that support collection writes and Search index creation, or create the equivalent Vector Search index in the Atlas UI. Index creation is asynchronous: wait until Atlas reports the index ready before testing AI retrieval. If the index is absent or not ready, the AI retrieval API returns an explicit unavailable response. If changing embedding providers or dimensions, rebuild the index with the same dimension as the embeddings before querying it.

## 7. Production checklist

- Use HTTPS at the public reverse proxy and set `CLIENT_URL` / `BACKEND_URL` to the public origins.
- Keep backend `.env` and provider credentials out of source control and frontend build arguments.
- Use unique, randomly generated JWT and session secrets; rotate them using a planned session/token invalidation procedure.
- Restrict Atlas network access and database privileges to the deployment.
- Monitor `/api/health`, container health, logs, persistent resume-volume backups, and Atlas Vector Search readiness.
- Configure OAuth callback URLs and SMTP credentials only for providers/services that are enabled.
