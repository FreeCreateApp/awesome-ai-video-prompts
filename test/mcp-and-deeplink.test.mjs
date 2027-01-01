import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";

import {
  buildStudioDeeplink,
  fetchLiveCatalog,
  resolveStudioModelSlug,
  ALLOWED_STUDIO_SLUGS,
  MAX_PROMPT_LENGTH,
} from "../src/deeplink.mjs";
import {
  createMcpHandler,
  attachStdioTransport,
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROTOCOL_VERSION,
} from "../src/mcp-server.mjs";

// --- Deep-link builder tests -----------------------------------------------

test("deeplink: resolves modern model aliases and canonical IDs to allowlisted slugs", () => {
  const cases = [
    ["kling-4.5", "kling-4-5"],
    ["kling-4.0", "kling-4-0"],
    ["kling-4-0", "kling-4-0"],
    ["kling-3.0", "kling-4-5"],
    ["kling-ai", "kling-4-5"],
    ["seedance-2.6", "seedance-2-6"],
    ["seedance-2.0", "seedance-2-6"],
    ["seedance-ai", "seedance-2-6"],
    ["wan-3.0", "wan-3-0"],
    ["wan-2.7", "wan-3-0"],
    ["wan-ai", "wan-3-0"],
    ["omni-1.2-flash", "omni-1-2-flash"],
    ["gemini-omni", "omni-1-2-flash"],
    ["veo-3.1", "veo-3-1"],
    ["google-veo", "veo-3-1"],
    ["minimax-h3", "minimax-h3"],
    ["minimax-ai", "minimax-h3"],
    ["hailuo-02", "minimax-h3"],
    ["happyhorse-1.1", "happyhorse-1-1"],
    ["vidu-q3-pro", "vidu-q3-pro"],
    ["vidu-ai", "vidu-q3-pro"],
    ["pixverse-v7", "pixverse-v7"],
    ["kling-v3-motion-control", "kling-v3-motion-control"],
    ["nano-banana-3", "nano-banana-3"],
    ["nano-banana", "nano-banana-3"],
    ["gpt-image-2-5", "gpt-image-2-5"],
    ["gpt-image-2-6", "gpt-image-2-6"],
    ["flux-2-pro", "flux-2-pro"],
    ["flux-ai", "flux-2-pro"],
    ["muse-video-2", "muse-video-2"],
  ];
  for (const [input, expected] of cases) {
    assert.equal(resolveStudioModelSlug(input), expected, `${input} → ${expected}`);
    assert.ok(ALLOWED_STUDIO_SLUGS.includes(expected));
  }
});

test("deeplink: enforces surfaces, sanitization, 2000-char cap, and auto_submit=false invariant", () => {
  const res = buildStudioDeeplink({
    model: "kling-4.5",
    prompt: "  Slow orbital shot\u0000\u0007 of glass bottle\r\nno music  ",
    surface: "video",
    utmSource: "mcp",
    utmMedium: "aivp",
  });

  assert.equal(res.model, "kling-4-5");
  assert.equal(res.surface, "video");
  assert.equal(res.truncated, false);
  assert.equal(res.auto_submit, false);
  assert.equal(res.requires_user_click_to_spend_credits, true);

  const parsed = new URL(res.url);
  assert.equal(parsed.origin, "https://freecreate.app");
  assert.equal(parsed.pathname, "/video");
  assert.equal(parsed.searchParams.get("model"), "kling-4-5");
  assert.equal(parsed.searchParams.get("prompt"), "Slow orbital shot of glass bottle\nno music");
  assert.equal(parsed.searchParams.get("utm_source"), "mcp");
  assert.equal(parsed.searchParams.get("utm_medium"), "aivp");
  assert.equal(parsed.searchParams.get("auto_submit"), null);

  // Surface paths (aligned with live freecreate.app/.well-known/ai-catalog.json)
  assert.equal(new URL(buildStudioDeeplink({ model: "nano-banana-3", prompt: "test", surface: "image" }).url).pathname, "/generate");
  assert.equal(new URL(buildStudioDeeplink({ model: "nano-banana-3", prompt: "test", surface: "sticker" }).url).pathname, "/ai-sticker-generator");
  assert.equal(new URL(buildStudioDeeplink({ model: "kling-v3-motion-control", prompt: "test", surface: "motion" }).url).pathname, "/motion-control-ai");
  assert.equal(new URL(buildStudioDeeplink({ model: "veo-3.1", prompt: "test", surface: "i2v" }).url).pathname, "/image-to-video-generator");
  assert.equal(new URL(buildStudioDeeplink({ model: "seedance-2.6", prompt: "test", surface: "reference" }).url).pathname, "/reference-to-video");
  assert.equal(new URL(buildStudioDeeplink({ model: "kling-4.5", prompt: "test", surface: "extend" }).url).pathname, "/ai-video-extender");

  // 2000-char cap
  const huge = "A".repeat(2500);
  const capped = buildStudioDeeplink({ model: "veo-3.1", prompt: huge });
  assert.equal(capped.truncated, true);
  assert.equal(capped.promptLength, MAX_PROMPT_LENGTH);
});

