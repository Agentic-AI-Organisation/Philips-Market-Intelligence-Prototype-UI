# Account Intelligence – UI prototype

A clickable copy of the real Account Intelligence UI
(`itaap-commercialit-account-intelligence-ui`). It runs entirely on mock data, so
new features can be shown to the business before any backend work starts.

Last synced with the real UI's `main` at `a358e48` (30 Dec 2026). Documents, saved views, my-accounts, per-view smart columns, signal refresh, chat stop and chat attachments all come from the real UI now; the mock backend follows research-api and chatquery-api `main` of the same date.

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
  - `msal.ts` and `roles.tsx`: a fixed signed-in user, plus admin-role and super-user switches.
  - `icons.ts`: the LinkedIn icon, which the prototype's newer lucide-react no longer ships.
  - `events.ts`: the "smart columns refreshed" event from the prototype controls.
  - `AppProviders.tsx`: the real UI's `main.tsx`, `App.tsx` and `ScreenContainer`: the React Query `QueryClientProvider` (`src/queryClient.ts`) and the same one-time prefetch after sign-in (account views, the default view's first page, signal config, research areas). It renders client-side only, like the real single-page app.
- **`src/utils/adminRole.ts`** is a stand-in with the real file's exports (`useIsSchedulingAdmin`, `useIsDocumentsAdmin`, `useIsChatAdmin`, `isAccessDenied`, …), driven by the prototype's role switches instead of MSAL tokens.
- **`src/utils/apiClient.ts`** replaces axios. Every research-api and chatquery-api call is answered in memory by **`src/mock/`**, with responses shaped like the real APIs. The state resets when the page reloads.
- **Prototype controls:** click the user name in the top bar to switch the admin role (`acc_int.admin`) and the super-user role (`acc_int.superuser`) on or off, or to run the scheduled smart column refresh now.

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
   - It skips the real UI's bootstrap (`App.tsx`, `main.tsx`, `routes/`, `screens/`), its tests (and `testSetup.ts`), and the prototype's stand-ins (`utils/apiClient.ts`, `utils/appConfig.ts`, `utils/msalConfig.ts`, `utils/graphPhoto.ts`, `utils/adminRole.ts`, `components/Topbar.tsx`).
2. Re-add the prototype-only hook in `src/views/Accounts.tsx` that reloads the cells when `SMART_COLUMNS_REFRESHED_EVENT` fires (from `~/prototype/events`), next to `refetchSignals`.
3. If `src/routes/index.tsx` in the real UI changed, add or change the matching `app/` routes.
4. If `tailwind.config.js`, `src/tailwind.css` or `src/styles/tokens.css` changed, update `app/globals.css` and `src/styles/tokens.css`.
5. If the UI calls a new endpoint, add a mock handler in `src/mock/` and register it in `src/mock/handlers.ts`.
6. Check with `npx tsc --noEmit` and `npm run dev`.

## Mock backend

| Module | Endpoints |
|---|---|
| `researchApi.ts` | Research areas, research output, summaries and runs, quick/system/saved prompts |
| `accountsApi.ts` | `GET /accounts` and `/accounts-with-signals` (visible set, `search`, `sort` name_asc/name_desc or newest first, `source` filter, per-row `source` badge), `/accounts/{id}` (404 outside your accounts), logos; `/my-accounts` (picker sources, add, remove); `/additional-accounts` (custom accounts: create, edit, delete, CSV bulk); `/account-views` (saved views: list, create by copy or empty, rename, delete, default view, accounts, accounts-with-signals, picker, add/remove accounts) |
| `signalsApi.ts` | Smart columns (`/personal-signals`, `/standard-signals/...`), `GET /signal-config`, a saved view's own columns (`/account-views/{id}/signals`, `standard-signals`, `personal-signals/options`, `.../add`, preferences, `signal-config`), cell/row/column refresh (`POST /standard-signals/generate`, `/personal-signals/generate`) and progress (`GET /signal-generation/{job_id}/status`), the standard catalog, notification subscriptions, cell Deep dive |
| `sourceDomainsApi.ts` | Research source domains (`/research-source-domains`, admin only; at most 20 active per account and research area) |
| `adminApi.ts` | Research schedules, model config, run history, signal refresh, notification and ADL sync (`/account-sync/...`) schedules |
| `insightsApi.ts` | Home feed (`GET /insights`, `GET /insights/{id}`) and insight Deep dive |
| `crmApi.ts` | Account Contacts and Opportunities, with line items. The real UI's fictitious sample data, varied per account; a few accounts have none |
| `documentsApi.ts` | Account and organization documents (paged, searched, filtered and sorted like research-api: `{ items, total, limit, offset }`; the account list includes organization documents), upload rules, downloads, chat attachments (`/chats/{chat_id}/attachments`) |
| `notesApi.ts` | Notes: paged and searchable list, read, create, edit with revisions (409 on a stale `base_revision`), delete |
| `chatApi.ts` | `/query` (with `POST /query/{request_id}/stop` and 409 while the chat is already answering), chat history (`status` per answer, `pending`) |

Things the mock does the way the real services do:

