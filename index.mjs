import {
  DestroyRef, inject, InjectionToken, makeEnvironmentProviders, provideAppInitializer, signal,
} from "@angular/core";
import { RedirectCommand, Router } from "@angular/router";

const STORE = new InjectionToken("authika.store");
const LANDING = new InjectionToken("authika.landing");

/** Session state as a read-only signal, with the store's actions. */
export class SessionService {
  constructor(store, destroyRef) {
    const state = signal(store.state);
    destroyRef.onDestroy(store.subscribe(() => state.set(store.state)));
    this.state = state.asReadonly();
    this.login = store.login;
    this.logout = store.logout;
    this.check = store.check;
    this.tokenFor = store.tokenFor;
  }
}

/** Register one store for the application and finish a pending callback at startup. */
export function provideAuthika(store) {
  return makeEnvironmentProviders([
    { provide: STORE, useValue: store },
    { provide: LANDING, useFactory: () => ({ opened: false }) },
    { provide: SessionService, useFactory: () => new SessionService(inject(STORE), inject(DestroyRef)) },
    // Do not hold up rendering. The guards wait for the result.
    provideAppInitializer(() => { store.start(); }),
  ]);
}

/** Admit visitors with a session and start a login for the others. */
export const sessionGuard = (route, state) => inject(STORE).guard(state.url);

/** Guard of the callback route. Opens the return path once or shows the route's page. */
export const callbackGuard = async (route, state) => {
  const [store, router, landing] = [inject(STORE), inject(Router), inject(LANDING)];
  const returnPath = await store.start();
  const open = path => new RedirectCommand(router.parseUrl(path), { replaceUrl: true });
  // The address may already be clean, because startup runs before the router.
  if (!landing.opened && returnPath !== undefined && store.state.status === "authenticated") {
    landing.opened = true;
    return open(returnPath);
  }
  // The router would otherwise write the code back into the address.
  return state.url === "/callback" || open("/callback");
};

/** Attach the bearer to requests for the issuer that granted it, and to no others. */
export const sessionInterceptor = (request, next) => {
  const token = request.headers.has("Authorization") ? undefined : inject(STORE).tokenFor(request.url);
  if (!token) return next(request);
  return next(request.clone({
    setHeaders: { Authorization: "Bearer " + token },
    // Another realm shares this origin, so a followed redirect would keep the header.
    redirect: "error",
    cache: "no-store",
  }));
};
