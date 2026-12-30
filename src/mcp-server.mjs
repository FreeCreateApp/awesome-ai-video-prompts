/**
 * Zero-dependency read-only MCP Server over stdio (JSON-RPC 2.0).
 *
 * Supports both newline-delimited JSON-RPC (MCP 2025-03-26 stdio transport)
 * and Content-Length framed JSON-RPC so it works cleanly across Claude Desktop,
 * Cursor, VS Code, Codex, and MCP Inspector.
 *
 * Every tool is strictly read-only (`readOnlyHint: true`, `destructiveHint: false`,
 * `idempotentHint: true`). Zero OAuth, zero API keys, zero credit-spending actions.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  loadModelsRegistry,
  loadModels,
  loadScenes,
  resolveModelId,
} from "./models.mjs";
import { searchScenes } from "./search.mjs";
import { searchLibrary } from "./library.mjs";
import { translate } from "./translate.mjs";
import { validatePrompt } from "./validate.mjs";
import { buildStudioDeeplink, fetchLiveCatalog } from "./deeplink.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..");

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = Object.freeze({
  name: "freecreate-awesome-ai-video-prompts",
  version: "2.0.0",
});

const LOCAL_READONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const OPEN_WORLD_READONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
});

export const MCP_TOOLS = Object.freeze([
  {
    name: "aivp_search_prompts",
    description:
      "Search curated cross-model scenes (108 prompts across 12 scenes × 9 models) and the 2,509-prompt attributed open-source library.",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: {
          type: "string",
          description: "Search keywords (e.g. 'wuxia rain', 'ecommerce runway', 'architectural dusk').",
        },
        scope: {
          type: "string",
          enum: ["all", "curated", "library"],
          default: "all",
          description: "Search curated scenes, imported library, or both.",
        },
        model: {
          type: "string",
          description: "Optional curated model ID or alias (e.g. 'kling-4.5', 'seedance-2.6', 'veo-3.1').",
        },
        family: {
          type: "string",
          description: "Optional imported corpus family filter (e.g. 'seedance', 'kling', 'wan', 'minimax', 'veo').",
        },
        category: {
          type: "string",
          description: "Optional scene category filter (e.g. 'product-commercial', 'ecommerce-fashion', 'architecture').",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 10,
          description: "Maximum results per scope (1–50).",
        },
      },
    },
  },
  {
    name: "aivp_get_scene_diff",
    description:
      "Return a curated scene's 7-field invariant anchor plus side-by-side prompts and authoring notes for 2 or more video models.",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["sceneId"],
      properties: {
        sceneId: {
          type: "string",
          description: "Scene ID or suffix (e.g. 'scene-11-ecommerce-runway', 'wuxia-duel').",
        },
        models: {
          type: "array",
          items: { type: "string" },
          minItems: 2,
          description:
            "Optional list of 2+ model IDs or aliases to diff (e.g. ['kling-4.5', 'veo-3.1']). Defaults to all models in the scene.",
        },
      },
    },
  },
  {
    name: "aivp_translate_prompt",
    description:
      "Deterministic structural cross-model prompt translator (supports modern aliases like kling-4.5, seedance-2.6, wan-3.0, and Sora 2 migrations).",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "from", "to"],
      properties: {
        prompt: {
          type: "string",
          description: "Source prompt text to translate.",
        },
        from: {
          type: "string",
          description: "Source model ID or alias (e.g. 'sora-2', 'kling-4.5', 'wan-3.0').",
        },
        to: {
          type: "string",
          description: "Target model ID or alias (e.g. 'veo-3.1', 'kling-4.5', 'seedance-2.6', 'wan-3.0').",
        },
      },
    },
  },
  {
    name: "aivp_validate_prompt",
    description:
      "Lint an AI video prompt against a model profile and return a 0–100 score plus actionable issues (placeholders, contradictions, missing labels, I2V preservation, retired models).",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "model"],
      properties: {
        prompt: {
          type: "string",
          description: "Prompt text to validate.",
        },
        model: {
          type: "string",
          description: "Target model ID or alias (e.g. 'kling-4.5', 'veo-3.1', 'happyhorse-1.1').",
        },
        kind: {
          type: "string",
          enum: ["text-to-video", "image-to-video", "motion-control"],
          default: "text-to-video",
          description: "Workflow kind so I2V preservation and motion-source rules apply accurately.",
        },
      },
    },
  },
  {
    name: "aivp_list_models",
    description:
      "Return the 2026-12-30 verified AI video model capability registry including aliases, formats, native audio support, durations, and FreeCreate studio URLs.",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        activeOnly: {
          type: "boolean",
          default: false,
          description: "When true, excludes retired models such as Sora 2.",
        },
      },
    },
  },
  {
    name: "aivp_build_freecreate_deeplink",
    description:
      "Build a safe, stateless FreeCreate Studio deep link with pre-filled model and sanitized prompt (auto_submit: false; requires explicit user click to spend credits).",
    annotations: LOCAL_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["model", "prompt"],
      properties: {
        model: {
          type: "string",
          description: "Allowlisted FreeCreate studio model slug or alias (e.g. 'kling-4.5', 'seedance-2.6', 'veo-3.1', 'wan-3.0').",
        },
        prompt: {
          type: "string",
          description: "Prompt text to prefill (sanitized and capped at 2,000 characters).",
        },
        surface: {
          type: "string",
          enum: ["video", "image", "sticker", "motion"],
          default: "video",
          description: "Target FreeCreate studio surface.",
        },
        utmSource: {
          type: "string",
          description: "Optional UTM source tag.",
        },
        utmMedium: {
          type: "string",
          description: "Optional UTM medium tag.",
        },
      },
    },
  },
  {
    name: "aivp_get_freecreate_catalog",
    description:
      "Fetch the live read-only FreeCreate AI catalog at https://freecreate.app/.well-known/ai-catalog.json, with automatic fallback to the bundled local registry when offline.",
    annotations: OPEN_WORLD_READONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        timeoutMs: {
          type: "integer",
          minimum: 500,
          maximum: 15000,
          default: 5000,
          description: "HTTP timeout in milliseconds (500–15000).",
        },
      },
    },
  },
]);

export const MCP_RESOURCES = Object.freeze([
  {
    uri: "aivp://models",
    name: "Model Capability Registry",
    description: "2026-12-30 verified AI video model registry (prompts/models.json).",
    mimeType: "application/json",
  },
  {
    uri: "aivp://scenes",
    name: "Curated Cross-Model Scenes",
    description: "12 curated cross-model scenes × 9 models (108 prompts) with 7-field anchors.",
    mimeType: "application/json",
  },
  {
    uri: "aivp://translation-guide",
    name: "Cross-Model Prompt Translation Guide",
    description: "Structural translation boundaries, model density bands, audio policy, and LLM rewrite instructions.",
    mimeType: "text/markdown",
  },
]);

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: "2.0", id: id ?? null, error: err };
}

function toolSuccess(payload) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}

function toolFailure(message) {
  return {
    content: [{ type: "text", text: String(message) }],
    isError: true,
  };
}

function clampLimit(value, fallback = 10) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(50, Math.floor(n)));
}

/**
 * Create a pure JSON-RPC 2.0 request handler for the MCP server.
 * Easily unit-tested in-process or attached to stdio transport.
 */