test("deeplink: rejects retired sora-2, unknown models, and invalid surfaces", () => {
  assert.throws(() => buildStudioDeeplink({ model: "sora-2", prompt: "test" }), /retired/i);
  assert.throws(() => buildStudioDeeplink({ model: "evil/../../etc", prompt: "test" }), /Unsupported/i);
  assert.throws(() => buildStudioDeeplink({ model: "kling-4.5", prompt: "test", surface: "billing" }), /Unknown surface/i);
});

test("fetchLiveCatalog: uses credentials omit on live fetch and falls back safely when offline", async () => {
  let seenInit = null;
  const live = await fetchLiveCatalog({
    fetchImpl: async (_url, init) => {
      seenInit = init;
      return { ok: true, json: async () => ({ schemaVersion: "1.0", models: [{ slug: "kling-4-5" }] }) };
    },
  });
  assert.equal(seenInit.credentials, "omit");
  assert.equal(live.live, true);
  assert.equal(live.source, "live");
  assert.equal(live.catalog.models[0].slug, "kling-4-5");

  const offline = await fetchLiveCatalog({
    fetchImpl: async () => {
      throw new Error("ENOTFOUND");
    },
  });
  assert.equal(offline.live, false);
  assert.equal(offline.source, "bundled-fallback");
  assert.ok(Array.isArray(offline.models) && offline.models.length === 9);
  assert.match(offline.warning, /ENOTFOUND/);
});

// --- MCP Server protocol & tool tests --------------------------------------

