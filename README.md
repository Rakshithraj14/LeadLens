# LeadLens

![LeadLens](web/public/logo/LeadLens.png)

Photograph a business card, badge, QR code, brochure or booth sign. LeadLens reads it, scores the person against what your company sells, and saves the lead on your device or in your own Google Sheet.

There is no LeadLens server. The app talks directly to the storage and the AI provider you choose, using your own key.

## Run it

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:5173`. No configuration is needed. Add `/?demo` to try it with sample data and no AI key.

## Set up

Every step can be skipped, one at a time or all at once with **Skip setup**, and finished later in Settings.

1. **Connect your AI** with a key from any provider.
2. **Your company.** Type its name and press **Fill in the rest with AI**. Claude, Gemini and OpenRouter search the web for it, if your account allows search (the provider may charge for that). Other providers use what the model already knows. When the AI does not know the company, it drafts from the name or from what you typed and says it is a guess; adding your website or a few words about what you sell makes that better. Check the result before you continue.
3. **What makes a good lead.** The AI suggests criteria for your business, or keep the defaults.

Until you say what you sell and who you want to meet, leads are saved without a score.

## Where leads are saved

Choose in **Settings > Storage**. Leads already on the device are copied when you connect a sheet.

| Option | Setup | Good for |
| --- | --- | --- |
| This device (default) | None | Trying it, or one person. Data stays in the browser and does not sync, so export a CSV or connect a sheet. |
| Sheet link | Add a small script to your sheet, about 2 minutes. Settings shows the steps. | Teams. Everyone pastes the same link. |
| Google sign-in | A Google client ID | Hosting LeadLens for other people. |

A sheet's normal address cannot be used, because Google does not let an app write to a sheet from its address alone. The script, [connector.gs](web/src/core/connector.gs), runs in your Google account and answers only requests that carry its key. Anyone with the full link can read and change your leads, so share it only with your team. Some company Google accounts block the "Anyone" access it needs.

### Google sign-in (optional)

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API** and **Google Sheets API**, plus the **Gmail API** if you want automatic emails.
2. Set up the OAuth consent screen. While it is in testing, add yourself as a test user.
   If the audience is **Internal**, only accounts in your Google Workspace organization can sign in. Others see `Error 403: org_internal`, so choose **External** for them.
3. Create an **OAuth client ID** of type **Web application**. Add `http://localhost:5173` and your deployed address as authorized JavaScript origins.
4. Enter the client ID in Settings, or copy `web/.env.example` to `web/.env.local` and set `VITE_GOOGLE_CLIENT_ID` there for everyone who uses your copy. It is not a secret.

LeadLens asks for the `drive.file` scope, so it can only see files it creates. It asks for `gmail.send` too, only when you allow automatic emails. Google access lasts about an hour and is kept in the browser, so a refresh does not sign you out. After that, one tap on **Continue with Google** renews it. **Settings > Account > Sign out** closes the sheet on this device. Your leads stay in the sheet and your AI key stays in the browser.

## Scanning without a connection

Every photo is stored in the browser first and removed only after its lead is saved. If the connection, the AI provider or Google sign-in is not available, the scan waits. It is sent by itself once that is back and LeadLens is open, even if the page was closed in between. A scan that needs you, such as one refused because of a wrong key, offers **Try again**, **Type it in** and **Discard**.

LeadLens itself cannot be opened while offline yet, so open the page before you lose the connection. Clearing your browser data deletes scans that are still waiting.

## QR codes

QR codes are read on your device. Contact codes (vCard and MECARD) and LinkedIn, WhatsApp, email and phone links complete or correct what the AI read from the photo. Other codes are passed to the AI as extra text, and their links are never opened.

## Events

LeadLens asks which event you are at when you open **Scan** and none is running today: type its name and its first and last day, or skip. During those days new scans are saved under it without asking again. After the last day it asks for the next one, or you can extend the last. Tap **Change** on the Scan screen to switch, and manage the list in **Settings > Events**. The list is saved with your settings, so people sharing a sheet share it.

Each lead remembers its event, follow-ups name it, and **Filters** on the Leads page can narrow the list to it, or by date, name, company, email, job title, place, who scanned it, or whether they were contacted. In a Google Sheet every lead stays in the main tab, and each event also gets its own tab once it has a lead. An event tab is a formula that follows the main tab, so change leads in the app or in the main tab. Someone met at two events is one lead and shows in both tabs. A **Sheet link** set up before events needs the new script once for the tabs: **Settings > Events** shows the steps.

## Your visiting card