export function createMcpHandler({
  models = loadModels(),
  scenes = loadScenes(),
  fetchCatalog = fetchLiveCatalog,
} = {}) {
  const modelById = new Map(models.map((m) => [m.id, m]));

  async function callTool(name, args = {}) {
    if (args !== null && typeof args !== "object") {
      return toolFailure("Tool arguments must be a JSON object.");
    }
    const params = args ?? {};

    switch (name) {
      case "aivp_search_prompts": {
        const query = typeof params.query === "string" ? params.query : "";
        const scope = params.scope ?? "all";
        if (!["all", "curated", "library"].includes(scope)) {
          return toolFailure(`Invalid scope "${scope}". Expected "all", "curated", or "library".`);
        }
        const limit = clampLimit(params.limit, 10);
        const resolvedModel = params.model ? resolveModelId(params.model, models) : undefined;
        if (params.model && !resolvedModel && scope !== "library") {
          return toolFailure(`Unknown curated model "${params.model}".`);
        }

        const out = { query, scope, limit };

        if (scope === "all" || scope === "curated") {
          const hits = searchScenes(query, scenes, {
            limit,
            category: typeof params.category === "string" ? params.category : undefined,
            model: resolvedModel,
          });
          out.curated = hits.map(({ scene, score }) => ({
            id: scene.id,
            title: scene.title,
            category: scene.category,
            useCase: scene.useCase,
            difficulty: scene.difficulty,
            score,
            models: Object.keys(scene.prompts ?? {}),
            ...(resolvedModel && scene.prompts?.[resolvedModel]
              ? {
                  selectedModel: resolvedModel,
                  prompt: scene.prompts[resolvedModel].prompt,
                  notes: scene.prompts[resolvedModel].notes ?? null,
                }
              : {}),
          }));
        }

        if (scope === "all" || scope === "library") {
          const hits = searchLibrary(query, {
            limit,
            family: typeof params.family === "string" ? params.family : undefined,
          });
          const filtered =
            typeof params.category === "string" && params.category.trim()
              ? hits.filter((h) => h.record.category.toLowerCase().includes(params.category.trim().toLowerCase()))
              : hits;
          out.library = filtered.map(({ record, score }) => ({
            id: record.id,
            title: record.title,
            model: record.model,
            modelFamily: record.modelFamily,
            category: record.category,
            kind: record.kind,
            language: record.language,
            sourceId: record.sourceId,
            license: record.license,
            upstreamTier: record.upstreamTier,
            upstreamCredit: record.upstreamCredit ?? null,
            upstreamUrl: record.upstreamUrl ?? null,
            score,
            prompt: record.prompt,
          }));
        }

        return toolSuccess(out);
      }

      case "aivp_get_scene_diff": {
        const sceneId = typeof params.sceneId === "string" ? params.sceneId.trim() : "";
        if (!sceneId) return toolFailure("`sceneId` is required.");
        const scene = scenes.find((s) => s.id === sceneId || s.id.endsWith(sceneId));
        if (!scene) {
          return toolFailure(`Unknown scene "${sceneId}". Available: ${scenes.map((s) => s.id).join(", ")}`);
        }

        let targetIds;
        if (Array.isArray(params.models) && params.models.length > 0) {
          if (params.models.length < 2) {
            return toolFailure("`models` must contain at least 2 model IDs or aliases to diff.");
          }
          targetIds = [];
          for (const rawId of params.models) {
            const canonical = resolveModelId(rawId, models);
            if (!canonical) return toolFailure(`Unknown model "${rawId}".`);
            if (!targetIds.includes(canonical)) targetIds.push(canonical);
          }
        } else {
          targetIds = Object.keys(scene.prompts ?? {});
        }

        const comparison = {};
        for (const id of targetIds) {
          const entry = scene.prompts?.[id];
          const meta = modelById.get(id);
          if (!entry) continue;
          comparison[id] = {
            modelId: id,
            name: meta?.name ?? id,
            latestVersion: meta?.latestVersion ?? null,
            status: meta?.status ?? "active",
            format: meta?.format ?? null,
            freecreateSlug: meta?.freecreateSlug ?? null,
            freecreateUrl: meta?.freecreateUrl ?? null,
            prompt: entry.prompt,
            notes: entry.notes ?? null,
          };
        }

        return toolSuccess({
          sceneId: scene.id,
          title: scene.title,
          category: scene.category,
          useCase: scene.useCase,
          difficulty: scene.difficulty,
          ...(scene.input ? { input: scene.input } : {}),
          anchor: scene.anchor,
          models: comparison,
        });
      }

      case "aivp_translate_prompt": {
        if (typeof params.prompt !== "string" || !params.prompt.trim()) {
          return toolFailure("`prompt` must be a non-empty string.");
        }
        if (typeof params.from !== "string" || typeof params.to !== "string") {
          return toolFailure("Both `from` and `to` model IDs or aliases are required.");
        }
        try {
          const result = translate({ prompt: params.prompt, from: params.from, to: params.to }, models);
          return toolSuccess(result);
        } catch (err) {
          return toolFailure(err.message);
        }
      }

      case "aivp_validate_prompt": {
        if (typeof params.prompt !== "string" || !params.prompt.trim()) {
          return toolFailure("`prompt` must be a non-empty string.");
        }
        if (typeof params.model !== "string" || !params.model.trim()) {
          return toolFailure("`model` ID or alias is required.");
        }
        const kind = params.kind ?? "text-to-video";
        if (!["text-to-video", "image-to-video", "motion-control"].includes(kind)) {
          return toolFailure(`Invalid kind "${kind}". Expected text-to-video, image-to-video, or motion-control.`);
        }
        try {
          const result = validatePrompt(params.prompt, params.model, models, { kind });
          return toolSuccess(result);
        } catch (err) {
          return toolFailure(err.message);
        }
      }

      case "aivp_list_models": {
        const registry = loadModelsRegistry();
        const activeOnly = Boolean(params.activeOnly);
        const list = activeOnly ? models.filter((m) => m.status === "active") : models;
        return toolSuccess({
          updated: registry.updated,
          count: list.length,
          activeOnly,
          models: list,
        });
      }

      case "aivp_build_freecreate_deeplink": {
        if (typeof params.model !== "string" || !params.model.trim()) {
          return toolFailure("`model` is required.");
        }
        if (typeof params.prompt !== "string" || !params.prompt.trim()) {
          return toolFailure("`prompt` must be a non-empty string.");
        }
        try {
          const link = buildStudioDeeplink({
            model: params.model,
            prompt: params.prompt,
            surface: params.surface ?? "video",
            utmSource: params.utmSource ?? "mcp",
            utmMedium: params.utmMedium ?? "aivp",
          });
          return toolSuccess(link);
        } catch (err) {
          return toolFailure(err.message);
        }
      }

      case "aivp_get_freecreate_catalog": {
        const timeoutMs = params.timeoutMs ?? 5000;
        const catalog = await fetchCatalog({ timeoutMs });
        return toolSuccess(catalog);
      }

      default:
        return null;
    }
  }

  function readResource(uri) {
    switch (uri) {
      case "aivp://models": {
        const registry = loadModelsRegistry();
        return {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(registry, null, 2),
            },
          ],
        };
      }
      case "aivp://scenes": {
        return {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify({ count: scenes.length, scenes }, null, 2),
            },
          ],
        };
      }
      case "aivp://translation-guide": {
        const guidePath = path.join(rootDir, "docs", "PROMPT-TRANSLATION.md");
        return {
          contents: [
            {
              uri,
              mimeType: "text/markdown",
              text: readFileSync(guidePath, "utf8"),
            },
          ],
        };
      }
      default:
        return null;
    }
  }

  return async function handleMessage(message) {
    if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
      return jsonRpcError(message?.id, -32600, "Invalid Request: expected JSON-RPC 2.0 object.");
    }

    const { id, method, params } = message;
    const isNotification = id === undefined;

    if (typeof method !== "string") {
      return isNotification ? null : jsonRpcError(id, -32600, "Invalid Request: missing method.");
    }

    // Notifications (no id) require no response.
    if (method === "notifications/initialized" || method === "notifications/cancelled" || isNotification) {
      return null;
    }

    switch (method) {
      case "initialize": {
        return jsonRpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: MCP_SERVER_INFO,
        });
      }

      case "ping":
        return jsonRpcResult(id, {});

      case "tools/list":
        return jsonRpcResult(id, { tools: MCP_TOOLS });

      case "tools/call": {
        const toolName = params?.name;
        if (typeof toolName !== "string") {
          return jsonRpcError(id, -32602, "Invalid params: `name` is required.");
        }
        const known = MCP_TOOLS.some((t) => t.name === toolName);
        if (!known) {
          return jsonRpcError(id, -32602, `Unknown tool "${toolName}".`);
        }
        const result = await callTool(toolName, params?.arguments ?? {});
        return jsonRpcResult(id, result);
      }

      case "resources/list":
        return jsonRpcResult(id, { resources: MCP_RESOURCES });

      case "resources/read": {
        const uri = params?.uri;
        if (typeof uri !== "string") {
          return jsonRpcError(id, -32602, "Invalid params: `uri` is required.");
        }
        const content = readResource(uri);
        if (!content) {
          return jsonRpcError(id, -32602, `Unknown resource URI "${uri}".`);
        }
        return jsonRpcResult(id, content);
      }

      default:
        return jsonRpcError(id, -32601, `Method not found: "${method}".`);
    }
  };
}