test("mcp: initialize, ping, notifications, and tools/list annotations contract", async () => {
  const handle = createMcpHandler();

  const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.equal(init.result.protocolVersion, MCP_PROTOCOL_VERSION);
  assert.equal(init.result.serverInfo.name, "freecreate-awesome-ai-video-prompts");
  assert.equal(init.result.serverInfo.version, "2.1.0");
  assert.ok(init.result.capabilities.tools);
  assert.ok(init.result.capabilities.resources);

  const notif = await handle({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notif, null);

  const ping = await handle({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(ping.result, {});

  const list = await handle({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(list.result.tools.length, 7);
  for (const tool of list.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true, `${tool.name} readOnlyHint`);
    assert.equal(tool.annotations.destructiveHint, false, `${tool.name} destructiveHint`);
    assert.equal(tool.annotations.idempotentHint, true, `${tool.name} idempotentHint`);
    if (tool.name === "aivp_get_freecreate_catalog") {
      assert.equal(tool.annotations.openWorldHint, true);
    } else {
      assert.equal(tool.annotations.openWorldHint, false, `${tool.name} openWorldHint`);
    }
  }
});

test("mcp: executes all 7 read-only tools and handles invalid arguments cleanly", async () => {
  const handle = createMcpHandler({
    fetchCatalog: async () => ({ source: "bundled-fallback", live: false, models: [] }),
  });

  // 1. aivp_search_prompts
  const searchRes = await handle({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: {
      name: "aivp_search_prompts",
      arguments: { query: "ecommerce runway", scope: "curated", model: "kling-4.5", limit: 3 },
    },
  });
  assert.equal(searchRes.result.isError, false);
  assert.equal(searchRes.result.structuredContent.curated[0].id, "scene-11-ecommerce-runway");
  assert.equal(searchRes.result.structuredContent.curated[0].selectedModel, "kling-3.0");

  // 2. aivp_get_scene_diff (includes words, lintScore, and surface-aware safe Studio deeplink)
  const diffRes = await handle({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: {
      name: "aivp_get_scene_diff",
      arguments: { sceneId: "scene-13-character-consistency", models: ["seedance-2.6", "kling-4.5", "sora-2"] },
    },
  });
  assert.equal(diffRes.result.isError, false);
  assert.ok(diffRes.result.structuredContent.anchor.subject);
  assert.deepEqual(Object.keys(diffRes.result.structuredContent.models), ["seedance-2.0", "kling-3.0", "sora-2"]);
  const sdEntry = diffRes.result.structuredContent.models["seedance-2.0"];
  assert.ok(sdEntry.words > 50);
  assert.equal(sdEntry.lintScore, 100);
  assert.equal(new URL(sdEntry.deeplink).pathname, "/reference-to-video");
  assert.equal(diffRes.result.structuredContent.models["sora-2"].deeplink, null);

  // 3. aivp_translate_prompt (Sora 2 migration → Kling 4.5 alias)
  const trRes = await handle({
    jsonrpc: "2.0",
    id: 12,
    method: "tools/call",
    params: {
      name: "aivp_translate_prompt",
      arguments: {
        from: "sora-2",
        to: "kling-4.5",
        prompt: "Style: noir\nCinematography: 35mm push in\nActions:\n- Rain falls on asphalt\nBackground Sound: steady rain\nDialogue: none.",
      },
    },
  });
  assert.equal(trRes.result.isError, false);
  assert.equal(trRes.result.structuredContent.deterministic, true);
  assert.equal(trRes.result.structuredContent.to, "kling-3.0");
  assert.match(trRes.result.structuredContent.prompt, /^Action: Rain falls on asphalt\./m);

  // 4. aivp_validate_prompt (alias + new reference-to-video & video-extension kinds)
  const valBad = await handle({
    jsonrpc: "2.0",
    id: 13,
    method: "tools/call",
    params: {
      name: "aivp_validate_prompt",
      arguments: { prompt: "A 4K ultra sharp shot with heavy film grain for [BRAND NAME].", model: "seedance-2.6" },
    },
  });
  assert.equal(valBad.result.isError, false);
  assert.equal(valBad.result.structuredContent.ok, false);
  assert.equal(valBad.result.structuredContent.modelId, "seedance-2.0");

  const valR2v = await handle({
    jsonrpc: "2.0",
    id: 131,
    method: "tools/call",
    params: {
      name: "aivp_validate_prompt",
      arguments: {
        prompt: "A courier walks across a sunny courtyard without naming any sheet.",
        model: "seedance-2.6",
        kind: "reference-to-video",
      },
    },
  });
  assert.equal(valR2v.result.isError, false);
  assert.equal(valR2v.result.structuredContent.ok, false);
  assert.ok(valR2v.result.structuredContent.issues.some((i) => i.id === "no-reference-anchor"));

  // 5. aivp_list_models
  const listAll = await handle({
    jsonrpc: "2.0",
    id: 14,
    method: "tools/call",
    params: { name: "aivp_list_models", arguments: { activeOnly: false } },
  });
  assert.equal(listAll.result.structuredContent.updated, "2027-01-02");
  assert.equal(listAll.result.structuredContent.count, 9);

  const listActive = await handle({
    jsonrpc: "2.0",
    id: 15,
    method: "tools/call",
    params: { name: "aivp_list_models", arguments: { activeOnly: true } },
  });
  assert.equal(listActive.result.structuredContent.count, 8);

  // 6. aivp_build_freecreate_deeplink (including new extend surface & utmCampaign)
  const dlOk = await handle({
    jsonrpc: "2.0",
    id: 16,
    method: "tools/call",
    params: {
      name: "aivp_build_freecreate_deeplink",
      arguments: {
        model: "wan-3.0",
        prompt: "Continuing seamlessly from the final frame into the lit bakery storefront",
        surface: "extend",
        utmCampaign: "weekly_sync",
      },
    },
  });
  assert.equal(dlOk.result.isError, false);
  assert.equal(dlOk.result.structuredContent.model, "wan-3-0");
  assert.equal(dlOk.result.structuredContent.surface, "extend");
  assert.equal(new URL(dlOk.result.structuredContent.url).pathname, "/ai-video-extender");
  assert.equal(new URL(dlOk.result.structuredContent.url).searchParams.get("utm_campaign"), "weekly_sync");
  assert.equal(dlOk.result.structuredContent.auto_submit, false);
  assert.equal(dlOk.result.structuredContent.requires_user_click_to_spend_credits, true);

  const dlRetired = await handle({
    jsonrpc: "2.0",
    id: 17,
    method: "tools/call",
    params: {
      name: "aivp_build_freecreate_deeplink",
      arguments: { model: "sora-2", prompt: "test" },
    },
  });
  assert.equal(dlRetired.result.isError, true);
  assert.match(dlRetired.result.content[0].text, /retired/i);

  // 7. aivp_get_freecreate_catalog
  const catRes = await handle({
    jsonrpc: "2.0",
    id: 18,
    method: "tools/call",
    params: { name: "aivp_get_freecreate_catalog", arguments: { timeoutMs: 2000 } },
  });
  assert.equal(catRes.result.isError, false);
  assert.equal(catRes.result.structuredContent.source, "bundled-fallback");

  // Unknown tool & unknown method
  const badTool = await handle({
    jsonrpc: "2.0",
    id: 19,
    method: "tools/call",
    params: { name: "nonexistent_tool", arguments: {} },
  });
  assert.equal(badTool.error.code, -32602);

  const badMethod = await handle({ jsonrpc: "2.0", id: 20, method: "nope/unknown" });
  assert.equal(badMethod.error.code, -32601);
});

test("mcp: lists and reads all 3 read-only resources", async () => {
  const handle = createMcpHandler();
  const list = await handle({ jsonrpc: "2.0", id: 30, method: "resources/list" });
  assert.equal(list.result.resources.length, MCP_RESOURCES.length);

  for (const res of MCP_RESOURCES) {
    const read = await handle({
      jsonrpc: "2.0",
      id: 31,
      method: "resources/read",
      params: { uri: res.uri },
    });
    assert.equal(read.result.contents[0].uri, res.uri);
    assert.ok(read.result.contents[0].text.length > 100);
  }

  const missing = await handle({
    jsonrpc: "2.0",
    id: 32,
    method: "resources/read",
    params: { uri: "aivp://does-not-exist" },
  });
  assert.equal(missing.error.code, -32602);
});

test("mcp stdio transport: handles both newline-delimited JSON and Content-Length framing", async () => {
  // 1. NDJSON framing
  const in1 = new PassThrough();
  const out1 = new PassThrough();
  const chunks1 = [];
  out1.on("data", (c) => chunks1.push(c.toString("utf8")));

  const t1 = attachStdioTransport({ input: in1, output: out1 });
  in1.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
  in1.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  in1.write('{bad json\n');
  in1.end();
  await t1.flush();

  const lines = chunks1.join("").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { jsonrpc: "2.0", id: 1, result: {} });
  assert.equal(lines[1].error.code, -32700);

  // 2. Content-Length framing split across arbitrary chunk boundaries
  const in2 = new PassThrough();
  const out2 = new PassThrough();
  const chunks2 = [];
  out2.on("data", (c) => chunks2.push(c.toString("utf8")));

  const t2 = attachStdioTransport({ input: in2, output: out2 });
  const body = JSON.stringify({ jsonrpc: "2.0", id: 9, method: "initialize", params: {} });
  const frame = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`;
  in2.write(frame.slice(0, 15));
  in2.write(frame.slice(15));
  in2.end();
  await t2.flush();

  const rawOut = chunks2.join("");
  assert.match(rawOut, /^Content-Length: \d+\r\n\r\n/);
  const respBody = JSON.parse(rawOut.split("\r\n\r\n")[1]);
  assert.equal(respBody.id, 9);
  assert.equal(respBody.result.protocolVersion, MCP_PROTOCOL_VERSION);
});
