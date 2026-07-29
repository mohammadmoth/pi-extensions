import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { refreshChatGptUsage, resetChatGptUsage } from "../chatgptUsage.ts";
import { editors } from "../editorRegistry.ts";
import { state } from "../state.ts";

const originalFetch = globalThis.fetch;

function model(provider = "openai-codex") {
  return { provider, id: "gpt-5.6-sol", api: "openai-codex-responses" };
}

function context(options: {
  provider?: string;
  auth?: { ok: boolean; apiKey?: string };
  getAuth?: () => Promise<unknown>;
} = {}) {
  const selectedModel = model(options.provider);
  return {
    model: selectedModel,
    modelRegistry: {
      getApiKeyAndHeaders:
        options.getAuth ??
        (async () => options.auth ?? { ok: true, apiKey: "token" }),
    },
  } as any;
}

function okResponse(data: unknown) {
  return { ok: true, json: async () => data } as Response;
}

function fixture(primary = 10, secondary = 20) {
  return {
    rate_limit: {
      primary_window: {
        used_percent: primary,
        limit_window_seconds: 18_000,
      },
      secondary_window: {
        used_percent: secondary,
        limit_window_seconds: 604_800,
      },
    },
  };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  editors.clear();
  resetChatGptUsage();
  state.codexUsageWindows = undefined;
  state.chatGptUsageProvider = undefined;
});

test("successful authenticated refresh stores both windows and notifies", async () => {
  let requests = 0;
  let renders = 0;
  editors.add({ requestRender: () => renders++ });
  const payload = Buffer.from(
    JSON.stringify({
      "https://api.openai.com/auth": { chatgpt_account_id: "account-1" },
    }),
  ).toString("base64url");

  globalThis.fetch = (async (_url, init) => {
    requests++;
    assert.equal((init?.headers as Record<string, string>).Authorization.startsWith("Bearer "), true);
    assert.equal((init?.headers as Record<string, string>)["chatgpt-account-id"], "account-1");
    assert.ok(init?.signal);
    return okResponse(fixture());
  }) as typeof fetch;

  await refreshChatGptUsage(context({ auth: { ok: true, apiKey: `x.${payload}.x` } }), {
    force: true,
  });

  assert.equal(requests, 1);
  assert.deepEqual(state.codexUsageWindows, [
    { usedPercent: 10, windowSeconds: 18_000 },
    { usedPercent: 20, windowSeconds: 604_800 },
  ]);
  assert.ok(renders >= 1);
});

test("auth, HTTP, malformed schema, invalid JSON, and network failures clear stale data", async (t) => {
  const stale = [{ usedPercent: 99, windowSeconds: 18_000 }];

  await t.test("missing auth", async () => {
    state.codexUsageWindows = stale;
    await refreshChatGptUsage(context({ auth: { ok: false } }), { force: true });
    assert.equal(state.codexUsageWindows, undefined);
  });

  for (const status of [401, 403, 429, 500]) {
    await t.test(`HTTP ${status}`, async () => {
      state.codexUsageWindows = stale;
      globalThis.fetch = (async () => ({ ok: false, status })) as unknown as typeof fetch;
      await refreshChatGptUsage(context(), { force: true });
      assert.equal(state.codexUsageWindows, undefined);
    });
  }

  await t.test("malformed schema", async () => {
    state.codexUsageWindows = stale;
    globalThis.fetch = (async () => okResponse({ rate_limit: null })) as typeof fetch;
    await refreshChatGptUsage(context(), { force: true });
    assert.deepEqual(state.codexUsageWindows, []);
  });

  await t.test("invalid JSON", async () => {
    state.codexUsageWindows = stale;
    globalThis.fetch = (async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError("invalid JSON");
      },
    })) as unknown as typeof fetch;
    await refreshChatGptUsage(context(), { force: true });
    assert.equal(state.codexUsageWindows, undefined);
  });

  for (const name of ["network", "TimeoutError"]) {
    await t.test(name, async () => {
      state.codexUsageWindows = stale;
      globalThis.fetch = (async () => {
        const error = new Error(name);
        error.name = name;
        throw error;
      }) as typeof fetch;
      await refreshChatGptUsage(context(), { force: true });
      assert.equal(state.codexUsageWindows, undefined);
    });
  }
});

