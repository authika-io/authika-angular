// Compile only.
import { provideHttpClient, withFetch, withInterceptors } from "@angular/common/http";
import { inject, type ApplicationConfig } from "@angular/core";
import { provideRouter } from "@angular/router";
import type { SessionStore } from "@authika/js/store";
import { callbackGuard, provideAuthika, sessionGuard, sessionInterceptor, SessionService } from "@authika/angular";

declare const store: SessionStore;
export const config: ApplicationConfig = { providers: [
  provideAuthika(store),
  provideHttpClient(withFetch(), withInterceptors([sessionInterceptor])),
  provideRouter([
    { path: "reports", children: [], canActivate: [sessionGuard] },
    { path: "callback", children: [], canActivate: [callbackGuard] },
  ]),
] };
const session = inject(SessionService);
const subject: string | undefined = session.state().subject;
void subject;
// @ts-expect-error The signal is read-only.
session.state.set(session.state());