/**
 * Framing helper supporting both newline-delimited JSON-RPC and
 * `Content-Length:` framed JSON-RPC over a readable/writable stream pair.
 */
export function attachStdioTransport({
  input = process.stdin,
  output = process.stdout,
  handler = createMcpHandler(),
} = {}) {
  let buffer = Buffer.alloc(0);
  let framing = "ndjson"; // switches to "content-length" if client uses LSP headers
  let queue = Promise.resolve();

  function sendResponse(payload) {
    if (!payload) return;
    const serialized = JSON.stringify(payload);
    if (framing === "content-length") {
      const len = Buffer.byteLength(serialized, "utf8");
      output.write(`Content-Length: ${len}\r\n\r\n${serialized}`);
    } else {
      output.write(`${serialized}\n`);
    }
  }

  function enqueue(rawJson) {
    queue = queue
      .then(async () => {
        let msg;
        try {
          msg = JSON.parse(rawJson);
        } catch (err) {
          sendResponse(jsonRpcError(null, -32700, `Parse error: ${err.message}`));
          return;
        }
        const response = await handler(msg);
        if (response) sendResponse(response);
      })
      .catch((err) => {
        sendResponse(jsonRpcError(null, -32603, `Internal error: ${err?.message ?? String(err)}`));
      });
  }

  function drain() {
    while (buffer.length > 0) {
      // Skip leading CR/LF whitespace between messages
      let start = 0;
      while (start < buffer.length && (buffer[start] === 0x0a || buffer[start] === 0x0d || buffer[start] === 0x20 || buffer[start] === 0x09)) {
        start += 1;
      }
      if (start > 0) {
        buffer = buffer.subarray(start);
        if (buffer.length === 0) break;
      }

      // Detect Content-Length header framing
      const headPreview = buffer.subarray(0, Math.min(32, buffer.length)).toString("ascii");
      if (/^content-length\s*:/i.test(headPreview)) {
        let headerEnd = buffer.indexOf("\r\n\r\n");
        let sepLen = 4;
        if (headerEnd === -1) {
          headerEnd = buffer.indexOf("\n\n");
          sepLen = 2;
        }
        if (headerEnd === -1) break; // wait for complete headers

        const headerText = buffer.subarray(0, headerEnd).toString("ascii");
        const match = /content-length\s*:\s*(\d+)/i.exec(headerText);
        if (!match) {
          buffer = buffer.subarray(headerEnd + sepLen);
          sendResponse(jsonRpcError(null, -32700, "Parse error: malformed Content-Length header."));
          continue;
        }

        const contentLength = Number(match[1]);
        const bodyStart = headerEnd + sepLen;
        if (buffer.length < bodyStart + contentLength) break; // wait for full body

        framing = "content-length";
        const body = buffer.subarray(bodyStart, bodyStart + contentLength).toString("utf8");
        buffer = buffer.subarray(bodyStart + contentLength);
        enqueue(body);
        continue;
      }

      // Newline-delimited JSON framing
      const nl = buffer.indexOf(0x0a);
      if (nl === -1) break;
      const line = buffer.subarray(0, nl).toString("utf8").trim();
      buffer = buffer.subarray(nl + 1);
      if (line) {
        framing = "ndjson";
        enqueue(line);
      }
    }
  }

  const onData = (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
    buffer = Buffer.concat([buffer, buf]);
    drain();
  };

  const onEnd = () => {
    // Handle final ndjson line without trailing newline
    const tail = buffer.toString("utf8").trim();
    if (tail && !/^content-length\s*:/i.test(tail)) {
      buffer = Buffer.alloc(0);
      enqueue(tail);
    }
  };

  input.on("data", onData);
  input.on("end", onEnd);

  return {
    flush: () => queue,
    detach: () => {
      input.off("data", onData);
      input.off("end", onEnd);
    },
  };
}

export function startMcpServer(options = {}) {
  return attachStdioTransport(options);
}