- An unknown account answers 404 with `error_code` 4042, so the account page shows "Account not found".
- Chat answers end each paragraph or bullet group with a source token (`[[src:1,3]]`), which the UI shows as a source chip.
- Smart-column cells and Home insights cite their source (`[1](url)` plus `citation_sources`).
- Deep dive questions use research-api's template (`deep_dive_query_service.py`).
- The Home Meetings tab is "Coming soon", as in the real UI.
- Accounts: an admin sees every CRM account; switch the admin role off to see the territory (the named health systems plus every 20th account). Custom accounts show only once added. The source badge is computed the way research-api does it (`additional`, `territory` for a non-admin, else `all`).
- Saved views: up to 10 (409, 4099), names unique (409, 4067). A new view starts with no columns. A column created inside a view is shown in that view only. One starter view, "Key health systems", is seeded.
- Refreshes: one job per account, each landing 1.5–7.5 s later; a new or re-prompted column generates for ~8 s.
- Chat: a question takes 1.5–2.5 s; Stop saves it with "You stopped this answer." (status `stopped`).
- Source domains send research-api's codes (4068 not found, 4069 exists, 4070 limit). **The real UI's `SOURCE_DOMAIN_ERRORS` expects 4063 / 4097 / 4098**, so its code-specific messages won't match; raise with the UI developer. The Source domains tab is disabled in the real UI for now, as is "Custom accounts" in the Add accounts menu.

### Prototype-only behaviour

- The chat answers from the user's notes and the account's documents by keyword matching (`src/mock/noteAnswers.ts`, `src/mock/docAnswers.ts`), and from research otherwise. Try "What discount should we expect from HCA on multi-year service?" on HCA Healthcare.
- Text is really extracted from uploaded `.docx`, `.pptx`, `.xlsx`, `.csv`, `.txt` and `.md` files, so a demo can ask about a real file. PDF and image text is not extracted.
- Documents don't feed smart columns in this release (`DOCUMENTS_IN_SMART_COLUMNS` in `src/api/documents.ts`, `DOCUMENTS_FEED_SMART_COLUMNS` in `src/mock/data/documents.ts`). The old smart-column logic is kept behind those flags for later.
- A chat attachment whose file name contains `corrupt`, `broken` or `password` fails after about 2 seconds, like a damaged file does on dev.
- Seeded documents are synthetic samples on HCA (Acc_001), Sanford (Acc_002) and Mayo Clinic (Acc_010), plus organization documents. Seeded notes are on HCA.

## Documents

Documents (paged lists, organization documents, chat attachments, cited-document
download) now come straight from the real UI. The earlier "what changed, by
file" list for the UI developer has been merged into the real UI and is no
longer kept here; the API reference is research-api
`resources/docs/documents-api.md`.

### Rules the prototype follows (same as dev)

- **Who sees what:** account documents: your own, everyone's Public, and, for admins and super users, other people's Private ones too. Organization documents: everyone. Chat attachments: only the person who attached them.
- **Who may change what** (the API sends `can_edit` / `can_delete`; the UI only reads them): account documents: the uploader, admins, super users. Organization documents: admins and super users. Chat attachments: never edited; the uploader may delete them.
- **Which documents chat uses:** ready, "Use in: Chat" on, and organization documents, the account's Public ones, your own Private ones (an admin's chat does *not* use other people's Private documents), and this chat's attachments.
- **Status:** `uploaded` → `processing` → `ready` or `failed` (with `status_detail`). On dev a text file takes ~2 s, Office/PDF/image files 4–8 s, a 60-page PDF ~40 s.
- **Lists:** paged (`limit` 1–100, default 25; `offset`), with `search` (name, file name, notes, uploader name), `visibility` (private / public / organization, account list only), `uploaded_by` (me / others), `use_in`, `sort` (created_at / name) and `order`. A bad value answers 422. `total` counts every match.
- **Errors:** `{ error_code, error_desc }`: 4002 (400, e.g. empty file, missing `account_id`), 4031 (403), 4059 (404 document), 4064 (404 chat), 4131 (413), 4151 (415).

### Try it

| Scenario | Where | Expected |
|---|---|---|
| Upload a `.txt`/`.docx` | HCA Healthcare → Documents | Row shows Processing, then Ready a few seconds later, without a reload |
| Upload `.doc`, `.zip` or an empty file | same | Refused with a clear message |
| Organization documents | same | Shown in the same list; Visibility → Organization shows only them |
| Paging | same, upload 12+ files at once (or a zip) | "Page 1 of 2" under the table; Next shows the rest; sorting or filtering goes back to page 1 |
| Search | same, type "purchase" | Only matching documents; "zzz" shows "No documents match these filters." with Clear filters |
| Admin rights | same, admin on | "HCA pricing worksheet (draft)" (Daniel's Private document) is listed and can be edited/deleted; the form says why |
| Regular user | top bar → admin and super user off | That document is gone; Edit/Delete only on your own documents; Settings hidden |
| Super user only | admin off, super user on | Settings shows Documents only; you can manage organization documents |
| Attach a file in a new chat | Chat Assistant → HCA → paperclip (or drop a file) | Chip spins ("Reading file…"), then turns ready; Send enables |
| Ask "Summarize this file" | same | Answer from the file, cited under **Your documents** as "Chat attachment"; the file shows above your question |
| Attach `corrupt-report.txt` | same | Chip turns red with the reason; Send stays disabled until you remove it |
| 6th file | same | Refused: up to 5 files per message |
| "What discount do imaging systems get under the purchase agreement?" | Chat on HCA | Answer cites "HCA Master Purchase Agreement 2026 · Account document · page 1"; click opens the PDF |
| "Which documents do we have?" | Chat on HCA | Lists the documents chat can use, grouped (this chat, account, organization), and why the others aren't used |
| Saved view | Accounts → "All accounts" ▾ → New view | View copies your accounts and starts with no columns; Columns → tick one to add it to this view only |
| Refresh a column | Accounts → column ⋮ → Refresh column | Banner counts accounts done; cells show "Refreshing…" and fill in within ~8 s |
| Stop an answer | Chat Assistant → ask, then Stop | "You stopped this answer." stays in the chat; the next question answers normally |
