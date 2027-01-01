/**
 * Stateless FreeCreate Studio deep-link builder & read-only AI catalog fetcher.
 *
 * Aligned with https://freecreate.app/.well-known/ai-catalog.json and
 * https://freecreate.app/mcp. Never auto-submits jobs and never spends credits
 * without an explicit user click in the browser.
 *
 * Zero runtime dependencies (Node >= 18 built-ins only).
 */
import { loadModelsRegistry, resolveModelId } from "./models.mjs";

export const FREECREATE_ORIGIN = "https://freecreate.app";
export const LIVE_CATALOG_URL = `${FREECREATE_ORIGIN}/.well-known/ai-catalog.json`;
export const MAX_PROMPT_LENGTH = 2000;

export const STUDIO_SURFACES = Object.freeze({
  video: "/video",
  image: "/generate",
  sticker: "/ai-sticker-generator",
  motion: "/motion-control-ai",
  i2v: "/image-to-video-generator",
  reference: "/reference-to-video",
  extend: "/ai-video-extender",
});

export const ALLOWED_STUDIO_SLUGS = Object.freeze([
  "kling-4-5",
  "kling-4-0",
  "seedance-2-6",
  "wan-3-0",
  "omni-1-2-flash",
  "omni-flash",
  "veo-3-1",
  "minimax-h3",
  "happyhorse-1-1",
  "nano-banana-3",
  "gpt-image-2-5",
  "gpt-image-2-6",
  "vidu-q3-pro",
  "vidu-s3",
  "pixverse-v7",
  "kling-v3-motion-control",
  "flux-2-pro",
  "muse-video-2",
]);

const ALLOWED_SLUG_SET = new Set(ALLOWED_STUDIO_SLUGS);

const SLUG_ALIASES = Object.freeze({
  // Video models
  "kling": "kling-4-5",
  "kling-ai": "kling-4-5",
  "kling-3.0": "kling-4-5",
  "kling-3-0": "kling-4-5",
  "kling-4.0": "kling-4-0",
  "kling-4-0": "kling-4-0",
  "kling-4.5": "kling-4-5",
  "kling-v3": "kling-4-5",
  "kling-motion-control": "kling-v3-motion-control",
  "kling-v3-motion-control": "kling-v3-motion-control",
  "seedance": "seedance-2-6",
  "seedance-ai": "seedance-2-6",
  "seedance-2.0": "seedance-2-6",
  "seedance-2-0": "seedance-2-6",
  "seedance-2.5": "seedance-2-6",
  "seedance-2-5": "seedance-2-6",
  "seedance-2.6": "seedance-2-6",
  "wan": "wan-3-0",
  "wan-ai": "wan-3-0",
  "wan-2.7": "wan-3-0",
  "wan-2-7": "wan-3-0",
  "wan-3": "wan-3-0",
  "wan-3.0": "wan-3-0",
  "gemini-omni": "omni-1-2-flash",
  "omni-1.2-flash": "omni-1-2-flash",
  "omni-1-2-flash": "omni-1-2-flash",
  "omni-flash": "omni-flash",
  "veo": "veo-3-1",
  "google-veo": "veo-3-1",
  "veo-3": "veo-3-1",
  "veo-3.1": "veo-3-1",
  "veo-3.1-lite": "veo-3-1",
  "hailuo": "minimax-h3",
  "hailuo-ai": "minimax-h3",
  "hailuo-02": "minimax-h3",
  "hailuo-2.3": "minimax-h3",
  "minimax": "minimax-h3",
  "minimax-ai": "minimax-h3",
  "minimax-h3": "minimax-h3",
  "happyhorse": "happyhorse-1-1",
  "happyhorse-1.0": "happyhorse-1-1",
  "happyhorse-1-0": "happyhorse-1-1",
  "happyhorse-1.1": "happyhorse-1-1",
  "runway": "omni-flash",
  "runway-gen4.5": "omni-flash",
  "aleph-2.0": "omni-flash",
  "vidu": "vidu-q3-pro",
  "vidu-ai": "vidu-q3-pro",
  "vidu-q3": "vidu-q3-pro",
  "vidu-q3-pro": "vidu-q3-pro",
  "vidu-s3": "vidu-s3",
  "pixverse": "pixverse-v7",
  "pixverse-v7": "pixverse-v7",
  "muse-video": "muse-video-2",
  "muse-video-2": "muse-video-2",
  // Image models
  "nano-banana": "nano-banana-3",
  "nano-banana-3": "nano-banana-3",
  "gpt-image-2.5": "gpt-image-2-5",
  "gpt-image-2-5": "gpt-image-2-5",
  "gpt-image-2.6": "gpt-image-2-6",
  "gpt-image-2-6": "gpt-image-2-6",
  "flux-ai": "flux-2-pro",
  "flux-2-pro": "flux-2-pro",
  "flux-2": "flux-2-pro",
});

function sanitizeUtm(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 64);
  return cleaned || null;
}

/**
 * Strip ASCII control characters (keeping newlines and tabs normalized), trim,
 * and cap prompt length at MAX_PROMPT_LENGTH (2,000 characters).
 */
export function sanitizePromptText(prompt) {
  if (prompt == null) return { text: "", truncated: false };
  const raw = String(prompt)
    .replace(/\r\n?/g, "\n")
    // Remove NUL and non-whitespace control characters (U+0000–U+0008, U+000B, U+000C, U+000E–U+001F, U+007F)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g, "")
    .trim();

  if (raw.length > MAX_PROMPT_LENGTH) {
    return { text: raw.slice(0, MAX_PROMPT_LENGTH), truncated: true };
  }
  return { text: raw, truncated: false };
}

