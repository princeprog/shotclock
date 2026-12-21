# Shotclock web

## Authentication setup

Copy `.env.example` to `.env.local`. Set `APP_ORIGIN` to the exact public origin of the web app and `AUTH_API_URL` to the NestJS API origin. Use HTTPS for both in production and configure the API's `FRONTEND_URL` to the same public web origin. Start the API on port 3001 and the web app with `pnpm dev` on port 3000 in local development. See the API README for database, SMTP, signing-secret, and migration setup.

Set `ACCESS_REQUEST_EMAIL` to the public mailbox for access requests and account support. The organizer app reads this server setting at request time. If it is blank or invalid, the app gives invitation instructions without opening a mail client.

Account creation requires an invitation. Old `/register` bookmarks redirect to sign-in. Onboarding, ownership transfer and existing scorekeeper links use `/invitations/accept#token=…`. Open the link in the tab where you intend to sign in. New users enter a name and password. The API verifies the invited email and accepts the invitation atomically, then the web app signs in through its login gateway. If login fails, sign in normally. Existing users must sign in with the verified invited email and explicitly accept.

Owners can rename active organizations from **Manage organizations** in the sidebar. Contact support to transfer ownership before deleting an owner account. If access changes during scoring, unsent plays remain on the device. Once access returns, reopen the game on that device to verify the assignment and resume syncing.

Verification and password-reset links carry their one-time token in the URL fragment, which is not sent to the web server. Authentication cookies are host-only and HTTP-only; in production they require HTTPS. The web app's server must be able to reach the API.

By default the API rate-limits the gateway's shared peer address. For individual client limits, configure the API's trusted gateway addresses and shared secret, and configure the web app's matching `AUTH_GATEWAY_SECRET` and `AUTH_TRUSTED_CLIENT_IP_HEADER`. Enable this only when a trusted ingress strips incoming copies of that header, writes exactly one verified client IP, and prevents direct access that bypasses the ingress. Otherwise leave both unset and size the aggregate limit with independent ingress abuse controls. See the API README for details.

Run the focused gateway and access tests with `node --test tests/auth-security.test.ts tests/auth-gateway.test.mjs tests/access-transition.test.mjs tests/organization-selection.test.ts tests/pending-invitation.test.ts tests/live-outbox.test.ts`. These use isolated test data and require no running app.

## Frontend state

TanStack Query manages client-side server state, and Redux Toolkit manages shared mutable client UI state. `components/app-providers.tsx` supplies both providers. The session-restore status check uses TanStack Query without caching credentials or retrying requests; Redux currently controls the dashboard sidebar. Sign-in and sign-out clear the query cache and reset shared UI state. Passwords and tokens must not be placed in Redux or query/mutation caches.

Run focused state checks with `node --test tests/client-state.test.ts tests/client-session.test.ts`.

## Security

- Every page response carries a per-request nonce Content-Security-Policy from `proxy.ts`; `next.config.mjs` adds nosniff, frame denial, a strict referrer policy, a permissions policy and, in production, HSTS. Scripts without the nonce are blocked.
- New package versions install only after they are a day old (`minimumReleaseAge`), except Next.js security releases.
- CI fails on high or critical `pnpm audit` findings; CodeQL, gitleaks and Dependabot run on GitHub.

### Production checklist

- Serve over HTTPS with `APP_ORIGIN` and `AUTH_API_URL` set to HTTPS origins.
- Configure `AUTH_GATEWAY_SECRET` and `AUTH_TRUSTED_CLIENT_IP_HEADER` behind an ingress that writes one verified client IP, and the matching API settings, so rate limits apply per client.
- Keep the API reachable only from the web app's network.

## Help Center and support contact

`/help` lists the guides and searches them in the browser. `/help/[slug]` shows one guide. Both are readable without signing in, so officials can prepare from an invitation, and both carry `noindex`. The content is typed data in `lib/help-articles.ts`, rendered by `components/help-content.tsx`. Text in `**bold**` names an on-screen label and must match it exactly. Update a guide in the same change as the workflow it describes. `tests/help.test.ts` checks unique addresses, balanced labels, links to existing pages and contextual help for every organizer and console page.

Every workspace page has a **Help** menu in the header. It opens help for the current page (`lib/help.ts` `helpForPath`) or the Help Center in a new tab, so unsaved work stays in place, and lists the support contact. The Scorekeeping list links to the scorekeeper guide.

Set `SUPPORT_EMAIL`, `SUPPORT_PHONE` and `SUPPORT_HOURS` to show a support contact in the Help Center, Help menu, game consoles and error pages. The email falls back to `ACCESS_REQUEST_EMAIL`. Invalid values are ignored: a single address, a phone number of 7 to 15 digits, and hours up to 80 characters without markup.

## Feedback

Signed-in users send problems, suggestions and questions from **Help → Send feedback** on workspace pages, **Help → Report a problem** in the scorekeeper and clock consoles, or `/feedback`. Officials without organization access can use all three, and terms acceptance is not required. The dialog keeps a dismissed draft until it is sent. `/feedback` lists the user's feedback with replies and public status changes, and accepts follow-up details until an item is closed. Reply emails link to `/feedback#your-feedback`. `?from=` (a local path) and `?ref=` (an error reference) prefill the context, for example from error pages.

The browser calls only `/api/support/feedback`, `/api/support/feedback?page=` and `/api/support/feedback/:id/comments`. `lib/support-gateway.ts` checks the origin, the `X-Requested-With` header and the current account before forwarding, validates the body against the API contract (`lib/feedback.ts`), caps it at 24 KB and strips credentials from responses. Unless the user unticks it, the form attaches the page path (never a query or fragment), browser, viewport, connection state, an error reference and `NEXT_PUBLIC_SHOTCLOCK_RELEASE` when set. Required fields use native validation, and `lib/use-user-invalid.ts` mirrors `:user-invalid` in `aria-invalid` and `aria-describedby`, announcing errors through one polite live region.

Run `node --test tests/support-gateway.test.ts tests/feedback.test.ts` for the gateway and validation tests.

## Page error reports

`app/error.tsx` and `app/global-error.tsx` report the failure once through `POST /api/support/errors` (`lib/page-error.ts`): the error name, message (up to 1,000 characters), page path and stack, without query strings. The API removes contact details and tokens, groups repeats and returns an `ERR-XXXXXXXX` reference shown on the page, which Super Admin can look up. Reporting is best effort. It needs a signed-in session, never refreshes or redirects, and falls back to the Next.js digest. **Report this problem** opens `/feedback` with the page and reference filled in.
