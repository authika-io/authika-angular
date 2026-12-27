import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { arrive, issuer, secret, setup, until, visit } from "./fixture.mjs";
await import("@angular/compiler");
const { Component, inject } = await import("@angular/core");
const { TestBed } = await import("@angular/core/testing");
const { BrowserTestingModule, platformBrowserTesting } = await import("@angular/platform-browser/testing");
const { BrowserPlatformLocation, PlatformLocation } = await import("@angular/common");
const { HttpClient, provideHttpClient, withFetch, withInterceptors } = await import("@angular/common/http");
const { HttpTestingController, provideHttpClientTesting } = await import("@angular/common/http/testing");
const { provideRouter, Router, RouterOutlet } = await import("@angular/router");
const { firstValueFrom } = await import("rxjs");
const { callbackGuard, provideAuthika, sessionGuard, sessionInterceptor, SessionService } = await import("./index.mjs");

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
beforeEach(() => TestBed.resetTestingModule());

function page(name) {
  class Page { session = inject(SessionService); }
  return Component({ selector: "p-" + name, template: `${name} {{ session.state().status }}` })(Page) ?? Page;
}
class Root {}
const App = Component({ selector: "app-root", template: "<router-outlet />", imports: [RouterOutlet] })(Root) ?? Root;

async function mount(store) {
  TestBed.configureTestingModule({ providers: [
    provideAuthika(store),
    // Angular's test setup replaces the address bar. Use the real history.
    { provide: PlatformLocation, useClass: BrowserPlatformLocation },
    provideRouter([
      { path: "", pathMatch: "full", component: page("home") },
      { path: "reports", component: page("reports"), canActivate: [sessionGuard] },
      { path: "callback", component: page("callback"), canActivate: [callbackGuard] },
    ]),
  ] });
  const view = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  router.initialNavigation();
  const text = () => {
    view.detectChanges();
    return view.nativeElement.textContent.trim();
  };
  return { router, text, session: TestBed.inject(SessionService) };
}

test("the callback signs in once and returns to the guarded route", async () => {
  const demo = setup();
  await arrive(demo, "/reports?tab=1");
  const { router, text, session } = await mount(demo.store);
  await until(() => text() === "reports authenticated");
  assert.equal(router.url, "/reports?tab=1");
  assert.equal(session.state().subject, "alice");
  assert.equal(session.state.set, undefined);
  assert.deepEqual(demo.calls, ["authorization_code"]);
});

test("a guarded route starts one login and stays closed", async () => {
  const demo = setup();
  visit("/reports?tab=2");
  const { text } = await mount(demo.store);
  await until(() => demo.redirects.length === 1);
  assert.equal(text(), "");
  assert.match([...demo.values.values()][0], /"returnPath":"\/reports\?tab=2"/);
});

test("a rejected callback shows the error page without the code or a redirect loop", async () => {
  const demo = setup();
  await arrive(demo, "/reports", { state: "wrong" });
  const { router, text } = await mount(demo.store);
  await until(() => text() === "callback error");
  assert.equal(router.url, "/callback");
  assert.ok(!location.href.includes("private-code"));
  await router.navigateByUrl("/reports");
  assert.equal(router.url, "/callback");
  assert.deepEqual([demo.calls, demo.redirects], [[], []]);
});

test("a reload starts anonymous and logout closes guarded routes at once", async () => {
  const demo = setup();
  await arrive(demo, "/");
  const first = await mount(demo.store);
  await until(() => first.text() === "home authenticated");
  const pending = first.session.logout();
  assert.equal(first.text(), "home anonymous");
  await pending;
  await first.router.navigateByUrl("/reports");
  assert.equal(first.router.url, "/");

  TestBed.resetTestingModule();
  const reloaded = setup({ storage: demo.values });
  visit("/");
  const { text } = await mount(reloaded.store);
  await until(() => text() === "home anonymous");
  assert.deepEqual(reloaded.calls, []);
});

async function signedIn(...features) {
  const demo = setup();
  await arrive(demo, "/");
  await demo.store.start();
  TestBed.configureTestingModule({ providers: [
    provideAuthika(demo.store), provideHttpClient(withInterceptors([sessionInterceptor]), ...features),
  ] });
  return demo;
}

test("the interceptor forwards the token to its issuer only", async () => {
  const demo = await signedIn();
  TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
  const http = TestBed.inject(HttpClient);
  const backend = TestBed.inject(HttpTestingController);
  const sent = (url, options) => {
    http.get(url, options).subscribe();
    const { request } = backend.expectOne(() => true);
    return request;
  };
  const own = sent(issuer + "/userinfo");
  assert.equal(own.headers.get("Authorization"), "Bearer " + secret);
  assert.equal(own.redirect, "error");
  assert.equal(own.cache, "no-store");
  for (const url of ["http://127.0.0.1:8081/west/userinfo", issuer + "/../west/userinfo", issuer + "x/userinfo",
    "http://127.0.0.1:8081@evil.example/east/x", "https://evil.example/?u=" + issuer + "/", "/east/userinfo"]) {
    const foreign = sent(url);
    assert.equal(foreign.headers.has("Authorization"), false, url);
    assert.notEqual(foreign.redirect, "error");
  }
  const explicit = sent(issuer + "/userinfo", { headers: { Authorization: "Basic caller" } });
  assert.equal(explicit.headers.get("Authorization"), "Basic caller");
  await demo.store.logout();
  assert.equal(sent(issuer + "/userinfo").headers.has("Authorization"), false);
  backend.verify();
});

test("a redirect cannot carry the token to another realm", async () => {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push([request.url, request.headers.authorization]);
    response.writeHead(302, { location: "/west/userinfo", "access-control-allow-origin": "*" }).end();
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(8081, "127.0.0.1", resolve));
  try {
    await signedIn(withFetch());
    await assert.rejects(firstValueFrom(TestBed.inject(HttpClient).get(issuer + "/userinfo")), { status: 0 });
    assert.deepEqual(seen, [["/east/userinfo", "Bearer " + secret]]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("denial and outage reach the caller without ending the session", async () => {
  const demo = await signedIn();
  TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
  const backend = TestBed.inject(HttpTestingController);
  for (const status of [401, 503]) {
    const result = firstValueFrom(TestBed.inject(HttpClient).get(issuer + "/userinfo"));
    backend.expectOne(() => true).flush("", { status, statusText: "x" });
    await assert.rejects(result, error => error.status === status && !JSON.stringify(error).includes(secret));
  }
  assert.equal(demo.store.state.status, "authenticated");
});
