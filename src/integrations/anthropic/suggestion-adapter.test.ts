import { describe, expect, it } from "vitest";
import {
  ANTHROPIC_EXTRACTION_MODEL,
  MAX_LLM_DOCUMENT_CHARS,
  createAnthropicSuggestionSource,
} from "./index";

type Captured = { url: string; headers: Headers; body: Record<string, unknown> };

function fakeAnthropic(reply: Record<string, unknown>, status = 200) {
  const captured: Captured[] = [];
  const impl: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    captured.push({
      url: request.url,
      headers: request.headers,
      body: JSON.parse(await request.text()) as Record<string, unknown>,
    });
    return new Response(JSON.stringify(reply), {
      status,
      headers: { "content-type": "application/json", "request-id": "req_test" },
    });
  };
  return { impl, captured };
}

const message = (text: string, stop_reason = "end_turn") => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: ANTHROPIC_EXTRACTION_MODEL,
  content: [{ type: "text", text }],
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 10 },
});

const request = {
  documentId: "doc-1",
  fields: ["manufacturer.name", "lastTestDate"],
  pages: [{ page: 1, text: "Manufacturer: Dongguan Yufeng Wooden Crafts Factory" }],
};

describe("Anthropic suggestion adapter (optional, ANTHROPIC_API_KEY only)", () => {
  it("sends one structured-output request with refusal fallbacks and returns parsed suggestions", async () => {
    const suggestions = [
      {
        field: "manufacturer.name",
        value: "Dongguan Yufeng Wooden Crafts Factory",
        page: 1,
        quote: "Manufacturer: Dongguan Yufeng Wooden Crafts Factory",
      },
    ];
    const { impl, captured } = fakeAnthropic(message(JSON.stringify({ suggestions })));
    const source = createAnthropicSuggestionSource({ apiKey: "test-key", fetch: impl });
    expect(await source.suggest(request)).toEqual(suggestions);

    expect(captured).toHaveLength(1);
    const sent = captured[0];
    expect(sent?.url).toContain("/v1/messages");
    expect([sent?.headers.get("x-api-key"), sent?.headers.get("authorization")]).toContainEqual(
      expect.stringMatching(/^(?:Bearer )?test-key$/),
    );
    expect(sent?.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(sent?.body.model).toBe("claude-opus-5-5");
    expect(sent?.body.fallbacks).toBe("default");
    expect(sent?.body).not.toHaveProperty("thinking");
    const format = (sent?.body.output_config as { format: { type: string; schema: unknown } })
      .format;
    expect(format.type).toBe("json_schema");
    expect(JSON.stringify(format.schema)).toContain('"enum":["manufacturer.name","lastTestDate"]');
    expect(String(sent?.body.system)).toContain("untrusted data");
  });

  it("returns no suggestions on a refusal, a truncated reply, or malformed JSON", async () => {
    for (const reply of [
      message('{"suggestions": []}', "refusal"),
      message('{"suggestions": [', "max_tokens"),
      message("not json"),
      message('{"suggestions": [{"field": "x"}]}'),
    ]) {
      const { impl } = fakeAnthropic(reply);
      const source = createAnthropicSuggestionSource({ apiKey: "k", fetch: impl });
      expect(await source.suggest(request)).toEqual([]);
    }
  });

  it("does not call the API for documents over the size cap or with no fields", async () => {
    const { impl, captured } = fakeAnthropic(message('{"suggestions":[]}'));
    const source = createAnthropicSuggestionSource({ apiKey: "k", fetch: impl });
    const huge = [{ page: 1, text: "x".repeat(MAX_LLM_DOCUMENT_CHARS + 1) }];
    expect(await source.suggest({ ...request, pages: huge })).toEqual([]);
    expect(await source.suggest({ ...request, fields: [] })).toEqual([]);
    expect(captured).toHaveLength(0);
  });

  it("throws on API errors so the caller can fall back to the deterministic parser", async () => {
    const { impl } = fakeAnthropic(
      { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
      401,
    );
    const source = createAnthropicSuggestionSource({ apiKey: "bad", fetch: impl });
    await expect(source.suggest(request)).rejects.toThrow();
  });
});
