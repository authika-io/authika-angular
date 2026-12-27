# Authika for Angular

A session service, route guards and an HTTP interceptor for Angular 22
([#149](https://github.com/authika-io/authika/issues/149)).

Install the package locally with `npm install /path/to/authika-angular`. It depends
on a reviewed commit of [@authika/js](https://github.com/authika-io/authika-js),
whose guide explains the client adapters and the session store.

```js
// session.js
import { demoClient } from "@authika/js";
import { sessionStore } from "@authika/js/store";

export const store = sessionStore(demoClient({ realm: "east", exchange, verifyIdToken, userinfo, revoke }));
```

```ts
import { callbackGuard, provideAuthika, sessionGuard, sessionInterceptor } from "@authika/angular";

export const config: ApplicationConfig = { providers: [
  provideAuthika(store),
  provideHttpClient(withFetch(), withInterceptors([sessionInterceptor])),
  provideRouter([
    { path: "reports", component: Reports, canActivate: [sessionGuard] },
    { path: "callback", component: SignInFailed, canActivate: [callbackGuard] },
  ]),
] };
```

The callback route is shown only when a sign-in fails. After a success the
router opens the page that started the login.

```ts
@Component({ template: `
  @if (session.state().status === "authenticated") {
    <button (click)="session.logout()">Sign out {{ session.state().subject }}</button>
  }` })
export class Account { readonly session = inject(SessionService); }
```

`state` is a read-only signal with `status` and `subject`. The status is
`loading`, `anonymous`, `authenticated` or `error`. `logout()` ends local
access at once and rejects if the issuer did not confirm revocation.

## Token forwarding

The interceptor adds the bearer only to URLs below the issuer that granted it.
Relative URLs, other realms on the same origin, dot segments and lookalike
hosts get none. It never replaces an existing Authorization header. Responses
are not cached and redirects fail, because another realm shares the origin and
would receive the header. Only the fetch backend can refuse redirects, so keep
`withFetch()`.

## Security and limits

- Tokens stay in memory. A reload starts anonymous, and `login()` signs the
  visitor in again.
- The code leaves the address bar before the exchange. Startup is shared, so
  it is redeemed once however often the application initializes.
- Guards protect the interface only. Every API must check access itself.
- Only the two synthetic loopback realms are supported. Human security review
  is required before extending this.

Run `npm ci --ignore-scripts`, `npm test` and `npm run types`. The tests run the real framework
and store in jsdom with simulated adapters. A real browser has not been tested.