**Settings > Account** has your own card, in your logo's colour. Fill in your name, job title, company, mobile number, email and company website, and add your LinkedIn if you like. The logo and colour come from the company website, or from a file you choose. A logo that is black and white, or has several colours, gets a dark card. A site that browsers may not read is looked up by name through two public logo services, [apistemic logos](https://logos.apistemic.com) and icon.horse. apistemic is free if you credit it, on the card form and on your homepage. The QR code opens the company website. The card is kept on this device.

## Follow-up messages

Open a lead and tap **Email** or **WhatsApp**. LeadLens drafts the message for that kind of lead: **Hot** (75 or more) asks for a meeting, **Warm** (50 to 74) offers more information or a call, and **Cold** (under 50, or no score) is a plain thank-you. Edit them in **Settings > Messages**. You can have the AI personalise a draft from your notes. The envelope on each row of **Leads** opens that message in Gmail straight away and marks the lead as emailed; tap **I did not send it** if you change your mind.

By default LeadLens does not send anything. It opens the draft in Gmail, your mail app or WhatsApp, and you press Send. The lead is then marked with the date, which you can undo if you did not send it.

### Automatic emails

In **Settings > Messages**, switch on **Send emails automatically** and sign in with Google if you have not yet. LeadLens shows the hot, warm and cold emails one after the other; check them once and press **Start sending**. From your next scan on, each new lead's email goes out by itself after the wait you set, from 1 minute to 24 hours after the scan (10 minutes by default). Until then the lead shows when it will go and a **Don't send** button. You can send to everyone with an email, or only to hot leads.

If you correct a lead's name, email or score before its email goes, the email is written again to match.

No email is queued for a card without an address, a card the AI was unsure it read correctly, a lead marked not relevant, or someone whose address is at your own website's domain. Scanning someone again does not send a second email. WhatsApp messages are never sent automatically.

Something has to send the email while your phone is in your pocket, so this needs your leads in a Google Sheet:

| Saved in | Who sends | Notes |
| --- | --- | --- |
| Sheet link | The sheet's script, from the Google account that owns the sheet | Runs every 5 minutes, even when LeadLens is closed. Google allows about 100 recipients a day from a gmail.com account and 1,500 from Google Workspace; the rest wait for the next day. A sheet set up before automatic emails needs the new script once: Settings shows the steps (paste it, run `authorize`, deploy a new version). |
| Google sign-in | This browser, through Gmail, from the signed-in account | Asks once for permission to send email (`gmail.send`, send only). Emails go while LeadLens is open and signed in. Google access lasts about an hour, then LeadLens asks you to continue; any that came due in between go right after. Turn on the **Gmail API** in your Google project. `gmail.send` is a sensitive scope, so a public app needs Google's verification; until then Google shows an "unverified app" screen and limits it to 100 users. An Internal app in your own Google Workspace does not need it. |
| This device | Nothing | Automatic emails are not available. |

The queued email is kept in the sheet's **Auto email** column, and a sent one moves to **Emailed on**. Each email has its own ID and is sent once, even if an older copy of the lead is saved over it.

## Invite teammates

With a **Sheet link** connected, go to **Settings > Storage**, enter a teammate's email and send the invite from your own email. Its link opens LeadLens with your sheet filled in, and they tap **Connect sheet**. Each person adds their own AI key. LeadLens must be published at an address they can open.

With **Google sign-in**, use Share in Google Sheets. Everyone with access is listed in **Settings > Storage**. Teammates can see and edit the leads there, but cannot scan into that sheet from LeadLens yet.

## AI providers

Claude, OpenAI, GPU.NET AI, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Ollama, or any OpenAI-compatible API. A model that accepts images reads cards best. For one that does not, LeadLens reads the text on your device (about 7 MB, loaded when first needed) and sends that instead. This works for Latin letters only, and is less accurate on busy or blurred photos. Keys are stored in the browser on your device and sent only to the provider you pick.

## Put it online

LeadLens is only static files, so any static host works. For Cloudflare, the settings are in [wrangler.jsonc](web/wrangler.jsonc):

```bash
cd web
npm run build
npx wrangler dev      # try the build locally
npx wrangler deploy   # publish it
```

To publish on every push instead, connect the repository in Cloudflare under **Workers & Pages**. Name the Worker `leadlens`, and set the root directory to `web`, the build command to `npm run build` and the deploy command to `npx wrangler deploy`. Choose the branch that has the app as the production branch.

If you use Google sign-in, add the published address to your client ID's authorized JavaScript origins. To build in a client ID, set `VITE_GOOGLE_CLIENT_ID` as a build variable.

## Tests

```bash
npm test        # in web/
```

To check a real provider, put `API_KEY=...` in `.env` and card photos in `sample/` (both git-ignored), then run `LIVE=1 PRESET=gpunet npx vitest run src/core/live.test.ts` in `web/`.
