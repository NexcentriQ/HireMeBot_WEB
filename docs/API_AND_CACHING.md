# API calls and caching

How the mobile app talks to the student API and how it caches the answer. Describes what the code does today. The account endpoints (`GET /auth/me`, `POST /students/register`) and their error contract are in [`BACKEND.md`](BACKEND.md); sign-in is in [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md).

Last reviewed: 2026-12-24. Behaviour on a physical device (AppState timing, offline transitions) is covered by unit tests but has not been observed on a device.

- Backend contract: `API.md` (dated 2026-10-29, plus the `data.student` object); that file is not in this repository.
- Data fetching: [TanStack Query v5](https://tanstack.com/query/v5). HTTP: a small `fetch` wrapper, no axios.

---

## 1. The dashboard call

There is **one** call that feeds Home, Applications, Application Details and Profile:

```text
GET {API_BASE_URL}/api/v1/student/applications          (no query parameters)
Authorization: Bearer <Cognito ACCESS token>
```

The backend rejects `date`, `page`, `size`, `week` and `month`. A success is `{ success: true, data: DashboardResponse }` (`src/types/api.ts`): `studentId`, `date`, `student` (`firstName`, `lastName`, `email`, `phoneE164 | null`, `phoneVerified`), `totalApplications`, `pageSize`, `totalPages`, `pages` (keyed by page number) and `statistics` (timezone, monthly and today progress, weekly activity).

Errors use `{ success: false, error, message, details? }`, a different envelope from the account API (which uses `code`). The app shows an error card with **Retry** and never falls back to placeholder data.

### Where the call is issued

Only `studentService.getDashboard` (`src/services/api/studentService.ts`) issues it, through `studentHttpGet` (`src/services/api/httpClient.ts`), called only from `useStudentDashboard`.

### Where the student id comes from

1. After sign-in, `AuthProvider` calls `GET /api/v1/auth/me` (or `POST /students/register` for a new student). For a registered, ACTIVE student the response carries `studentId`, held in memory as `useAuth().account.student`.
2. `studentIdFromAccount()` returns it only when `account.status === 'active'`.
3. `useStudentDashboard()` uses it for the cache key **and** passes it to the service. While it is `undefined` the query is `enabled: false`: nothing is fetched or cached.
4. The id is a **client-side guard only**. It is never sent to the server; the backend derives the student from the verified token and must ignore anything the client supplies.

Route guards guarantee an ACTIVE account before any student screen renders, and the account is re-read from `/auth/me` on every app start.

### The HTTP wrapper

`studentHttpGet<T>(path, { signal, studentId })`:

- URL = validated `apiBaseUrl` from the app configuration + path. A DEV / PROD build can only ever target its own environment's origin (see [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#7-environments)); a missing or wrong URL is a configuration error, never a guess.
- Headers: `Accept: application/json`, `Cache-Control: no-store`, `Authorization: Bearer <access token>`. The token is read right before the request (renewed if near expiry). `credentials: 'omit'`. **There is no `X-Dev-Student-Id` header in any environment.**
- No token: `ApiError` 401 `NO_SESSION` and **no request is made**. Offline while renewing the token: `ApiError` status 0 (`NETWORK`), not a sign-out.
- A 20-second timeout and the caller's `AbortSignal` (React Query's, so leaving a screen cancels the request) both abort the request.
- `{ success: true, data }` returns `data`; any other shape or status throws `ApiError` (`status`, `code`, `message`, `details`). The wrapper never retries and never logs bodies.

### Loading and error states

Driven entirely by the query state. Loading shows a skeleton per screen; a failed first load shows an error card with Retry and **no numbers**; a failed *refetch* after a success keeps the old data and shows a banner ("Showing previously loaded data. Refresh failed") with its own Retry. Pull-to-refresh is available on Home, Applications and Profile.

---

## 2. Caching (TanStack Query)

### Policy

