# Local Development

This project is based on Vercel's AI Chatbot template and has a small Sakura-specific development layer on top.

## Quick Start

1. Install dependencies:

```bash
pnpm install
```

2. Start the app:

```bash
pnpm dev
```

3. Open `http://localhost:3000`.

## Environment

`.env.local` is intentionally ignored by git. The current local setup uses:

- `AUTH_SECRET`: required by Auth.js.
- `SAKURA_MEMORY_DB=1`: uses an in-memory database for local development.
- `POSTGRES_URL`, `REDIS_URL`, and `BLOB_READ_WRITE_TOKEN`: production infrastructure services.

AI provider keys, base URLs, routing mode, mock mode, and enabled models are stored in `config/ai.yaml`. Open `/admin` to edit them visually, or copy `config/ai.example.yaml` to `config/ai.yaml` for manual editing. The real config file is ignored by git.

The memory database is for early UI and Agent development only. It resets when the dev server restarts. For production or serious testing, set `POSTGRES_URL` and run:

```bash
pnpm db:migrate
```

## Canvas Extension Point

The current chat route is intentionally tool-free. Canvas UI lives in `components/chat/canvas-workspace.tsx`; future agent tools should be designed around updating that workspace rather than reusing the old artifact tool chain.

## Model Management

The chat UI reads enabled models from `/api/models`. The admin panel saves model enable/disable state, default model, provider credentials, and runtime routing to `config/ai.yaml` through `PATCH /api/admin/ai-config`.

After entering a provider Base URL and API key in `/admin`, use the provider row's sync button to call that provider's `/models` endpoint. Returned chat models are merged into `config/ai.yaml` as disabled by default, so you can explicitly enable the ones that should appear in the chat model selector.

The server reads `config/ai.yaml` on every model request, so changing provider keys or switching from Mock to Live in `/admin` does not require restarting the dev server.
