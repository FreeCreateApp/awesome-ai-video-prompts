/**
 * Model registry access.
 *
 * The registry is plain JSON on disk so it can be consumed by any language.
 * Everything here is a thin, dependency-free wrapper.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "..", "prompts");

let modelsCache = null;

export function loadModelsRegistry() {
  return JSON.parse(readFileSync(path.join(dataDir, "models.json"), "utf8"));
}

export function loadModels() {
  if (!modelsCache) {
    modelsCache = loadModelsRegistry().models;
  }
  return modelsCache;
}

export function loadScenes() {
  // generated.json is produced by scripts/build-data.mjs; scenes/*.json is the source of truth.
  const generated = path.join(dataDir, "generated.json");
  try {
    return JSON.parse(readFileSync(generated, "utf8")).scenes;
  } catch {
    const dir = path.join(dataDir, "scenes");
    return readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
  }
}

function normalizeKey(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");
}

/**
 * Resolve a canonical model ID or modern generation alias (e.g. "kling-4.5" → "kling-3.0",
 * "seedance-2.6" → "seedance-2.0", "wan-3.0" → "wan-2.7", "omni-1.2-flash" → "gemini-omni",
 * "minimax-h3" → "hailuo-02", "happyhorse-1.1" → "happyhorse-1.0") to its canonical ID.
 * Returns null if unknown.
 */
export function resolveModelId(idOrAlias, models = loadModels()) {
  const key = normalizeKey(idOrAlias);
  if (!key) return null;

  for (const m of models) {
    if (normalizeKey(m.id) === key) return m.id;
  }

  for (const m of models) {
    if (m.freecreateSlug && normalizeKey(m.freecreateSlug) === key) return m.id;
    for (const alias of m.aliases ?? []) {
      if (normalizeKey(alias) === key) return m.id;
    }
  }

  // Also tolerate dot/hyphen interchange (e.g. "veo-3-1" vs "veo-3.1", "kling-4-5" vs "kling-4.5")
  const dotted = key.replace(/-(\d+)-(\d+)/g, "-$1.$2");
  if (dotted !== key) {
    for (const m of models) {
      if (normalizeKey(m.id) === dotted) return m.id;
      for (const alias of m.aliases ?? []) {
        if (normalizeKey(alias) === dotted) return m.id;
      }
    }
  }

  return null;
}

export function getModel(models, idOrAlias) {
  const canonical = resolveModelId(idOrAlias, models);
  const model = canonical ? models.find((m) => m.id === canonical) : null;
  if (!model) {
    const available = models.map((m) => m.id).join(", ");
    throw new Error(`Unknown model "${idOrAlias}". Available: ${available}`);
  }
  return model;
}

export function activeModels(models) {
  return models.filter((m) => m.status === "active");
}

export function retiredModels(models) {
  return models.filter((m) => m.status === "retired");
}
