import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError, explain } from "../src/api/client";
import { blankDesign } from "../src/model/blank";

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Array<{ status: number; body?: unknown; headers?: Record<string, string> }>) {
  const calls: Call[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses.shift() ?? { status: 500 };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  });
  return { f: f as unknown as typeof fetch, calls };
}

const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name];

describe("client de l'API", () => {
  it("envoie le jeton, sans cookie", async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: [] }]);
    const api = new ApiClient("http://api.test", async () => "wm_abc", f);
    await api.orgs();
    expect(calls[0].url).toBe("http://api.test/v1/orgs");
    expect(header(calls[0], "Authorization")).toBe("Bearer wm_abc");
    expect(calls[0].init.credentials).toBe("omit");
    expect(calls[0].init.redirect).toBe("error");
  });

  it("premier enregistrement sans If-Match, puis avec la révision", async () => {
    const saved = { project_id: "p", revision: 1, updated_at: "" };
    const { f, calls } = fakeFetch([
      { status: 201, body: saved },
      { status: 200, body: { ...saved, revision: 2 } },
    ]);
    const api = new ApiClient("http://api.test", async () => "t", f);
    expect((await api.saveDesign("p", blankDesign(), null)).revision).toBe(1);
    expect(header(calls[0], "If-Match")).toBeUndefined();
    expect(header(calls[0], "Content-Type")).toBe("application/json");
    expect(JSON.parse(String(calls[0].init.body)).version).toBe("0.2");
    await api.saveDesign("p", blankDesign(), 1);
    expect(header(calls[1], "If-Match")).toBe('"1"');
    expect(calls[1].init.method).toBe("PUT");
  });

  it("enregistre le code écrit à la main avec la révision du design, et relit ce qui a la bonne forme", async () => {
    const code = { flutter: { "lib/a.dart": { base: "a", mine: "b", screenId: "home" } } };
    const { f, calls } = fakeFetch([{ status: 204 }, { status: 200, body: { code: { flutter: { ...code.flutter, "lib/b.dart": { base: 3 } } } } }]);
    const api = new ApiClient("http://api.test", async () => "t", f);
    await api.saveCode("p", code, 4);
    expect(calls[0].url).toBe("http://api.test/v1/projects/p/code");
    expect(header(calls[0], "If-Match")).toBe('"4"');
    expect(JSON.parse(String(calls[0].init.body))).toEqual(code);
    expect(await api.getCode("p")).toEqual(code);
  });

  it("rend le conflit de révision avec la révision actuelle", async () => {
    const { f } = fakeFetch([{ status: 412, body: { error: { code: "revision_conflict", message: "changé", current_revision: 7 } } }]);
    const api = new ApiClient("http://api.test", async () => "t", f);
    const e = await api.saveDesign("p", blankDesign(), 3).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 412, code: "revision_conflict", currentRevision: 7 });
    expect(explain(e)).toMatch(/pendant que vous le modifiiez/);
  });

  it("rend les problèmes d'un design refusé", async () => {
    const issues = [{ path: "screens[0].id", code: "invalid_value", message: "id invalide" }];
    const { f } = fakeFetch([{ status: 422, body: { error: { code: "invalid_design", message: "refusé", issues } } }]);
    const e = await new ApiClient("http://api.test", async () => "t", f).saveDesign("p", blankDesign(), null).catch((x) => x);
    expect(e.issues).toEqual(issues);
  });

  it("un projet sans design renvoie null", async () => {
    const { f } = fakeFetch([{ status: 404, body: { error: { code: "no_design", message: "pas de design" } } }]);
    expect(await new ApiClient("http://api.test", async () => "t", f).getDesign("p")).toBeNull();
  });

  it("explique la limite de débit et les pannes réseau", async () => {
    const { f } = fakeFetch([{ status: 429, body: { error: { code: "rate_limited", message: "trop" } }, headers: { "Retry-After": "12" } }]);
    const e = await new ApiClient("http://api.test", async () => "t", f).me().catch((x) => x);
    expect(e.retryAfter).toBe(12);
    expect(explain(e)).toContain("12 secondes");
    const down = new ApiClient("http://api.test", async () => "t", (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch);
    const n = await down.me().catch((x) => x);
    expect(n.code).toBe("network");
  });

  it("protège les identifiants dans les adresses", async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: { items: [], next: null } }]);
    await new ApiClient("http://api.test", async () => null, f).projects("../../me");
    expect(calls[0].url).toBe("http://api.test/v1/orgs/..%2F..%2Fme/projects?limit=100");
    expect(header(calls[0], "Authorization")).toBeUndefined();
  });
});
