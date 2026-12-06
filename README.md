# LeadLens

![LeadLens](web/public/logo/LeadLens.png)

Photograph a business card or badge. LeadLens reads it, scores the person against what your company sells, and saves the lead on your device or in your own Google Sheet.

There is no LeadLens server. The app talks directly to the storage and the AI provider you choose, using your own key.

## Run it

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:5173`. No configuration is needed. Add `/?demo` to try it with sample data and no AI key.

## Where leads are saved

Choose in **Settings > General**. Leads already on the device are copied when you connect a sheet.

| Option | Setup | Good for |
| --- | --- | --- |
| This device (default) | None | Trying it, or one person. Data stays in the browser and does not sync, so export a CSV or connect a sheet. |
| Sheet link | Add a small script to your sheet, about 2 minutes. Settings shows the steps. | Teams. Everyone pastes the same link. |
| Google sign-in | A Google client ID | Hosting LeadLens for other people. |

A sheet's normal address cannot be used, because Google does not let an app write to a sheet from its address alone. The script, [connector.gs](web/src/core/connector.gs), runs in your Google account and answers only requests that carry its key. Anyone with the full link can read and change your leads, so share it only with your team. Some company Google accounts block the "Anyone" access it needs.

### Google sign-in (optional)

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API** and **Google Sheets API**.
2. Set up the OAuth consent screen. While it is in testing, add yourself as a test user.
3. Create an **OAuth client ID** of type **Web application**. Add `http://localhost:5173` and your deployed address as authorized JavaScript origins.
4. Enter the client ID in Settings, or copy `web/.env.example` to `web/.env.local` and set `VITE_GOOGLE_CLIENT_ID` there for everyone who uses your copy. It is not a secret.

LeadLens asks for the `drive.file` scope, so it can only see files it creates. Google access lasts about an hour and is kept in the browser, so a refresh does not sign you out. After that, one tap on **Continue with Google** renews it.

## Follow-up messages

Open a lead and tap **Email** or **WhatsApp**. LeadLens drafts one of two versions: a formal thank-you, or your strong-fit message when the lead scores at or above the number you choose (75 by default). Edit them in **Settings > Messages**. You can have the AI personalise a draft from your notes.

LeadLens does not send anything. It opens the draft in Gmail, your mail app or WhatsApp, and you press Send. The lead is then marked with the date, which you can undo if you did not send it.

## Invite teammates

With a **Sheet link** connected, go to **Settings > General**, enter a teammate's email and send the invite from your own email. Its link opens LeadLens with your sheet filled in, and they tap **Connect sheet**. Each person adds their own AI key. LeadLens must be published at an address they can open.

With **Google sign-in**, use Share in Google Sheets. Everyone with access is listed in **Settings > General**. Teammates can see and edit the leads there, but cannot scan into that sheet from LeadLens yet.

## AI providers

Claude, OpenAI, GPU.NET AI, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Ollama, or any OpenAI-compatible API. The model that reads cards must accept images. Keys are stored in the browser on your device and sent only to the provider you pick.

## Tests

```bash
npm test        # in web/
```

To check a real provider, put `API_KEY=...` in `.env` and card photos in `sample/` (both git-ignored), then run `LIVE=1 PRESET=gpunet npx vitest run src/core/live.test.ts` in `web/`.