| Setting | Value | Where |
|---|---|---|
| Stale time | **1 hour** | `useStudentDashboard` |
| GC time | **2 hours** | `useStudentDashboard` |
| Refetch interval | **1 hour**, only while a screen is subscribed **and the app is in the foreground** (`refetchIntervalInBackground: false`) | `useStudentDashboard` |
| Retries | at most **one**, never for 4xx (including 401) | `createQueryClient` in `src/providers/QueryProvider.tsx` |
| Focus | the app being in the foreground (`AppState`), not a window | `QueryProvider` |
| Online | device connectivity from `expo-network`; queries pause offline and catch up on reconnect | `QueryProvider` |
| Persistence | **none**: memory only, private data is never written to disk | – |

Returning to the foreground refetches only data that is already stale; the reporting-date rollover is handled explicitly (below).

### Cache key

```ts
['student-dashboard', String(studentId ?? 'unknown')]   // studentDashboardKey()
```

The query is enabled only once the id is known, so nothing is cached under `'unknown'` in the running app. For student 7 the key is `['student-dashboard', '7']`.

### Hit and miss

- **Fresh hit** (under 1 h): returned immediately, no request.
- **Stale hit**: returned immediately **and** refetched in the background.
- **Miss**: skeleton, one request, result cached.

### Shared consumers

Home, Applications, Application Details, Profile and the student-area layout (for the rollover timer) subscribe to the same key, so React Query dedupes them into **one** request. `profileSharesDashboardCache.test.tsx` proves that visiting Home, Profile, Applications and Home again makes exactly one request.

### Student profile (`data.student`)

The profile is part of the dashboard response: there is no profile endpoint and no second request.

- `useStudentProfile()` is a **selector** over `useStudentDashboard()`: no cache key of its own, so the profile inherits the one-hour freshness, hourly refetch, midnight invalidation and logout clearing.
- `parseStudentProfile()` validates `data.student` at the point of use. A missing or wrongly typed field is a contract error: Profile shows "Profile details are unavailable" with Retry, the greeting stays neutral, the rest of the dashboard keeps working, and only the field **names** are logged (development only, never values).
- Identity **shown** in the UI comes only from `data.student`. The Cognito identity is used for routing and sign-out and is never rendered as a name, email or phone.

| UI | Source and behaviour |
|---|---|
| Home greeting | "Good morning / afternoon / evening, `<firstName>`!"; a neutral greeting while loading, on error or if the profile is invalid |
| Profile rows | `firstName`, `lastName`, `email` verbatim; blank values render "Not available" |
| Phone | `phoneE164` verbatim (no country code is ever added); `null` shows "Not available" |
| Badge | `phoneVerified === true` shows **Verified**; `false` shows **Not Verified**; no badge without a phone. The app never sets this flag |

### Navigating between screens

Zero new requests: tabs, details and the notifications screen all read the cache. Verified by `profileSharesDashboardCache.test.tsx` and the screen tests (the service is called once).

---

## 3. Refresh and invalidation

| Trigger | What happens |
|---|---|
| **Hourly timer** | While a screen is subscribed and the app is in the foreground, the data is refetched every hour. The timer pauses in the background. |
| **Pull-to-refresh / Retry** | One immediate refetch, regardless of staleness. |
| **Returning to the foreground** | Stale data is refetched. Separately, `AuthProvider` re-checks `GET /auth/me` (at most every 30 s) so a suspension or expiry is noticed. |
| **Midnight in `statistics.timezone`** | `useReportingDateInvalidation` (mounted once in the student area) schedules `invalidateQueries(['student-dashboard'])` for the next midnight in the **server-reported** zone (DST-aware, built on `Intl.DateTimeFormat#formatToParts`, which does not depend on a locale layout). Timers do not run while the app is suspended, so on every return to the foreground it also compares today's date in that zone with the cached `data.date` and invalidates immediately on a mismatch. |
| **Process killed, app reopened** | Empty cache; the first screen causes one request (plus `/auth/me` to restore the student id). |

### Logout, identity change and session errors

