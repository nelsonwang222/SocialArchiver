# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Social Link Archiver: a client-only React 19 + Vite + TypeScript app, deployed to GitHub Pages at https://nelsonwang222.github.io/SocialArchiver/. A user pastes a social media link; the app extracts the post text and keywords and saves a row to the user's Google Sheet through a Google Apps Script web app. There is no backend.

## Commands

- `npm run dev`: dev server at http://localhost:3000/SocialArchiver/ (`base` is `/SocialArchiver/`)
- `npm run build`: production build to `dist/`
- `npx tsc --noEmit -p .`: type-check (there is no test suite or linter)
- `API_KEY=... npx vite-node scripts/test-gemini.ts`: end-to-end Gemini check against a sample X post

## Layout

- `App.tsx`: state, analyze/save handlers; stores the Apps Script URL in `localStorage` (`googleScriptUrl`)
- `services/geminiService.ts`: `analyzeLink()`: FxTwitter direct fetch → Gemini keywords; otherwise Gemini (`urlContext` + `googleSearch`). `finalize()` fills platform/user from the URL and sets `contentStatus`; `suggestKeywords()` is used for pasted text
- `services/sheetService.ts`: `saveToSheet()`: POST to the Apps Script `/exec` URL
- `components/ConfigModal.tsx`: Script URL settings plus the Apps Script code users paste (`GAS_CODE`)
- `components/ResultCard.tsx`: editable Platform / User / Content / Keywords, unavailable/partial hints, Paste and "Suggest keywords" buttons, save button and error display
- `types.ts`: `AnalyzedPost` (`platform`, `user`, `content`, `keywords`, `originalLink`, optional `contentStatus`)
- `vite.config.ts`: injects `GEMINI_API_KEY` (as `process.env.API_KEY`) and optional `GEMINI_MODEL` at build time
- `.github/workflows/deploy.yml`: builds with the `GEMINI_API_KEY` secret and deploys Pages on push to `main`

## Important constraints and lessons learned

- **Never hardcode a Gemini model ID.** Hardcoded IDs (`gemini-2.0-flash-exp`, `gemini-2.0-flash`, `gemini-3-flash`, `gemini-3.1-flash`) have repeatedly returned 404. `resolveModel()` calls ListModels and picks the newest stable `gemini-X.Y-flash`, then `-flash-preview`, then `gemini-flash-latest`. `GEMINI_MODEL` overrides it.
- **X/Twitter text comes from `api.fxtwitter.com`** (CORS `*`, no key). Google Search rarely indexes individual posts, so the search path often returns "Content unavailable". Keep the search path as a fallback only.
- **Threads and Facebook can't be read client-side.** Threads serves a JS shell with no post data (its oEmbed is a placeholder; FixThreads/vxthreads are dead). Facebook redirects browsers to login and only shows truncated previews to crawlers; don't spoof crawler user agents. Non-X links go to Gemini with `urlContext` + `googleSearch`; `finalize()` marks results `contentStatus: 'unavailable' | 'partial'`, and `ResultCard` then asks the user to paste the text (Paste button, "Suggest keywords").
- **Sheet saves must not use `mode: 'no-cors'`.** That hid every failure and always showed "Saved!". Send `Content-Type: text/plain` (a simple request with no preflight). Apps Script answers 302 → `script.googleusercontent.com` with `access-control-allow-origin: *`, so the response is readable. A 403 (web app not shared with "Anyone") has no CORS headers and arrives as a fetch `TypeError`. Row order is Time, Platform, User, Content, Link, Keywords. The script must return `{"result":"success"}` or `{"result":"error","message":...}`.
- **`content` holds only the post text**; the author goes in `user` (no `@user:` prefix). Quoted posts are appended as `Quoting @handle: ...`.
- **Sheet column order is a contract with the user's sheet.** Changing the `appendRow` order in `GAS_CODE` breaks existing sheets until the user reorders headers and redeploys, so confirm the order with the user before changing it.
- If you change `GAS_CODE`, users must redeploy their Apps Script as a **new version**; existing deployments keep running the old code.
- **The Gemini API key is public** (bundled into client JS). Don't log it or put it in error messages. A server-side proxy is the proper fix if one is ever added.
- **Gemini is region-restricted.** `400 User location is not supported` comes from the caller's network or location, not the code. The developer's local network has hit this, so local Gemini tests may fail while the live site works from other networks.
- GitHub Pages serves `index.html` with `max-age=600`. After deploying, check in a private tab or fetch the current `assets/index-*.js` to confirm the change is live.

## Conventions

- Commit directly to `main` only when asked; every push to `main` deploys to production.
- Never commit `.env.local` (gitignored) or personal files such as screenshots in the project root.
