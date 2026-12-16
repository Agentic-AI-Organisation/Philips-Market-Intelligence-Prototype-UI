# Account Intelligence – UI prototype

A clickable copy of the real Account Intelligence UI
(`itaap-commercialit-account-intelligence-ui`). It runs entirely on mock data, so
new features can be shown to the business before any backend work starts.

Last synced with the real UI's `main` at `c12e99d` (15 Dec 2026).

```bash
npm install
npm run dev        # http://localhost:3000
```

## How it is built

- **Stack:** Next.js 16 App Router, React 19 and Tailwind CSS 4.
- **`src/`** holds the real UI's code, ported almost unchanged. The real UI's `pages/` folder is renamed `src/views/`, because Next.js treats `src/pages` as a router. Imports use the `~/` alias, as in the real UI.
- **`app/`** has one Next.js route for each real UI route. Each route file only renders the matching view:
  - `/` (redirects to `/home`), `/home`, `/accounts`, `/accounts/[accountId]`
  - `/chat-assistant`
  - `/settings/...`: research, account-signals (standard columns, refresh schedule, notification schedule), adl-sync, system-prompts, documents
- **`app/globals.css`** is the real UI's `src/tailwind.css` and `tailwind.config.js` in Tailwind 4 form. It imports the real UI's design tokens (`src/styles/tokens.css`, copied unchanged). The tokens are RGB channels, so the theme wraps them in `rgb()`, and it uses `@theme inline reference` so Tailwind doesn't overwrite the token variables.
- **`src/prototype/`** has thin stand-ins for what the prototype doesn't have:
  - `router.tsx`: the react-router-dom API (`Link`, `NavLink`, `Navigate`, `Outlet`, `useNavigate`, `useParams`, `useSearchParams`, `useLocation`, `useBlocker`), built on Next.js navigation. Navigation `state` (used by Deep dive) is kept in memory until the next navigation. `useBlocker` (used by the note editor) stops navigations made through the shim; the browser's own Back button is not blocked.
  - `msal.ts` and `roles.tsx`: a fixed signed-in user, plus an admin-role switch.
  - `icons.ts`: the LinkedIn icon, which the prototype's newer lucide-react no longer ships.
  - `events.ts`: the "smart columns refreshed" event from the prototype controls.
  - `AppProviders.tsx`: the real UI's `App.tsx` and `ScreenContainer`. It renders client-side only, like the real single-page app.
- **`src/utils/apiClient.ts`** replaces axios. Every research-api and chatquery-api call is answered in memory by **`src/mock/`**, with responses shaped like the real APIs. The state resets when the page reloads.
- **Prototype controls:** click the user name in the top bar to switch the admin role (`acc_int.admin`) on or off, or to run the scheduled smart column refresh now.

## Syncing with the real UI again

1. Run the sync script. It copies every non-test file from the real UI's `src/` into `src/` (`pages/` → `views/`) and applies the rules below:

   ```bash
   python scripts/sync-from-ui.py ../../itaap-commercialit-account-intelligence-ui/src src
   ```

   - Imports: `react-router-dom` → `~/prototype/router`, `@azure/msal-react` → `~/prototype/msal`.
   - Tailwind 3 class names that Tailwind 4 renamed: `flex-shrink-0` → `shrink-0`, `shadow-sm` → `shadow-xs`, `rounded-sm` → `rounded-xs`, `blur-sm` → `blur-xs`, `outline-none` → `outline-hidden`. Bare `shadow` and `rounded` look the same in both versions.
   - A CSS file that uses `@apply` gets `@reference "../../app/globals.css";` at the top.
   - The Philips logo import becomes the public path `/Philips_logo.png`.
   - React 19 types: `useRef<T>()` becomes `useRef<T>(undefined)`.
   - `Linkedin` comes from `~/prototype/icons`.
   - It skips the real UI's bootstrap (`App.tsx`, `main.tsx`, `routes/`, `screens/`), its tests, and the prototype's stand-ins (`utils/apiClient.ts`, `utils/appConfig.ts`, `utils/msalConfig.ts`, `utils/graphPhoto.ts`, `utils/adminRole.ts`, `components/Topbar.tsx`).
2. Re-add the prototype-only hook in `src/views/Accounts.tsx` that reloads the cells when `SMART_COLUMNS_REFRESHED_EVENT` fires (from `~/prototype/events`), next to `refetchSignals`.
3. If `src/routes/index.tsx` in the real UI changed, add or change the matching `app/` routes.
4. If `tailwind.config.js`, `src/tailwind.css` or `src/styles/tokens.css` changed, update `app/globals.css` and `src/styles/tokens.css`.
5. If the UI calls a new endpoint, add a mock handler in `src/mock/` and register it in `src/mock/handlers.ts`.
6. Check with `npx tsc --noEmit` and `npm run dev`.

## Mock backend

| Module | Endpoints |
|---|---|
| `researchApi.ts` | Accounts, research areas, research output, summaries and runs, quick/system/saved prompts |
| `signalsApi.ts` | Smart columns (`/personal-signals`, `/standard-signals/...`), the standard catalog, notification subscriptions, cell Deep dive (`POST /signals/deep-dive-query`) |
| `adminApi.ts` | Research schedules, model config, run history, signal refresh, notification and ADL sync (`/account-sync/...`) schedules |
| `insightsApi.ts` | Home feed (`GET /insights`, `GET /insights/{id}`) and insight Deep dive |
| `crmApi.ts` | Account Contacts and Opportunities, with line items. The real UI's fictitious sample data, varied per account; a few accounts have none |
| `documentsApi.ts` | Account and organization documents, upload rules, downloads |
| `notesApi.ts` | Notes: paged and searchable list, read, create, edit with revisions (409 on a stale `base_revision`), delete |
| `chatApi.ts` | `/query` and chat history |

Things the mock does the way the real services do:

- An unknown account answers 404 with `error_code` 4042, so the account page shows "Account not found".
- Chat answers end each paragraph or bullet group with a source token (`[[src:1,3]]`), which the UI shows as a source chip.
- Smart-column cells and Home insights cite their source (`[1](url)` plus `citation_sources`).
- Deep dive questions use research-api's template (`deep_dive_query_service.py`).
- The Home Meetings tab is "Coming soon", as in the real UI.

### Prototype-only behaviour

- The chat answers from the user's notes and the account's documents by keyword matching (`src/mock/noteAnswers.ts`, `src/mock/docAnswers.ts`), and from research otherwise. Try "What discount should we expect from HCA on multi-year service?" on HCA Healthcare.
- Text is really extracted from uploaded `.docx`, `.pptx`, `.xlsx`, `.csv`, `.txt` and `.md` files, so a demo can ask about a real file. PDF and image text is not extracted.
- Documents marked for smart columns are used from the next refresh. Click the user name → **Refresh smart columns now** to simulate it, then look for "From document “…”" in the cells.
- Seeded documents are synthetic samples on HCA (Acc_001), Sanford (Acc_002) and Mayo Clinic (Acc_010), plus organization documents. Seeded notes are on HCA.