`AuthProvider` owns the clean-up through one helper that **cancels in-flight queries and removes every `['student-dashboard', *]` entry** (a prefix match):

```ts
void queryClient.cancelQueries({ queryKey: [STUDENT_DASHBOARD_KEY] })
queryClient.removeQueries({ queryKey: [STUDENT_DASHBOARD_KEY] })
```

It runs on sign-out, when the session ends or is rejected (401), when a session check fails, and when a re-check finds a **different** Cognito user. Cancelling first means a request still in flight when the student signs out cannot repopulate the cache. Isolation therefore has two layers: the key is scoped per `studentId`, and the whole prefix is removed whenever the identity changes or ends. Tests: `AuthProvider.test.tsx`, `useStudentDashboard.test.tsx`, `profileSharesDashboardCache.test.tsx`.

### New applications created while a cache entry is fresh

The app does not know until the next refresh. There is no push channel; the only automatic refresh is the hourly interval, and a student can pull to refresh at any time.

---

## 4. Applications list: search and pagination

The backend returns every page inline under `data.pages`. `src/features/applications/listing.ts`:

1. `flattenApplications(data)`: sort the page keys numerically and concatenate into one ordered list (the server already orders newest first).
2. `filterApplications(list, query)`: case-insensitive match on **company name or job title** across **all** pages, not just the visible one.
3. `paginate(filtered, pageNum, data.pageSize)`: re-paginates the **filtered** list locally, so Prev / Next walks the search result.
4. `findApplication(data, id)` scans all pages for the details screen; `parseApplicationId` accepts only a positive integer (anything else is "not found").

No page change or search triggers a network request. Searching resets to page 1, and the page is clamped if the filtered list shrinks. The endpoint only returns today's rows, so there is no cross-day search.

---

## 5. Data source: the real backend only

There is no mock or sample-data mode and no switch for one. The removed variables (`STUDENT_API_MODE`, `DEV_STUDENT_ID`, …) make the build fail if set. Which backend is used is decided by the build's environment, never at runtime. Authentication is the Cognito Bearer **access** token in every environment.

An API failure never produces placeholder data: `studentHttpGet` throws, the query flips to `isError`, the screen shows the error card. Test fixtures live under `tests/` and are not imported by app code (`verify:source` enforces it).

Tests do not call a backend: `studentService` is mocked at the module boundary for screen tests, and the HTTP wrapper and account API are tested with injected `fetch` fakes.

---

## 6. Scenarios: does it call the API?

| # | Scenario | New dashboard request? |
|---|---|---|
| 1 | First entry to the student area (cache empty) | **Yes, 1** |
| 2 | Home, Applications, Profile, Home again within the hour | No |
| 3 | Prev / Next or search on Applications | No |
| 4 | Open an application's details | No |
| 5 | Pull to refresh, or tap Retry | **Yes, 1** |
| 6 | Kill the app and reopen | **Yes, 1** (plus `/auth/me`) |
| 7 | App open across midnight (reporting zone) | **Yes, 1** (invalidated and refetched) |
| 8 | Phone asleep past midnight, then the app returns | **Yes, 1** (date mismatch detected on return) |
| 9 | Foreground return after more than an hour | **Yes, 1** (stale) |
| 10 | Foreground return within the hour | No (but `/auth/me` is re-checked after 30 s) |
| 11 | Sign out, then sign in as the same student | **Yes, 1** (cache was removed) |
| 12 | Student A signs out, student B signs in on the same device | **Yes, 1** for B; A's data is never shown |
| 13 | API returns 503 or the network fails | One failing call plus at most one retry (never for 4xx); error card with Retry |
| 14 | Signed out or no access token | No request is made (`NO_SESSION`) |
| 15 | Offline | Queries pause; reconnecting refetches stale data |
| 16 | Account not yet identified (no `studentId`) | No (`enabled: false`) |

### Not implemented

- No `persistQueryClient`: the cache does not survive process death (deliberate).
- No push or live updates for new applications.
- No optimistic updates; no cross-day history.