test("non-Codex transition clears state, avoids fetch, and invalidates an older request", async () => {
  let resolveFetch!: (response: Response) => void;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return await new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
  }) as typeof fetch;

  const pending = refreshChatGptUsage(context(), { force: true });
  await Promise.resolve();
  await refreshChatGptUsage(context({ provider: "anthropic" }), { force: true });
  assert.equal(state.codexUsageWindows, undefined);
  assert.equal(state.chatGptUsageProvider, undefined);

  resolveFetch(okResponse(fixture(70, 80)));
  await pending;
  assert.equal(requests, 1);
  assert.equal(state.codexUsageWindows, undefined);
});

test("a later forced request wins when responses resolve out of order", async () => {
  const resolvers: Array<(response: Response) => void> = [];
  globalThis.fetch = (async () =>
    await new Promise<Response>((resolve) => resolvers.push(resolve))) as typeof fetch;

  const ctx = context();
  const earlier = refreshChatGptUsage(ctx, { force: true });
  await Promise.resolve();
  const later = refreshChatGptUsage(ctx, { force: true });
  await Promise.resolve();

  resolvers[1](okResponse(fixture(30, 40)));
  await later;
  resolvers[0](okResponse(fixture(90, 95)));
  await earlier;

  assert.deepEqual(
    state.codexUsageWindows?.map((window) => window.usedPercent),
    [30, 40],
  );
});

test("a stale request cannot assign after delayed JSON parsing", async () => {
  let releaseJson!: (data: unknown) => void;
  let signalJsonStarted!: () => void;
  const jsonStarted = new Promise<void>((resolve) => {
    signalJsonStarted = resolve;
  });
  let request = 0;
  globalThis.fetch = (async () => {
    request++;
    if (request === 1) {
      return {
        ok: true,
        json: async () => {
          signalJsonStarted();
          return await new Promise<unknown>((resolve) => {
            releaseJson = resolve;
          });
        },
      } as Response;
    }
    return okResponse(fixture(30, 40));
  }) as typeof fetch;

  const ctx = context();
  const earlier = refreshChatGptUsage(ctx, { force: true });
  await jsonStarted;
  await refreshChatGptUsage(ctx, { force: true });
  releaseJson(fixture(90, 95));
  await earlier;

  assert.deepEqual(
    state.codexUsageWindows?.map((window) => window.usedPercent),
    [30, 40],
  );
});

test("reset invalidates an in-flight request during JSON parsing", async () => {
  let releaseJson!: (data: unknown) => void;
  let signalJsonStarted!: () => void;
  const jsonStarted = new Promise<void>((resolve) => {
    signalJsonStarted = resolve;
  });
  globalThis.fetch = (async () => ({
    ok: true,
    json: async () => {
      signalJsonStarted();
      return await new Promise<unknown>((resolve) => {
        releaseJson = resolve;
      });
    },
  })) as unknown as typeof fetch;

  const pending = refreshChatGptUsage(context(), { force: true });
  await jsonStarted;
  resetChatGptUsage();
  releaseJson(fixture());
  await pending;
  assert.equal(state.codexUsageWindows, undefined);
});

test("reset invalidates an in-flight request", async () => {
  let resolveFetch!: (response: Response) => void;
  globalThis.fetch = (async () =>
    await new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    })) as typeof fetch;

  const pending = refreshChatGptUsage(context(), { force: true });
  await Promise.resolve();
  resetChatGptUsage();
  resolveFetch(okResponse(fixture()));
  await pending;
  assert.equal(state.codexUsageWindows, undefined);
});

test("non-forced refreshes throttle for thirty seconds while forced refreshes run", async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return okResponse(fixture());
  }) as typeof fetch;
  const ctx = context();

  await refreshChatGptUsage(ctx);
  await refreshChatGptUsage(ctx);
  assert.equal(requests, 1);

  await refreshChatGptUsage(ctx, { force: true });
  assert.equal(requests, 2);
});
