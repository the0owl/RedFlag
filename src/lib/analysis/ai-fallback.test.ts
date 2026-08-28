import { describe, it, expect, vi, afterEach } from "vitest";
import { analyzeOnce, pickLegalUrl, type AiConfig } from "./ai";
import { runWithAiFallbackSignal } from "./fallback-signal";

const BASE: AiConfig = {
  baseUrl: "https://api.example.com/v1",
  model: "primary-model",
  apiKey: "k",
};

const VALID = JSON.stringify({
  toxicity_score: 40,
  summary: "A summary of the document under test.",
  findings: [],
});

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** Model name each call was made with, in order. */function modelsFrom(fetchMock: FetchMock): string[] {
  return fetchMock.mock.calls.map((call) => bodyOf(call[1]).model);
}

function bodyOf(init: RequestInit): { model: string } {
  return JSON.parse(String(init.body));
}

function stubFetch(...responses: Array<Response | Error>) {
  const mock = vi.fn(async (_url: string, _init: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra fetch");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

type FetchMock = ReturnType<typeof stubFetch>;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("analyzeOnce model fallback", () => {
  it("never calls the secondary model when the primary succeeds", async () => {
    const f = stubFetch(reply(VALID));
    const res = await analyzeOnce(
      { ...BASE, fallbackModel: "backup-model" },
      "doc",
      "en",
    );
    expect(res.toxicity_score).toBe(40);
    expect(modelsFrom(f)).toEqual(["primary-model"]);
  });

  it("retries with the secondary model on a provider error", async () => {
    const f = stubFetch(
      new Response("nope", { status: 503 }),
      reply(VALID),
    );
    const res = await analyzeOnce(
      { ...BASE, fallbackModel: "backup-model" },
      "doc",
      "en",
    );
    expect(res.toxicity_score).toBe(40);
    expect(modelsFrom(f)).toEqual(["primary-model", "backup-model"]);
  });

  it("retries with the secondary model on a network failure", async () => {
    const f = stubFetch(new Error("ECONNRESET"), reply(VALID));
    await analyzeOnce({ ...BASE, fallbackModel: "backup-model" }, "doc", "en");
    expect(modelsFrom(f)).toEqual(["primary-model", "backup-model"]);
  });

  it("treats unusable output from the primary as a failure", async () => {
    const f = stubFetch(reply("I'm afraid I can't help with that."), reply(VALID));
    const res = await analyzeOnce(
      { ...BASE, fallbackModel: "backup-model" },
      "doc",
      "en",
    );
    expect(res.toxicity_score).toBe(40);
    expect(modelsFrom(f)).toEqual(["primary-model", "backup-model"]);
  });

  it("sends the identical request body apart from the model name", async () => {
    const f = stubFetch(new Response("", { status: 500 }), reply(VALID));
    await analyzeOnce({ ...BASE, fallbackModel: "backup-model" }, "doc", "en");
    const [first, second] = f.mock.calls.map((c) => bodyOf(c[1]));
    expect({ ...first, model: null }).toEqual({ ...second, model: null });
  });

  it("propagates the error when no secondary is configured", async () => {
    const f = stubFetch(new Response("", { status: 500 }));
    await expect(analyzeOnce(BASE, "doc", "en")).rejects.toThrow(
      "ai_failed_500",
    );
    expect(modelsFrom(f)).toEqual(["primary-model"]);
  });

  it("does not retry when the secondary matches the primary", async () => {
    const f = stubFetch(new Response("", { status: 500 }));
    await expect(
      analyzeOnce({ ...BASE, fallbackModel: "primary-model" }, "doc", "en"),
    ).rejects.toThrow("ai_failed_500");
    expect(modelsFrom(f)).toEqual(["primary-model"]);
  });

  it("surfaces the secondary model's error when both fail", async () => {
    stubFetch(
      new Response("", { status: 500 }),
      new Response("", { status: 429 }),
    );
    await expect(
      analyzeOnce({ ...BASE, fallbackModel: "backup-model" }, "doc", "en"),
    ).rejects.toThrow("ai_failed_429");
  });
});

describe("fallback signal", () => {
  it("fires once before the secondary attempt", async () => {
    stubFetch(new Response("", { status: 500 }), reply(VALID));
    const sink = vi.fn();
    await runWithAiFallbackSignal(sink, () =>
      analyzeOnce({ ...BASE, fallbackModel: "backup-model" }, "doc", "en"),
    );
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the primary model works", async () => {
    stubFetch(reply(VALID));
    const sink = vi.fn();
    await runWithAiFallbackSignal(sink, () =>
      analyzeOnce({ ...BASE, fallbackModel: "backup-model" }, "doc", "en"),
    );
    expect(sink).not.toHaveBeenCalled();
  });

  it("collapses several fallbacks in one scan into one event", async () => {
    stubFetch(
      new Response("", { status: 500 }),
      reply(VALID),
      new Response("", { status: 500 }),
      reply(VALID),
    );
    const sink = vi.fn();
    const config = { ...BASE, fallbackModel: "backup-model" };
    await runWithAiFallbackSignal(sink, async () => {
      await analyzeOnce(config, "doc", "en");
      await analyzeOnce(config, "doc", "en");
    });
    expect(sink).toHaveBeenCalledTimes(1);
  });
});

describe("pickLegalUrl model fallback", () => {
  const candidates = [{ url: "https://example.com/terms", text: "Terms" }];

  it("retries with the secondary model on a provider error", async () => {
    const f = stubFetch(
      new Response("", { status: 500 }),
      reply(JSON.stringify({ url: "https://example.com/terms" })),
    );
    const picked = await pickLegalUrl(
      { ...BASE, fallbackModel: "backup-model" },
      candidates,
    );
    expect(picked).toBe("https://example.com/terms");
    expect(modelsFrom(f)).toEqual(["primary-model", "backup-model"]);
  });

  it("treats an abstention as an answer, not a failure", async () => {
    const f = stubFetch(reply(JSON.stringify({ url: "" })));
    const picked = await pickLegalUrl(
      { ...BASE, fallbackModel: "backup-model" },
      candidates,
    );
    expect(picked).toBeNull();
    expect(modelsFrom(f)).toEqual(["primary-model"]);
  });
});
