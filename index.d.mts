import type { HttpInterceptorFn } from "@angular/common/http";
import type { EnvironmentProviders, Signal } from "@angular/core";
import type { CanActivateFn } from "@angular/router";
import type { SessionState, SessionStore } from "@authika/js/store";

export declare class SessionService implements Pick<SessionStore, "login" | "logout" | "check" | "tokenFor"> {
  private constructor();
  readonly state: Signal<SessionState>;
  readonly login: SessionStore["login"];
  readonly logout: SessionStore["logout"];
  readonly check: SessionStore["check"];
  readonly tokenFor: SessionStore["tokenFor"];
}

export declare function provideAuthika(store: SessionStore): EnvironmentProviders;
export declare const sessionGuard: CanActivateFn;
export declare const callbackGuard: CanActivateFn;
/** Use with withFetch(), because only the fetch backend can refuse redirects. */
export declare const sessionInterceptor: HttpInterceptorFn;