/**
 * Resolve a model ID, alias, or studio slug into an allowlisted FreeCreate studio slug.
 * Throws if retired (sora-2) or outside the allowlist.
 */
export function resolveStudioModelSlug(modelOrAlias) {
  const key = String(modelOrAlias ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");

  if (!key) {
    throw new Error(`Model is required. Allowed slugs: ${ALLOWED_STUDIO_SLUGS.join(", ")}`);
  }

  if (key === "sora" || key === "sora-2" || key === "sora-2-pro") {
    throw new Error(
      `Model "${modelOrAlias}" is retired (2026-09-24). Translate your prompt and target an active studio model such as veo-3-1, kling-4-5, seedance-2-6, or wan-3-0.`,
    );
  }

  if (ALLOWED_SLUG_SET.has(key)) return key;
  if (Object.prototype.hasOwnProperty.call(SLUG_ALIASES, key)) {
    return SLUG_ALIASES[key];
  }

  // Fallback check against bundled models.json registry
  const registry = loadModelsRegistry();
  const canonical = resolveModelId(key, registry.models);
  if (canonical) {
    const model = registry.models.find((m) => m.id === canonical);
    if (model?.status === "retired") {
      throw new Error(
        `Model "${modelOrAlias}" is retired (${model.retiredOn}). Choose an active target: ${model.migration?.recommendedTargets?.join(", ") ?? "veo-3-1, kling-4-5"}.`,
      );
    }
    if (model?.freecreateSlug && ALLOWED_SLUG_SET.has(model.freecreateSlug)) {
      return model.freecreateSlug;
    }
  }

  throw new Error(
    `Unsupported FreeCreate studio model "${modelOrAlias}". Allowed slugs: ${ALLOWED_STUDIO_SLUGS.join(", ")}`,
  );
}

/**
 * Build a safe, stateless FreeCreate Studio deep link.
 * Guarantees auto_submit: false and requires_user_click_to_spend_credits: true.
 */
export function buildStudioDeeplink({
  model,
  prompt = "",
  surface = "video",
  utmSource,
  utmMedium,
  utmCampaign,
} = {}) {
  const normalizedSurface = String(surface ?? "video").trim().toLowerCase();
  const pathname = STUDIO_SURFACES[normalizedSurface];
  if (!pathname) {
    throw new Error(
      `Unknown surface "${surface}". Supported surfaces: ${Object.keys(STUDIO_SURFACES).join(", ")}`,
    );
  }

  const resolvedSlug = resolveStudioModelSlug(model);
  const { text: sanitizedPrompt, truncated } = sanitizePromptText(prompt);

  const url = new URL(pathname, FREECREATE_ORIGIN);
  url.searchParams.set("model", resolvedSlug);
  if (sanitizedPrompt) {
    url.searchParams.set("prompt", sanitizedPrompt);
  }

  const src = sanitizeUtm(utmSource);
  const med = sanitizeUtm(utmMedium);
  const camp = sanitizeUtm(utmCampaign);
  if (src) url.searchParams.set("utm_source", src);
  if (med) url.searchParams.set("utm_medium", med);
  if (camp) url.searchParams.set("utm_campaign", camp);

  return {
    url: url.toString(),
    model: resolvedSlug,
    surface: normalizedSurface,
    promptLength: sanitizedPrompt.length,
    truncated,
    auto_submit: false,
    requires_user_click_to_spend_credits: true,
  };
}

/**
 * Read-only fetch of https://freecreate.app/.well-known/ai-catalog.json.
 * Uses credentials: "omit" and gracefully falls back to the bundled local
 * model registry when offline or timed out.
 */
export async function fetchLiveCatalog({
  timeoutMs = 5000,
  catalogUrl = LIVE_CATALOG_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  const boundedTimeout = Math.max(500, Math.min(15000, Number(timeoutMs) || 5000));
  const fallback = () => {
    const registry = loadModelsRegistry();
    return {
      source: "bundled-fallback",
      live: false,
      catalogUrl,
      updated: registry.updated,
      surfaces: STUDIO_SURFACES,
      allowedStudioSlugs: [...ALLOWED_STUDIO_SLUGS],
      models: registry.models.map((m) => ({
        id: m.id,
        name: m.name,
        latestVersion: m.latestVersion ?? null,
        status: m.status,
        freecreateSlug: m.freecreateSlug ?? null,
        freecreateUrl: m.freecreateUrl ?? null,
        nativeAudio: m.nativeAudio,
        durations: m.durations,
        resolutions: m.resolutions,
      })),
    };
  };

  if (typeof fetchImpl !== "function") {
    return { ...fallback(), warning: "fetch API unavailable; returned bundled local registry." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), boundedTimeout);

  try {
    const response = await fetchImpl(catalogUrl, {
      method: "GET",
      credentials: "omit",
      headers: {
        accept: "application/json",
        "user-agent": "awesome-ai-video-prompts/2.1.0",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ...fallback(),
        warning: `Live catalog returned HTTP ${response.status}; returned bundled local registry.`,
      };
    }

    const catalog = await response.json();
    return {
      source: "live",
      live: true,
      catalogUrl,
      catalog,
    };
  } catch (error) {
    return {
      ...fallback(),
      warning: `Live catalog unreachable (${error?.name === "AbortError" ? `timeout after ${boundedTimeout}ms` : error?.message ?? "network error"}); returned bundled local registry.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
