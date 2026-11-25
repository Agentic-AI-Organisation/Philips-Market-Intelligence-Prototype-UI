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
