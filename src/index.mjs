/**
 * Public API surface.
 *
 *   import {
 *     search, translate, validate, models, scenes,
 *     resolveModelId, buildStudioDeeplink, fetchLiveCatalog, createMcpHandler,
 *   } from "awesome-ai-video-prompts";
 */
import {
  loadModels,
  loadModelsRegistry,
  loadScenes,
  getModel,
  resolveModelId,
  activeModels,
  retiredModels,
} from "./models.mjs";
import { searchScenes } from "./search.mjs";
import { translate } from "./translate.mjs";
import { validatePrompt, validateAll, countWords, countCJK } from "./validate.mjs";
import {
  loadLibrary,
  libraryIndex,
  searchLibrary,
  libraryRecord,
  attributionLines,
  corpusStats,
  analyzeRecord,
  loadFamilies,
  familyCoverage,
  unverifiedFamilies,
} from "./library.mjs";
import { analyzePrompt } from "./analyze.mjs";
import {
  buildStudioDeeplink,
  fetchLiveCatalog,
  resolveStudioModelSlug,
  ALLOWED_STUDIO_SLUGS,
  STUDIO_SURFACES,
} from "./deeplink.mjs";
import {
  createMcpHandler,
  startMcpServer,
  attachStdioTransport,
  MCP_TOOLS,
  MCP_RESOURCES,
} from "./mcp-server.mjs";

export const models = loadModels();
export const scenes = loadScenes();

export function search(query, options) {
  return searchScenes(query, scenes, options);
}

export function getScene(id) {
  const scene = scenes.find((s) => s.id === id);
  if (!scene) throw new Error(`Unknown scene "${id}"`);
  return scene;
}

export function promptFor(sceneId, modelId) {
  const scene = getScene(sceneId);
  const canonical = resolveModelId(modelId, models) ?? modelId;
  const entry = scene.prompts?.[canonical];
  if (!entry) throw new Error(`Scene "${sceneId}" has no prompt for "${modelId}"`);
  return entry;
}

export function validate(prompt, modelId, options) {
  return validatePrompt(prompt, modelId, models, options);
}

// --- imported third-party corpus (prompts/library.json) ---
export {
  loadLibrary,
  libraryIndex,
  searchLibrary,
  libraryRecord,
  attributionLines,
  corpusStats,
  analyzeRecord,
  analyzePrompt,
  loadFamilies,
  familyCoverage,
  unverifiedFamilies,
};

// --- core registry, translator, validator ---
export {
  translate,
  validateAll,
  countWords,
  countCJK,
  loadModelsRegistry,
  getModel,
  resolveModelId,
  activeModels,
  retiredModels,
};
export { parseLabeled, parseFourBlock, extractSemantics, renderFor } from "./translate.mjs";

// --- FreeCreate Studio deep-links & zero-dep MCP server ---
export {
  buildStudioDeeplink,
  fetchLiveCatalog,
  resolveStudioModelSlug,
  ALLOWED_STUDIO_SLUGS,
  STUDIO_SURFACES,
  createMcpHandler,
  startMcpServer,
  attachStdioTransport,
  MCP_TOOLS,
  MCP_RESOURCES,
};

export default {
  models,
  scenes,
  search,
  getScene,
  promptFor,
  validate,
  translate,
  validateAll,
  resolveModelId,
  buildStudioDeeplink,
  fetchLiveCatalog,
  createMcpHandler,
  startMcpServer,
  searchLibrary,
  libraryRecord,
  libraryIndex,
  corpusStats,
  analyzePrompt,
  familyCoverage,
};
