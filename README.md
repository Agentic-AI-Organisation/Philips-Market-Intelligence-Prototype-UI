# Account Intelligence – UI prototype

A clickable copy of the real Account Intelligence UI
(`itaap-commercialit-account-intelligence-ui`). It runs entirely on mock data, so
new features can be shown to the business before any backend work starts.

```bash
npm install
npm run dev        # http://localhost:3000
```

## How it is built

- **Stack:** Next.js 16 App Router, React 19 and Tailwind CSS 4, the same as earlier prototype versions.
- **`src/`** holds the real UI's code, ported almost unchanged. The real UI's `pages/` folder is renamed `src/views/`, because Next.js treats `src/pages` as a router. Imports use the `~/` alias, as in the real UI.
- **`app/`** has one Next.js route for each real UI route:
  - `/`
  - `/accounts/[accountId]`
  - `/chat-assistant`
  - `/settings/...`

  Each route file only renders the matching view.
- **`src/prototype/`** has thin stand-ins for what the prototype doesn't have:
  - `router.tsx`: the react-router-dom API (`Link`, `NavLink`, `Navigate`, `Outlet`, `useNavigate`, `useParams`, `useSearchParams`, `useLocation`), built on Next.js navigation.
  - `msal.ts` and `roles.tsx`: a fixed signed-in user, plus an admin-role switch.
  - `AppProviders.tsx`: the real UI's `App.tsx` and `ScreenContainer`. It renders client-side only, like the real single-page app.
- **`src/utils/apiClient.ts`** replaces axios. Every research-api and chatquery-api call is answered in memory by **`src/mock/`**, with responses shaped like the real APIs. The state resets when the page reloads.
- **Prototype controls:** click the user name in the top bar to switch the admin role (`acc_int.admin`) on or off.

## Syncing with the real UI again

1. Copy the changed files from the real UI's `src/` into `src/`. Rename `pages/` to `views/`.
2. Point imports at the stand-ins:
   - `react-router-dom` → `~/prototype/router`
   - `@azure/msal-react` → `~/prototype/msal`
3. Tailwind 3 class names that Tailwind 4 renamed:

   | Tailwind 3 | Tailwind 4 |
   |---|---|
   | `flex-shrink-0` | `shrink-0` |
   | `shadow-sm` | `shadow-xs` |
   | `shadow` | `shadow-sm` |
   | `outline-none` | `outline-hidden` |

   A CSS file that uses `@apply` needs `@reference "../../app/globals.css";` at the top.
4. If the UI calls a new endpoint, add a mock handler in `src/mock/`.

## Documents feature (branch `feature/documents-business`)

The reduced feature set shown to the business. The full plan goes on a later `beta` branch.

**Where it is**

| Level | Where | Who |
|---|---|---|
| Account | Account page → **Documents** tab → "This account" | Everyone with the account |
| Organization | **Settings → Documents** (admins upload/edit/delete); account page → Documents → "Organization" (everyone, with a "Use in my chats" switch) | Admins manage; everyone uses |
| Chat | Paperclip (or drag and drop) in the Chat Assistant and the floating AI Assistant | The person chatting; that chat only |

**Upload panel:**
- File: PDF, Word, PowerPoint, Excel, CSV, text or image, up to 50 MB.
- Name.
- Optional "When to use" instructions.
- Visibility: Private or Public (account documents only).
- **Use in: Chat / Smart columns.**
  - For an account document, smart columns means *all* custom smart columns. Users can't pick specific columns.
  - For an organization document, smart columns means *standard* smart columns on every account. Custom columns never use organization documents: to use one there, download it and upload it to the account.

**Rules shown in the prototype**
- Chat uses a change right away. Smart columns use it only from their next refresh: the "Smart columns · next refresh" chip.
- Deleting a document, or switching it off, also reaches smart columns only at their next refresh.
- An organization document feeds an account's standard column only where it mentions that account.
- The per-user switch on organization documents affects that person's chats only. Standard columns are shared, so they can't be switched per person.
- Chat attachments are extracted when the message is sent. The UI shows "Extracting contents from …", and the answer comes in about 4–5 s.
- Attachments are never used outside that chat.
- Every file downloads (document rows, chat sources and attachments). Nothing opens in a browser tab for now.

**Prototype-only bits**
- Text is really extracted from uploaded `.docx`, `.pptx`, `.xlsx`, `.csv`, `.txt` and `.md` files, so a demo can ask about a real file. PDF and image text is not extracted, and the chat says so.
- Click the user name → **Refresh smart columns now**. This simulates the scheduled refresh of standard and custom columns, so they pick up document changes. Look for "From document “…”" in the cells.
- The seeded documents are synthetic samples on HCA (Acc_001), Sanford (Acc_002) and Mayo Clinic (Acc_010), plus three organization documents.

## Notes feature (branch `feature/notes`)

Base version: each user's own notes per account, used by the chat. No sharing, no settings.

**Where it is:** account page → **Notes** tab (after Documents). The tab shows one page at a time, full width (no side list, as agreed with the tech lead):

| Page | Address | What it shows |
|---|---|---|
| List | `?tab=notes` | Every note (title, preview, edited/created dates) with **Edit** and **Delete** on each row, search, **New note** |
| Read | `?tab=notes&note=<id>` | The note as a page, with **Edit** and **Delete**; "← All notes" goes back |
| Edit | `?tab=notes&note=<id>&mode=edit`, or `&note=new` | Title, formatting toolbar and body; **Save** (or Ctrl+S) keeps the changes and opens the read page, **Cancel** goes back without saving |

**What a user can do**
- Create, edit and delete notes. A note has an optional title (without one, its first line is used) and a body with bold, italic, a heading style, bulleted and numbered lists, and links. Pasting keeps only the text.
- No autosave in the first release: changes are kept only when the user presses **Save**. "Unsaved changes" shows while editing; leaving with unsaved changes (All notes, Cancel, closing or reloading the page) asks "Discard changes?" first. A new note is created when it is first saved. Save is disabled until something changed, and while both title and text are empty.
- Search the list (title and text). The list is ordered by last edit.
- Limits: title 120 characters, body 20,000 characters (a counter appears near the limit).

**In the chat**
- The assistant searches the user's notes for the chat's account on every question. Ask e.g. "What discount should we expect from HCA on multi-year service?" or "What notes do I have for this account?".
- A note it used is listed in Sources as **Your note · edited …**; clicking it opens the note in the Notes tab (`?tab=notes&note=<id>`).
- Notes and documents can be cited in the same answer.

**Proposed research-api contract** (mocked in `src/mock/notesApi.ts`, client in `src/api/notes.ts`)

| Method and path | Purpose |
|---|---|
| `GET /accounts/{account_id}/notes` | The user's notes for the account, `{ notes: Note[] }`, newest edit first |
| `POST /accounts/{account_id}/notes` | Create, body `{ title, body }`; 400 when both are empty |
| `PATCH /notes/{id}` | Change title and/or body |
| `DELETE /notes/{id}` | Delete; 204 |

`Note = { id, account_id, title, body, created_at, updated_at }`. The body is Markdown (converted to and from the editor's HTML in `src/components/notes/noteMarkdown.ts`). Someone else's note answers 404.

**Prototype-only bits:** the chat matches notes by keywords (`src/mock/noteAnswers.ts`); the real build uses the retrieval described in the backend plan. The editor uses the browser's built-in editing commands; the real UI may use an editor library instead.
