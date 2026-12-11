<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Social Link Archiver

Paste a link to a social media post, get its text and keywords, and save it as a row in your Google Sheet.

**Live app:** https://nelsonwang222.github.io/SocialArchiver/

## How it works

1. **Get the post text**
   - **X / Twitter links** (`x.com`, `twitter.com`, `fxtwitter.com`, `vxtwitter.com`, `fixupx.com`): the text is fetched directly from the free [FxTwitter API](https://github.com/FixTweet/FxTwitter), including any quoted post.
   - **Other platforms**, or if FxTwitter fails: Gemini uses Google Search to find the post. Posts that aren't indexed may show "Content unavailable".
2. **Keywords**: Gemini suggests 3–7 keywords or hashtags.
3. **Save**: the result is sent to your Google Apps Script web app, which adds a row to your sheet: *Time, Platform, User, Content, Link, Keywords*.

The Gemini model is chosen automatically at runtime: the newest stable `gemini-X.Y-flash` available to your key. To pin a specific model, set `GEMINI_MODEL` at build time.

## Setup

### 1. Gemini API key

1. Create a key at https://aistudio.google.com/apikey.
2. **Locally:** create `.env.local` in the project root (it's gitignored):
   ```
   GEMINI_API_KEY=your_key_here
   ```
3. **For the live site:** add the key as the repository secret `GEMINI_API_KEY` under **Settings → Secrets and variables → Actions**. Then push or re-run the deploy workflow, because the key is built into the site.

> ⚠️ The key is included in the public JavaScript bundle. Restrict it in [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) to the website `https://nelsonwang222.github.io/*` (plus `http://localhost:3000/*` for development) and to the **Generative Language API**.

> 🌍 The Gemini API only works from [supported regions](https://ai.google.dev/gemini-api/docs/available-regions). From an unsupported location or network you'll see `User location is not supported for the API use.`

### 2. Google Sheet

1. Open your Google Sheet, then **Extensions → Apps Script**.
2. Paste the script shown in the app under ⚙️ → **How do I get this URL?**
3. **Deploy → New deployment → Web app**, with **Execute as: Me** and **Who has access: Anyone**.
4. Copy the web app URL (ends in `/exec`) and paste it into the app's ⚙️ settings.

Notes:
- Rows are added to the **first tab** of the spreadsheet.
- After editing the script, use **Deploy → Manage deployments → Edit → New version**. Otherwise the old code keeps running.
- The script URL is stored in each browser's local storage, so enter it again on each device or browser (and in private tabs).
- Anyone who has the URL can add rows to your sheet, so keep it private.

## Development

Requires Node.js.

```bash
npm install
npm run dev        # http://localhost:3000/SocialArchiver/
npm run build      # production build in dist/
```

Test Gemini analysis from the command line:

```bash
API_KEY=your_key npx vite-node scripts/test-gemini.ts
```

## Deployment

Every push to `main` deploys to **GitHub Pages** through `.github/workflows/deploy.yml`. In repository **Settings → Pages**, **Source** must be set to **GitHub Actions**.

GitHub Pages caches pages for about 10 minutes, so open a private tab or wait before checking a new deploy.

## Troubleshooting

| Error | Cause / fix |
| --- | --- |
| `models/... is not found` (404) | Old cached version of the site. Hard-refresh or open a private tab. |
| `User location is not supported` (400) | Your network or region is blocked by Google. Try another network. |
| `prepayment credits are depleted` (402) | Top up billing at https://ai.studio/projects, or use a different key. |
| `Couldn't reach your Google Apps Script` | Web app access isn't **Anyone**, or the URL doesn't end in `/exec`. |
| `Content unavailable` | The post isn't in search results (non-X platforms), or it's private or deleted. |
