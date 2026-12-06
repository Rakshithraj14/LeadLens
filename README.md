# LeadLens

Photograph a business card or badge. LeadLens reads it, scores the person against what your company sells, and saves the lead to your own Google Sheet, with the photo in your Google Drive.

There is no LeadLens server. The app talks directly to your Google account and to the AI provider you choose, using your own key.

## Run it

```bash
cd web
npm install
cp .env.example .env.local   # add your Google client ID
npm run dev
```

Open `http://localhost:5173/?demo` to try it with sample data. The demo needs no Google account or AI key.

## Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API** and **Google Sheets API**.
2. Set up the OAuth consent screen. While it is in testing, add yourself as a test user.
3. Create an **OAuth client ID** of type **Web application**. Add `http://localhost:5173` and your deployed address as authorized JavaScript origins.
4. Put the client ID in `web/.env.local` as `VITE_GOOGLE_CLIENT_ID`. It is not a secret; no client secret is needed.

LeadLens asks for the `drive.file` scope, so it can only see files it creates.

## AI providers

Claude, OpenAI, GPU.NET AI, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Ollama, or any OpenAI-compatible API. The model that reads cards must accept images. Keys are stored in the browser on your device and sent only to the provider you pick.

## Tests

```bash
npm test        # in web/
```

To check a real provider, put `API_KEY=...` in `.env` and card photos in `sample/` (both git-ignored), then run `LIVE=1 PRESET=gpunet npx vitest run src/core/live.test.ts` in `web/`.

`apps-script/` holds the original prototype, kept for reference.
