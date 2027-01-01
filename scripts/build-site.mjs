#!/usr/bin/env node
/**
 * Regenerate the static docs page that GitHub Pages serves.
 *
 * Deliberately ships zero-dependency, self-contained HTML + CSS + vanilla JS
 * with inline curated JSON and lazy-loaded imported library JSON:
 * zero build chain, zero runtime dependencies, deterministic output, and
 * works offline or via GitHub Pages.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadModelsRegistry, loadScenes } from "../src/models.mjs";
import { loadLibrary } from "../src/library.mjs";
import { MCP_TOOLS, MCP_RESOURCES } from "../src/mcp-server.mjs";
import { ALLOWED_STUDIO_SLUGS, STUDIO_SURFACES } from "../src/deeplink.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, "..", "site");

const registry = loadModelsRegistry();
const models = registry.models;
const scenes = loadScenes();
const library = loadLibrary();

const counts = {
  scenes: scenes.length,
  models: models.length,
  active: models.filter((m) => m.status === "active").length,
  curated: scenes.reduce((n, s) => n + Object.keys(s.prompts ?? {}).length, 0),
  imported: library.counts.records,
  sources: library.sources.length,
  mcpTools: MCP_TOOLS.length,
};

// The imported corpus is ~8 MB. Inlining it would slow mobile first paint,
// so it ships as a separate asset fetched on demand when Tab 2 opens.
const imported = library.prompts.map((p) => ({
  id: p.id,
  t: p.title,
  m: p.model,
  f: p.modelFamily,
  c: p.category,
  k: p.kind,
  l: p.language,
  s: p.sourceId,
  p: p.prompt,
  u: p.upstreamUrl,
  a: p.upstreamCredit,
  tier: p.upstreamTier,
}));

writeFileSync(path.join(siteDir, "library.json"), JSON.stringify({ imported }));

const payload = {
  updated: registry.updated,
  counts,
  models,
  scenes,
  sources: library.sources,
  bySource: library.bySource,
  byFamily: library.byFamily,
  byTier: library.byTier,
  mcpTools: MCP_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    annotations: t.annotations,
    required: t.inputSchema?.required ?? [],
    params: Object.keys(t.inputSchema?.properties ?? {}),
  })),
  mcpResources: MCP_RESOURCES,
  allowedSlugs: ALLOWED_STUDIO_SLUGS,
  surfaces: STUDIO_SURFACES,
};

const escHtml = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const modelTableRows = models
  .map((m) => {
    const statusBadge =
      m.status === "retired"
        ? `<span class="badge badge-danger">Retired ${escHtml(m.retiredOn ?? "")}</span>`
        : `<span class="badge badge-ok">Active · ${escHtml(m.latestVersion ?? "")}</span>`;
    const audioText = m.nativeAudio ? `Yes (${escHtml(m.audioMode)})` : `No (${escHtml(m.audioMode)})`;
    const strengths = (m.strengths ?? []).slice(0, 3).map(escHtml).join(" · ");
    const vendorDoc = m.sources?.[0]
      ? `<a class="table-link" href="${escHtml(m.sources[0])}" target="_blank" rel="noopener">Vendor docs ↗</a>`
      : "";
    const studioLink = m.freecreateUrl
      ? `<a class="table-link table-link-accent" href="${escHtml(m.freecreateUrl)}?utm_source=github&amp;utm_medium=pages&amp;utm_campaign=aivp_matrix" target="_blank" rel="noopener">${m.status === "retired" ? "Migrate on FreeCreate ↗" : "FreeCreate ↗"}</a>`
      : "";
    return `          <tr>
            <th scope="row">
              <div class="model-cell-name">${escHtml(m.name)}</div>
              <div class="model-cell-meta"><code>${escHtml(m.id)}</code> ${statusBadge}</div>
            </th>
            <td><code>${escHtml(m.format)}</code></td>
            <td>${audioText}</td>
            <td>${escHtml(m.durations)}</td>
            <td>${escHtml(m.resolutions)}</td>
            <td>${strengths}</td>
            <td><div class="table-links">${studioLink}${vendorDoc}</div></td>
          </tr>`;
  })
  .join("\n");

const mcpToolCardsHtml = MCP_TOOLS.map((tool) => {
  const openWorld = Boolean(tool.annotations?.openWorldHint);
  const props = Object.entries(tool.inputSchema?.properties ?? {});
  const required = new Set(tool.inputSchema?.required ?? []);
  const paramPills = props
    .map(
      ([k]) =>
        `<span class="param-pill${required.has(k) ? " is-req" : ""}">${escHtml(k)}${required.has(k) ? "*" : ""}</span>`,
    )
    .join("");
  return `        <article class="tool-card">
          <div class="tool-card-head">
            <code class="tool-name">${escHtml(tool.name)}</code>
            <div class="tool-badges">
              <span class="badge badge-ok">readOnlyHint</span>
              <span class="badge ${openWorld ? "badge-info" : "badge-neutral"}">${openWorld ? "openWorld: true" : "local-only"}</span>
            </div>
          </div>
          <p class="tool-desc">${escHtml(tool.description)}</p>
          <div class="tool-params">${paramPills}</div>
        </article>`;
}).join("\n");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<script>
try {
  var _s = localStorage.getItem("color-scheme");
  if (_s === "dark" || _s === "light") {
    document.querySelector('meta[name="color-scheme"]').content = _s;
  }
} catch (_) {}
</script>
<title>Awesome AI Video Prompts — ${counts.curated} Curated + ${counts.imported.toLocaleString("en-US")} Imported Prompts · MCP Ready</title>
<meta name="description" content="Cross-model AI video prompt library: ${counts.curated} curated prompts across ${counts.scenes} scenes and ${counts.models} models (${escHtml(registry.updated)}), ${counts.imported} attributed open-source prompts, structural translator, linter, and zero-dependency read-only MCP server.">
<meta property="og:title" content="Awesome AI Video Prompts · FreeCreate">
<meta property="og:description" content="${counts.curated} curated + ${counts.imported} imported prompts · ${counts.models} models · ${counts.mcpTools} read-only MCP tools · 0 deps · MIT">
<meta property="og:type" content="website">
<link rel="icon" href="https://freecreate.app/favicon.svg">
<style>
  @property --fade-start {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }
  @property --fade-end {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  :root {
    color-scheme: dark light;

    /* Raw dark studio tokens */
    --bg-dark: #07080d;
    --surface-dark: #0f111b;
    --surface-2-dark: #161a28;
    --surface-hover-dark: #1d2235;
    --topbar-dark: rgba(7, 8, 13, 0.82);
    --line-dark: rgba(255, 255, 255, 0.09);
    --line-strong-dark: rgba(255, 255, 255, 0.18);
    --text-dark: #f2f4fb;
    --muted-dark: #98a0b8;
    --accent-dark: #8b5cf6;
    --accent-2-dark: #38bdf8;
    --accent-soft-dark: rgba(139, 92, 246, 0.16);
    --ok-dark: #34d399;
    --ok-bg-dark: rgba(52, 211, 153, 0.13);
    --warn-dark: #fbbf24;
    --warn-bg-dark: rgba(251, 191, 36, 0.13);
    --danger-dark: #f87171;
    --danger-bg-dark: rgba(248, 113, 113, 0.14);
    --info-dark: #60a5fa;
    --info-bg-dark: rgba(96, 165, 250, 0.14);
    --scroll-track-dark: #0d1018;
    --scroll-thumb-dark: #343b52;

    /* Raw light studio tokens */
    --bg-light: #f6f7fb;
    --surface-light: #ffffff;
    --surface-2-light: #eef1f8;
    --surface-hover-light: #e5e9f5;
    --topbar-light: rgba(246, 247, 251, 0.86);
    --line-light: rgba(15, 23, 42, 0.10);
    --line-strong-light: rgba(15, 23, 42, 0.20);
    --text-light: #0f172a;
    --muted-light: #475569;
    --accent-light: #6d28d9;
    --accent-2-light: #0284c7;
    --accent-soft-light: rgba(109, 40, 217, 0.10);
    --ok-light: #047857;
    --ok-bg-light: rgba(5, 150, 105, 0.11);
    --warn-light: #b45309;
    --warn-bg-light: rgba(217, 119, 6, 0.12);
    --danger-light: #b91c1c;
    --danger-bg-light: rgba(220, 38, 38, 0.11);
    --info-light: #1d4ed8;
    --info-bg-light: rgba(37, 99, 235, 0.11);
    --scroll-track-light: #ebeff7;
    --scroll-thumb-light: #b5bfd4;

    /* Always-dark code tokens (component-specific color-scheme: dark) */
    --code-bg: #0a0c14;
    --code-header: #111524;
    --code-text: #e8ecf7;
    --code-muted: #8b95b3;
    --code-line: #1f253a;

    /* Default fallback tokens (dark) */
    --bg: var(--bg-dark);
    --surface: var(--surface-dark);
    --surface-2: var(--surface-2-dark);
    --surface-hover: var(--surface-hover-dark);
    --topbar: var(--topbar-dark);
    --line: var(--line-dark);
    --line-strong: var(--line-strong-dark);
    --text: var(--text-dark);
    --muted: var(--muted-dark);
    --accent: var(--accent-dark);
    --accent-2: var(--accent-2-dark);
    --accent-soft: var(--accent-soft-dark);
    --ok: var(--ok-dark);
    --ok-bg: var(--ok-bg-dark);
    --warn: var(--warn-dark);
    --warn-bg: var(--warn-bg-dark);
    --danger: var(--danger-dark);
    --danger-bg: var(--danger-bg-dark);
    --info: var(--info-dark);
    --info-bg: var(--info-bg-dark);
    --scroll-track: var(--scroll-track-dark);
    --scroll-thumb: var(--scroll-thumb-dark);

    --radius: 14px;
    --radius-sm: 10px;
    --font-sans: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;

    /* Reflect <meta name="color-scheme"> override back into CSS cascade */
    &:has(> head > meta[name="color-scheme"][content="dark"]) {
      color-scheme: dark;
    }
    &:has(> head > meta[name="color-scheme"][content="light"]) {
      color-scheme: light;
    }

    @media (prefers-color-scheme: light) {
      --bg: var(--bg-light);
      --surface: var(--surface-light);
      --surface-2: var(--surface-2-light);
      --surface-hover: var(--surface-hover-light);
      --topbar: var(--topbar-light);
      --line: var(--line-light);
      --line-strong: var(--line-strong-light);
      --text: var(--text-light);
      --muted: var(--muted-light);
      --accent: var(--accent-light);
      --accent-2: var(--accent-2-light);
      --accent-soft: var(--accent-soft-light);
      --ok: var(--ok-light);
      --ok-bg: var(--ok-bg-light);
      --warn: var(--warn-light);
      --warn-bg: var(--warn-bg-light);
      --danger: var(--danger-light);
      --danger-bg: var(--danger-bg-light);
      --info: var(--info-light);
      --info-bg: var(--info-bg-light);
      --scroll-track: var(--scroll-track-light);
      --scroll-thumb: var(--scroll-thumb-light);
    }

    @supports (color: light-dark(white, black)) {
      --bg: light-dark(var(--bg-light), var(--bg-dark));
      --surface: light-dark(var(--surface-light), var(--surface-dark));
      --surface-2: light-dark(var(--surface-2-light), var(--surface-2-dark));
      --surface-hover: light-dark(var(--surface-hover-light), var(--surface-hover-dark));
      --topbar: light-dark(var(--topbar-light), var(--topbar-dark));
      --line: light-dark(var(--line-light), var(--line-dark));
      --line-strong: light-dark(var(--line-strong-light), var(--line-strong-dark));
      --text: light-dark(var(--text-light), var(--text-dark));
      --muted: light-dark(var(--muted-light), var(--muted-dark));
      --accent: light-dark(var(--accent-light), var(--accent-dark));
      --accent-2: light-dark(var(--accent-2-light), var(--accent-2-dark));
      --accent-soft: light-dark(var(--accent-soft-light), var(--accent-soft-dark));
      --ok: light-dark(var(--ok-light), var(--ok-dark));
      --ok-bg: light-dark(var(--ok-bg-light), var(--ok-bg-dark));
      --warn: light-dark(var(--warn-light), var(--warn-dark));
      --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
      --danger: light-dark(var(--danger-light), var(--danger-dark));
      --danger-bg: light-dark(var(--danger-bg-light), var(--danger-bg-dark));
      --info: light-dark(var(--info-light), var(--info-dark));
      --info-bg: light-dark(var(--info-bg-light), var(--info-bg-dark));
      --scroll-track: light-dark(var(--scroll-track-light), var(--scroll-track-dark));
      --scroll-thumb: light-dark(var(--scroll-thumb-light), var(--scroll-thumb-dark));
    }

    accent-color: var(--accent);
    scrollbar-color: var(--scroll-thumb) var(--scroll-track);
  }

  /* Legacy scrollbar fallback for browsers without scrollbar-color */
  @supports not (scrollbar-color: auto) {
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: var(--scroll-track); }
    ::-webkit-scrollbar-thumb { background: var(--scroll-thumb); border-radius: 999px; }
  }

  /* Explicit light/dark override fallback for browsers without light-dark() */
  @supports not (color: light-dark(white, black)) {
    :root:has(> head > meta[name="color-scheme"][content="dark"]) {
      --bg: var(--bg-dark); --surface: var(--surface-dark); --surface-2: var(--surface-2-dark);
      --surface-hover: var(--surface-hover-dark); --topbar: var(--topbar-dark);
      --line: var(--line-dark); --line-strong: var(--line-strong-dark);
      --text: var(--text-dark); --muted: var(--muted-dark);
      --accent: var(--accent-dark); --accent-2: var(--accent-2-dark); --accent-soft: var(--accent-soft-dark);
    }
    :root:has(> head > meta[name="color-scheme"][content="light"]) {
      --bg: var(--bg-light); --surface: var(--surface-light); --surface-2: var(--surface-2-light);
      --surface-hover: var(--surface-hover-light); --topbar: var(--topbar-light);
      --line: var(--line-light); --line-strong: var(--line-strong-light);
      --text: var(--text-light); --muted: var(--muted-light);
      --accent: var(--accent-light); --accent-2: var(--accent-2-light); --accent-soft: var(--accent-soft-light);
    }
  }

  *, *::before, *::after { box-sizing: border-box; }

  html { scroll-behavior: smooth; }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
  }

  body {
    margin: 0;
    min-height: 100dvh;
    background: var(--bg);
    color: var(--text);
    font: 15px/1.6 var(--font-sans);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }

  a { color: inherit; }
  button, input, select, textarea { font: inherit; color: inherit; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  /* ---- Sticky Glass Topbar ---- */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 40;
    background: var(--topbar);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--line);
  }
  .topbar-inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0 20px;
    min-height: 60px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-size: 15px;
    flex: none;
  }
  .brand-mark {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: linear-gradient(135deg, #8b5cf6 0%, #38bdf8 100%);
    display: grid;
    place-items: center;
    color: #fff;
    font-size: 13px;
    font-weight: 800;
    box-shadow: 0 4px 14px rgba(139, 92, 246, 0.35);
  }
  .brand-ver {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    border: 1px solid var(--line);
  }
  .topbar-nav {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .topbar-nav button {
    background: transparent;
    border: 0;
    color: var(--muted);
    padding: 6px 10px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: color 0.15s ease, background-color 0.15s ease;
  }
  .topbar-nav button:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .nav-link {
    text-decoration: none;
    color: var(--muted);
    font-size: 13px;
    font-weight: 500;
    padding: 6px 10px;
    border-radius: 8px;
    transition: color 0.15s ease, background-color 0.15s ease;
  }
  .nav-link:hover {
    color: var(--text);
    background: var(--surface-2);
  }

  /* Two-state theme toggle (CSS-driven icon visibility, zero flash) */
  .theme-btn {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--surface);
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }
  .theme-btn:hover {
    background: var(--surface-hover);
    border-color: var(--line-strong);
  }
  .theme-btn .icon-sun { display: inline-flex; }
  .theme-btn .icon-moon { display: none; }
  @media (prefers-color-scheme: light) {
    :root:not(:has(> head > meta[name="color-scheme"][content="dark"])) .theme-btn .icon-sun { display: none; }
    :root:not(:has(> head > meta[name="color-scheme"][content="dark"])) .theme-btn .icon-moon { display: inline-flex; }
  }
  :root:has(> head > meta[name="color-scheme"][content="light"]) .theme-btn .icon-sun { display: none; }
  :root:has(> head > meta[name="color-scheme"][content="light"]) .theme-btn .icon-moon { display: inline-flex; }
  :root:has(> head > meta[name="color-scheme"][content="dark"]) .theme-btn .icon-sun { display: inline-flex; }
  :root:has(> head > meta[name="color-scheme"][content="dark"]) .theme-btn .icon-moon { display: none; }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 9px 16px;
    border-radius: 10px;
    text-decoration: none;
    font-weight: 600;
    font-size: 13.5px;
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }
  .btn:hover { background: var(--surface-hover); }
  .btn-primary {
    background: linear-gradient(135deg, #7c3aed 0%, #2563eb 100%);
    border-color: transparent;
    color: #ffffff;
    box-shadow: 0 4px 18px rgba(124, 58, 237, 0.28);
  }
  .btn-primary:hover {
    background: linear-gradient(135deg, #8b5cf6 0%, #3b82f6 100%);
  }
  .btn-sm {
    padding: 6px 12px;
    font-size: 12.5px;
    border-radius: 8px;
  }
  .btn-pill { border-radius: 999px; padding: 7px 14px; font-size: 13px; }

  @media (prefers-reduced-motion: no-preference) {
    .btn { transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease; }
    .btn:active { transform: translateY(1px); }
  }

  /* ---- Hero & Atmospheric Depth ---- */
  .hero-wrap {
    position: relative;
    overflow: hidden;
    border-bottom: 1px solid var(--line);
  }
  .hero-wrap::before {
    content: "";
    position: absolute;
    inset: -120px 0 auto;
    height: 440px;
    pointer-events: none;
    background:
      radial-gradient(600px 260px at 22% 18%, rgba(139, 92, 246, 0.18), transparent 72%),
      radial-gradient(540px 240px at 78% 12%, rgba(56, 189, 248, 0.13), transparent 70%);
  }
  .hero {
    position: relative;
    max-width: 1200px;
    margin: 0 auto;
    padding: 52px 20px 40px;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 12px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--accent);
    background: var(--accent-soft);
    border: 1px solid var(--line);
  }
  .eyebrow-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--ok);
  }
  h1 {
    margin: 16px 0 14px;
    font-size: clamp(32px, 5vw, 52px);
    line-height: 1.07;
    letter-spacing: -0.03em;
    max-width: 18ch;
  }
  .hero-accent {
    background: linear-gradient(120deg, var(--accent) 0%, var(--accent-2) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .lede {
    margin: 0;
    color: var(--muted);
    max-width: 68ch;
    font-size: 16.5px;
    line-height: 1.65;
  }
  .hero-cta {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 24px;
  }

  /* 6-card glass KPI strip */
  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 12px;
    margin-top: 32px;
  }
  .kpi {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 15px 16px;
  }
  .kpi b {
    display: block;
    font-size: 25px;
    line-height: 1.15;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
  }
  .kpi span {
    display: block;
    margin-top: 4px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
  }

  /* ---- Main Container & Accessible Tablist ---- */
  main {
    max-width: 1200px;
    margin: 0 auto;
    padding: 28px 20px 88px;
  }

  .tablist-shell {
    position: relative;
    border-bottom: 1px solid var(--line);
    margin-bottom: 24px;
  }
  .tabs-main {
    display: flex;
    align-items: stretch;
    gap: 4px;
    overflow-x: auto;
    scroll-snap-type: inline proximity;
    scroll-padding-inline: 2.5rem;
    scrollbar-width: none;
    --fade-size: 2.5rem;
    --fade-dir: right;
    --fade-start-pos: 0;
    --fade-end-pos: 100%;
    mask:
      linear-gradient(black, black) no-clip subtract,
      linear-gradient(to var(--fade-dir), black, transparent) var(--fade-start-pos) 0 / var(--fade-start) 100% no-repeat no-clip,
      linear-gradient(to var(--fade-dir), transparent, black) var(--fade-end-pos) 0 / var(--fade-end) 100% no-repeat no-clip;
    animation: reveal-fade-start linear both, hide-fade-end linear both;
    animation-timeline: scroll(self inline);
    animation-range: 0 var(--fade-size), calc(100% - var(--fade-size)) 100%;
  }
  .tabs-main::-webkit-scrollbar { display: none; }
  .tabs-main.more-start { --fade-start: var(--fade-size); }
  .tabs-main.more-end { --fade-end: var(--fade-size); }

  @keyframes reveal-fade-start {
    to { --fade-start: var(--fade-size); }
  }
  @keyframes hide-fade-end {
    from { --fade-end: var(--fade-size); }
  }

  .tabs-main [role="tab"] {
    position: relative;
    flex: none;
    scroll-snap-align: start;
    background: transparent;
    border: 0;
    color: var(--muted);
    padding: 12px 14px 14px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
    transition: color 0.15s ease;
  }
  .tabs-main [role="tab"]:hover { color: var(--text); }
  .tabs-main [role="tab"][aria-selected="true"] {
    color: var(--text);
  }
  /* WCAG 1.4.1 non-color active indicator via border on ::after (safe in Forced Colors Mode) */
  .tabs-main [role="tab"][aria-selected="true"]::after {
    content: "";
    position: absolute;
    inset: auto 10px 0 10px;
    border-block-end: 3px solid var(--accent);
    border-radius: 3px 3px 0 0;
  }
  .tab-count {
    font-size: 11.5px;
    font-weight: 600;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .tabs-main [role="tab"][aria-selected="true"] .tab-count {
    background: var(--accent-soft);
    color: var(--accent);
  }

  /* Tab panels: NEVER put padding/border/margin/bg on [role="tabpanel"] itself (hidden="until-found" rule) */
  .panels-host { display: block; }
  [role="tabpanel"] {
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .panel-inner { display: block; }

  /* ---- Toolbars & Form Controls ---- */
  .toolbar {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
    margin-bottom: 18px;
  }
  .field-input, .field-select, .field-textarea {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    padding: 9px 12px;
    font-size: 14px;
  }
  .field-input { flex: 1 1 260px; min-width: 180px; }
  .field-select { flex: 0 1 auto; max-width: 100%; }
  .field-textarea {
    width: 100%;
    min-height: 220px;
    resize: vertical;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.6;
  }
  .segmented {
    display: inline-flex;
    flex-wrap: wrap;
    max-width: 100%;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 3px;
    gap: 3px;
    flex: 0 1 auto;
  }
  .segmented button {
    border: 0;
    background: transparent;
    color: var(--muted);
    padding: 6px 12px;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .segmented button[aria-pressed="true"] {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16);
  }
  .diff-bar {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
    padding: 12px 14px;
    margin-bottom: 18px;
    border-radius: var(--radius-sm);
    background: var(--surface);
    border: 1px solid var(--line);
    font-size: 13px;
  }
  .diff-bar[hidden] { display: none; }
  .diff-bar label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    color: var(--muted);
  }
  .results-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-bottom: 14px;
    color: var(--muted);
    font-size: 13px;
  }

  /* ---- Badges & Pills ---- */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
  }
  .badge-neutral { background: var(--surface-2); color: var(--muted); border: 1px solid var(--line); }
  .badge-accent { background: var(--accent-soft); color: var(--accent); }
  .badge-ok { background: var(--ok-bg); color: var(--ok); }
  .badge-warn { background: var(--warn-bg); color: var(--warn); }
  .badge-danger { background: var(--danger-bg); color: var(--danger); }
  .badge-info { background: var(--info-bg); color: var(--info); }

  /* ---- Scene Cards & Prompt Code Blocks ---- */
  .cards-grid {
    display: grid;
    gap: 16px;
  }
  .cards-grid > * { min-width: 0; }
  article.card {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    padding: 16px 18px 12px;
  }
  .card-title {
    margin: 0;
    font-size: 16.5px;
    line-height: 1.3;
    letter-spacing: -0.015em;
  }
  .card-sub {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  .card-badges {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
    flex: none;
  }

  .model-pills {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 0 18px 12px;
    scrollbar-width: none;
  }
  .model-pills::-webkit-scrollbar { display: none; }
  .model-pills button {
    flex: none;
    background: var(--surface-2);
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 5px 11px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }
  .model-pills button:hover { color: var(--text); border-color: var(--line-strong); }
  .model-pills button[aria-selected="true"] {
    background: var(--accent);
    color: #ffffff;
    border-color: var(--accent);
  }

  /* Component-specific dark code surface (follows component-specific-light-dark-theme rule) */
  .code-frame {
    color-scheme: dark;
    background: var(--code-bg);
    color: var(--code-text);
    accent-color: var(--accent-dark);
    border-top: 1px solid var(--code-line);
    border-bottom: 1px solid var(--code-line);
  }
  .code-frame-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 8px 14px;
    background: var(--code-header);
    border-bottom: 1px solid var(--code-line);
    font-size: 12px;
    color: var(--code-muted);
  }
  .code-frame-meta {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-family: var(--font-mono);
  }
  .code-frame-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .code-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.06);
    color: #f2f4fb;
    white-space: nowrap;
  }
  .code-btn:hover { background: rgba(255, 255, 255, 0.13); }
  .code-btn-studio {
    background: linear-gradient(135deg, rgba(139, 92, 246, 0.9), rgba(37, 99, 235, 0.9));
    border-color: transparent;
    color: #ffffff;
  }
  .code-btn-studio:hover {
    background: linear-gradient(135deg, #8b5cf6, #3b82f6);
  }
  .code-btn.is-copied {
    background: rgba(52, 211, 153, 0.2);
    border-color: rgba(52, 211, 153, 0.5);
    color: #6ee7b7;
  }
  pre.code-block {
    color-scheme: dark;
    background: var(--code-bg);
    color: var(--code-text);
    accent-color: var(--accent-dark);
    margin: 0;
    padding: 15px 18px;
    overflow-x: auto;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.65;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .card-note {
    padding: 11px 18px;
    font-size: 13px;
    color: var(--muted);
    background: var(--surface);
  }
  .card-note strong { color: var(--text); font-weight: 600; }
  .card-note:empty { display: none; }

  /* Side-by-side Diff Grid */
  .diff-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-top: 1px solid var(--line);
  }
  .diff-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .diff-col + .diff-col {
    border-left: 1px solid var(--line);
  }
  .diff-col .code-frame {
    border-top: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }
  .diff-col pre.code-block { flex: 1 1 auto; }

  /* Native collapsible Scene Anchor (<details>) */
  details.anchor-box {
    border-top: 1px solid var(--line);
    background: var(--surface-2);
  }
  details.anchor-box summary {
    padding: 10px 18px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  details.anchor-box summary::-webkit-details-marker { display: none; }
  details.anchor-box summary::after {
    content: "▸";
    font-size: 12px;
  }
  details.anchor-box[open] summary::after { content: "▾"; }
  .anchor-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px 16px;
    padding: 0 18px 14px;
    font-size: 12.5px;
  }
  .anchor-item dt {
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    font-size: 11px;
    color: var(--accent);
    margin-bottom: 2px;
  }
  .anchor-item dd { margin: 0; color: var(--text); }

  .credit-bar {
    padding: 10px 18px;
    font-size: 12px;
    color: var(--muted);
    border-top: 1px solid var(--line);
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
  }
  .credit-bar a { text-decoration: underline; text-underline-offset: 2px; }

  /* ---- Translator & Linter Playground ---- */
  .sample-chips {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  .chip-btn {
    background: var(--surface);
    border: 1px solid var(--line-strong);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
  }
  .chip-btn:hover { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  .playground-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
    align-items: start;
  }
  .pane {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 18px;
    min-width: 0;
  }
  .pane-title {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .pane-controls {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 12px;
  }
  .field-label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .pane-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 12px;
  }
  .score-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--line);
    margin: 14px 0 10px;
  }
  .score-big {
    font-size: 22px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .issues-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .issue-item {
    padding: 9px 12px;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    font-size: 13px;
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .warn-box {
    margin-top: 10px;
    padding: 10px 12px;
    border-radius: 9px;
    background: var(--warn-bg);
    color: var(--warn);
    font-size: 12.5px;
  }
  .warn-box:empty { display: none; }

  /* ---- MCP & Deep-Links Tab ---- */
  .mcp-layout {
    display: grid;
    gap: 20px;
  }
  .mcp-layout > * { min-width: 0; }
  .safety-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 18px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    min-width: 0;
  }
  .safety-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .tools-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(310px, 100%), 1fr));
    gap: 14px;
  }
  .tool-card {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .tool-card-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    flex-wrap: wrap;
  }
  .tool-name {
    font-family: var(--font-mono);
    font-size: 13.5px;
    font-weight: 700;
    color: var(--accent);
    overflow-wrap: anywhere;
  }
  .tool-badges { display: inline-flex; gap: 5px; flex-wrap: wrap; }
  .tool-desc { margin: 0; font-size: 13.5px; color: var(--muted); }
  .tool-params { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
  .param-pill {
    font-family: var(--font-mono);
    font-size: 11.5px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .param-pill.is-req { color: var(--text); border-color: var(--line-strong); }

  /* ---- Responsive Model Capability Matrix Table ---- */
  .table-wrapper {
    overflow: auto;
    max-inline-size: 100%;
    max-block-size: min(680px, 78vh);
    container-type: inline-size;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .matrix-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13.5px;
    text-align: left;
    --label-2: "Format";
    --label-3: "Native Audio";
    --label-4: "Durations";
    --label-5: "Resolutions";
    --label-6: "Key Strengths";
    --label-7: "Links";
  }
  .matrix-table caption {
    caption-side: top;
    text-align: left;
    padding: 14px 18px;
    font-size: 13px;
    color: var(--muted);
    background: var(--surface);
    border-bottom: 1px solid var(--line);
  }
  .matrix-table thead {
    position: sticky;
    inset-block-start: 0;
    z-index: 2;
  }
  .matrix-table thead th {
    background: var(--surface-2);
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 12px 14px;
    border-bottom: 1px solid var(--line-strong);
    white-space: nowrap;
  }
  .matrix-table tbody th,
  .matrix-table tbody td {
    padding: 13px 14px;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  .matrix-table tbody th {
    position: sticky;
    inset-inline-start: 0;
    z-index: 1;
    background: var(--surface);
    min-width: 195px;
  }
  .matrix-table tbody tr:last-child th,
  .matrix-table tbody tr:last-child td { border-bottom: 0; }
  .model-cell-name { font-weight: 700; font-size: 14px; margin-bottom: 4px; }
  .model-cell-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
  .table-links { display: flex; flex-direction: column; gap: 5px; white-space: nowrap; }
  .table-link {
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    color: var(--muted);
  }
  .table-link:hover { text-decoration: underline; color: var(--text); }
  .table-link-accent { color: var(--accent); }

  /* Container-query stacked mobile card layout (< 680px) */
  @container (width < 680px) {
    .matrix-table, .matrix-table thead, .matrix-table tbody,
    .matrix-table tr, .matrix-table th, .matrix-table td {
      display: block;
    }
    .matrix-table thead { display: none; }
    .matrix-table tbody { padding: 12px; display: grid; gap: 12px; }
    .matrix-table tbody tr {
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      overflow: hidden;
      background: var(--surface);
    }
    .matrix-table tbody th {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      background: var(--surface-2);
      border-bottom: 1px solid var(--line);
      min-width: 0;
    }
    .matrix-table tbody td {
      padding: 9px 14px;
      border-bottom: 1px solid var(--line);
    }
    .matrix-table tbody td::before {
      display: block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin-bottom: 2px;
    }
    .matrix-table tbody td:nth-child(2)::before { content: var(--label-2); }
    .matrix-table tbody td:nth-child(3)::before { content: var(--label-3); }
    .matrix-table tbody td:nth-child(4)::before { content: var(--label-4); }
    .matrix-table tbody td:nth-child(5)::before { content: var(--label-5); }
    .matrix-table tbody td:nth-child(6)::before { content: var(--label-6); }
    .matrix-table tbody td:nth-child(7)::before { content: var(--label-7); }
    .table-links { flex-direction: row; gap: 12px; flex-wrap: wrap; }
  }

  /* ---- Misc & Footer ---- */
  .empty {
    text-align: center;
    padding: 40px 20px;
    color: var(--muted);
    background: var(--surface);
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius);
  }
  .more-btn {
    display: block;
    margin: 20px auto 0;
  }
  .sources-card {
    margin-top: 24px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 16px 18px;
  }
  .sources-card h3 { margin: 0 0 10px; font-size: 14px; }
  .sources-list {
    margin: 0;
    padding-left: 18px;
    color: var(--muted);
    font-size: 13px;
    display: grid;
    gap: 5px;
    overflow-wrap: anywhere;
  }
  footer.site-footer {
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
  .footer-inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 32px 20px 56px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 20px;
    color: var(--muted);
    font-size: 13px;
  }
  .footer-links {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: center;
  }
  .footer-links a {
    text-decoration: none;
    color: var(--text);
    font-weight: 500;
  }
  .footer-links a:hover { color: var(--accent); text-decoration: underline; }

  /* ---- Responsive Breakpoints ---- */
  @media (max-width: 960px) {
    .topbar-nav { display: none; }
    .kpi-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .playground-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 720px) {
    .diff-grid { grid-template-columns: 1fr; }
    .diff-col + .diff-col { border-left: 0; border-top: 1px solid var(--line); }
    .pane-controls { grid-template-columns: 1fr; }
  }
  @media (max-width: 560px) {
    .topbar-inner { padding: 0 14px; gap: 8px; }
    .nav-link-hide-sm { display: none; }
    .brand-ver { display: none; }
    .hero { padding: 34px 14px 28px; }
    main { padding: 20px 14px 64px; }
    .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .card-head { flex-direction: column; }
    .card-badges { justify-content: flex-start; }
  }
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="#top">
      <span class="brand-mark" aria-hidden="true">FC</span>
      <span>FreeCreate · AIVP</span>
      <span class="brand-ver">v2.1</span>
    </a>
    <nav class="topbar-nav" aria-label="Quick sections">
      <button type="button" data-jump="curated">Scenes</button>
      <button type="button" data-jump="imported">Library</button>
      <button type="button" data-jump="playground">Translator</button>
      <button type="button" data-jump="mcp">MCP</button>
      <button type="button" data-jump="matrix">Models</button>
    </nav>
    <div class="topbar-actions">
      <a class="nav-link nav-link-hide-sm" href="https://freecreate.app/mcp" target="_blank" rel="noopener">MCP Docs</a>
      <a class="nav-link nav-link-hide-sm" href="https://github.com/FreeCreateApp/awesome-ai-video-prompts" target="_blank" rel="noopener">GitHub</a>
      <button type="button" id="theme-toggle" class="theme-btn" aria-label="Toggle color theme">
        <span class="icon-sun" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
        </span>
        <span class="icon-moon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </span>
      </button>
      <a class="btn btn-primary btn-pill" href="https://freecreate.app/video?utm_source=github&amp;utm_medium=pages&amp;utm_campaign=aivp_header" target="_blank" rel="noopener">Open Studio →</a>
    </div>
  </div>
</header>

<section class="hero-wrap" id="top">
  <div class="hero">
    <div class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span> Open Source · MIT · Updated ${escHtml(registry.updated)} · MCP Ready</div>
    <h1>Awesome AI <span class="hero-accent">Video Prompts</span></h1>
    <p class="lede">
      Diff how <strong>${counts.models} video models</strong> actually want to be prompted across
      <strong>${counts.scenes} curated scenes</strong> (${counts.curated} prompts), search
      <strong>${counts.imported.toLocaleString("en-US")} attributed open-source prompts</strong>,
      translate &amp; lint in your browser, or connect our zero-dependency read-only MCP server to Claude Desktop, Cursor, and VS Code.
    </p>
    <div class="hero-cta">
      <a class="btn btn-primary" href="https://freecreate.app/video?utm_source=github&amp;utm_medium=pages&amp;utm_campaign=aivp_hero" target="_blank" rel="noopener">Try in FreeCreate Studio →</a>
      <a class="btn" href="https://freecreate.app/mcp" target="_blank" rel="noopener">Read MCP Guide</a>
      <a class="btn" href="https://github.com/FreeCreateApp/awesome-ai-video-prompts" target="_blank" rel="noopener">GitHub Repo</a>
    </div>

    <div class="kpi-strip" aria-label="Dataset metrics">
      <div class="kpi"><b>${counts.curated}</b><span>Curated Prompts</span></div>
      <div class="kpi"><b>${counts.scenes}</b><span>Curated Scenes</span></div>
      <div class="kpi"><b>${counts.imported.toLocaleString("en-US")}</b><span>Imported Prompts</span></div>
      <div class="kpi"><b>${counts.models}</b><span>Model Profiles</span></div>
      <div class="kpi"><b>${counts.mcpTools}</b><span>Read-Only MCP Tools</span></div>
      <div class="kpi"><b>0</b><span>Runtime Deps</span></div>
    </div>
  </div>
</section>

<main id="workspace">
  <div class="tablist-shell">
    <div class="tabs-main" id="main-tablist" role="tablist" aria-label="Prompt library views">
      <button type="button" role="tab" id="tab-curated" data-view="curated" aria-selected="true" tabindex="0">Curated Scenes <span class="tab-count">${counts.curated}</span></button>
      <button type="button" role="tab" id="tab-imported" data-view="imported" aria-selected="false" tabindex="-1">Imported Library <span class="tab-count">${counts.imported.toLocaleString("en-US")}</span></button>
      <button type="button" role="tab" id="tab-playground" data-view="playground" aria-selected="false" tabindex="-1">Translator &amp; Linter <span class="tab-count">Live</span></button>
      <button type="button" role="tab" id="tab-mcp" data-view="mcp" aria-selected="false" tabindex="-1">MCP &amp; Deep-Links <span class="tab-count">${counts.mcpTools} tools</span></button>
      <button type="button" role="tab" id="tab-matrix" data-view="matrix" aria-selected="false" tabindex="-1">Model Matrix <span class="tab-count">${escHtml(registry.updated)}</span></button>
    </div>
  </div>

  <div class="panels-host">
    <!-- TAB 1: CURATED SCENES -->
    <div role="tabpanel" id="panel-curated" aria-labelledby="tab-curated">
      <div class="panel-inner">
        <div class="toolbar">
          <input class="field-input" id="q" type="search" placeholder="Search ${counts.scenes} scenes — 'turnaround', 'extension', 'runway', 'architectural', 'wuxia'…" autocomplete="off">
          <select class="field-select" id="cat" aria-label="Filter by category"><option value="">All categories</option></select>
          <select class="field-select" id="model" aria-label="Filter by model"><option value="">All models</option></select>
          <div class="segmented" role="group" aria-label="Comparison view mode">
            <button type="button" id="mode-single" aria-pressed="true">Single Model</button>
            <button type="button" id="mode-diff" aria-pressed="false">Side-by-Side Diff</button>
          </div>
        </div>
        <div class="diff-bar" id="diff-bar" hidden>
          <label>Model A <select class="field-select" id="diff-a"></select></label>
          <span aria-hidden="true">vs</span>
          <label>Model B <select class="field-select" id="diff-b"></select></label>
          <button type="button" class="btn btn-sm" id="diff-swap">Swap A ↔ B</button>
        </div>
        <div class="results-bar"><span id="curated-count"></span><span>Every Studio deep link opens with <code>auto_submit=false</code> (zero credits spent).</span></div>
        <div class="cards-grid" id="grid"></div>
        <div class="empty" id="empty" hidden>No curated scenes match your filter.</div>
      </div>
    </div>

    <!-- TAB 2: IMPORTED LIBRARY -->
    <div role="tabpanel" id="panel-imported" aria-labelledby="tab-imported" hidden="until-found">
      <div class="panel-inner">
        <div class="toolbar">
          <input class="field-input" id="lq" type="search" placeholder="Search ${counts.imported.toLocaleString("en-US")} imported prompts — title, model, tags, body…" autocomplete="off">
          <select class="field-select" id="lfam" aria-label="Filter by model family"><option value="">All model families</option></select>
          <select class="field-select" id="lsrc" aria-label="Filter by upstream source"><option value="">All sources</option></select>
          <select class="field-select" id="ltier" aria-label="Filter by confidence tier"><option value="">All confidence tiers</option></select>
          <select class="field-select" id="lkind" aria-label="Filter by prompt kind">
            <option value="">Prompts + snippets</option>
            <option value="prompt">Full prompts only</option>
            <option value="snippet">Snippets only</option>
          </select>
        </div>
        <div class="results-bar"><span id="lib-count">Ready to load ${counts.imported.toLocaleString("en-US")} attributed prompts</span><span>Upstream license &amp; confidence tier preserved verbatim.</span></div>
        <div class="cards-grid" id="lgrid"></div>
        <div class="empty" id="lempty" hidden>No imported prompts match your filter.</div>
        <button type="button" class="btn more-btn" id="lmore" hidden>Load more</button>
        <div class="sources-card">
          <h3>Upstream Open-Source Collections (${counts.sources} MIT repositories)</h3>
          <ul class="sources-list" id="lsources"></ul>
        </div>
      </div>
    </div>

    <!-- TAB 3: TRANSLATOR & LINTER PLAYGROUND -->
    <div role="tabpanel" id="panel-playground" aria-labelledby="tab-playground" hidden="until-found">
      <div class="panel-inner">
        <div class="sample-chips" aria-label="Load example prompts">
          <button type="button" class="chip-btn" data-sample="sora-kling">Sora 2 → Kling 4.5 (Wuxia)</button>
          <button type="button" class="chip-btn" data-sample="sora-veo">Sora 2 → Veo 3.1 (Product Hero)</button>
          <button type="button" class="chip-btn" data-sample="kling-wan">Kling 4.5 → Wan 3.0 (Runway Lookbook)</button>
          <button type="button" class="chip-btn" data-sample="r2v-kling">Sora 2 → Seedance 2.6 (Turnaround R2V)</button>
          <button type="button" class="chip-btn" data-sample="ext-veo">Kling 4.5 → Veo 3.1 (Clip Extension)</button>
          <button type="button" class="chip-btn" data-sample="lint-bad">Lint Demo: Contradictions + Placeholder</button>
        </div>
        <div class="playground-grid">
          <section class="pane" aria-label="Source prompt input">
            <h2 class="pane-title">Source Prompt</h2>
            <div class="pane-controls">
              <label class="field-label">From Model <select class="field-select" id="pg-from"></select></label>
              <label class="field-label">To Model <select class="field-select" id="pg-to"></select></label>
              <label class="field-label">Workflow Kind
                <select class="field-select" id="pg-kind">
                  <option value="text-to-video">text-to-video</option>
                  <option value="image-to-video">image-to-video</option>
                  <option value="motion-control">motion-control</option>
                  <option value="reference-to-video">reference-to-video</option>
                  <option value="video-extension">video-extension</option>
                </select>
              </label>
            </div>
            <textarea class="field-textarea" id="pg-input" placeholder="Paste a labeled prompt (Sora 2, Kling 4.5, Wan 3.0) or prose prompt to translate and lint…"></textarea>
            <div class="pane-actions">
              <button type="button" class="btn btn-primary btn-sm" id="pg-run">Translate &amp; Lint</button>
              <button type="button" class="btn btn-sm" id="pg-swap">Swap Models</button>
              <button type="button" class="btn btn-sm" id="pg-clear">Clear</button>
            </div>
          </section>

          <section class="pane" aria-label="Translated output and linter diagnostics">
            <h2 class="pane-title">
              <span>Target Output &amp; Lint</span>
              <span id="pg-det-badge" class="badge badge-neutral">Waiting</span>
            </h2>
            <div class="code-frame" style="border-radius: 10px; overflow: hidden; border: 1px solid var(--code-line);">
              <div class="code-frame-bar">
                <span class="code-frame-meta" id="pg-target-meta">Target output</span>
                <div class="code-frame-actions">
                  <button type="button" class="code-btn" id="pg-copy">Copy</button>
                  <a class="code-btn code-btn-studio" id="pg-studio" href="https://freecreate.app/video" target="_blank" rel="noopener">Open in Studio ↗</a>
                </div>
              </div>
              <pre class="code-block" id="pg-output"></pre>
            </div>
            <div class="warn-box" id="pg-warnings"></div>
            <div class="score-row">
              <div>
                <div style="font-size:12px;color:var(--muted);font-weight:600;">LINTER SCORE</div>
                <div class="score-big" id="pg-score">—</div>
              </div>
              <div id="pg-status-pills" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
            </div>
            <ul class="issues-list" id="pg-issues"></ul>
          </section>
        </div>
      </div>
    </div>

    <!-- TAB 4: MCP SETUP & DEEP-LINKS -->
    <div role="tabpanel" id="panel-mcp" aria-labelledby="tab-mcp" hidden="until-found">
      <div class="panel-inner">
        <div class="mcp-layout">
          <div class="safety-banner">
            <div>
              <strong>Zero-Dependency Read-Only MCP Server (<code>aivp mcp</code>)</strong>
              <div style="font-size:13px;color:var(--muted);margin-top:3px;">
                JSON-RPC 2.0 over stdio (both NDJSON &amp; Content-Length framing). No API keys, no OAuth, no mutations.
              </div>
            </div>
            <div class="safety-pills">
              <span class="badge badge-ok">readOnlyHint: true</span>
              <span class="badge badge-ok">destructiveHint: false</span>
              <span class="badge badge-info">auto_submit: false</span>
              <span class="badge badge-accent">0 runtime deps</span>
            </div>
          </div>

          <section class="pane">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
              <h2 class="pane-title" style="margin:0;">Client Configuration</h2>
              <div class="segmented" role="group" aria-label="MCP client selector" id="mcp-client-switch">
                <button type="button" data-client="claude" aria-pressed="true">Claude Desktop</button>
                <button type="button" data-client="cursor" aria-pressed="false">Cursor IDE</button>
                <button type="button" data-client="vscode" aria-pressed="false">VS Code</button>
                <button type="button" data-client="cli" aria-pressed="false">CLI / Pipe</button>
              </div>
            </div>
            <div class="code-frame" style="border-radius:10px;overflow:hidden;border:1px solid var(--code-line);">
              <div class="code-frame-bar">
                <span class="code-frame-meta" id="mcp-config-path">claude_desktop_config.json</span>
                <div class="code-frame-actions">
                  <button type="button" class="code-btn" id="mcp-copy">Copy Config</button>
                  <a class="code-btn code-btn-studio" href="https://freecreate.app/mcp" target="_blank" rel="noopener">Hosted MCP Docs ↗</a>
                </div>
              </div>
              <pre class="code-block" id="mcp-config-code"></pre>
            </div>
            <div style="margin-top:12px;display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--muted);">
              <span>Live AI Catalog: <a href="https://freecreate.app/.well-known/ai-catalog.json" target="_blank" rel="noopener" style="color:var(--accent);">freecreate.app/.well-known/ai-catalog.json ↗</a></span>
              <span>Resources: <code>aivp://models</code> · <code>aivp://scenes</code> · <code>aivp://translation-guide</code></span>
            </div>
          </section>

          <section>
            <h2 style="font-size:16px;margin:0 0 12px;">7 Read-Only MCP Tools</h2>
            <div class="tools-grid">
${mcpToolCardsHtml}
            </div>
          </section>

          <section class="pane">
            <h2 class="pane-title">Interactive FreeCreate Studio Deep-Link Builder</h2>
            <p style="margin:0 0 12px;font-size:13px;color:var(--muted);">
              Generates allowlisted stateless deep links with sanitized prompts (capped at 2,000 chars). Opening a link pre-fills FreeCreate Studio without auto-submitting or spending credits.
            </p>
            <div class="toolbar" style="margin-bottom:10px;">
              <select class="field-select" id="dl-model" aria-label="Deep link model"></select>
              <select class="field-select" id="dl-surface" aria-label="Deep link surface">
                <option value="video">/video (Video Studio)</option>
                <option value="i2v">/image-to-video-generator (Image to Video)</option>
                <option value="reference">/reference-to-video (Reference to Video)</option>
                <option value="extend">/ai-video-extender (Clip Extender)</option>
                <option value="motion">/motion-control-ai (Motion Control)</option>
                <option value="image">/generate (Image Studio)</option>
                <option value="sticker">/ai-sticker-generator (Stickers)</option>
              </select>
              <input class="field-input" id="dl-prompt" type="text" value="A cantilevered cedar-and-glass pavilion beside a reflection pool shifts from golden afternoon sun into cobalt blue-hour dusk, slow 24mm push-in, coastal breeze, no music." aria-label="Deep link prompt">
            </div>
            <div class="code-frame" style="border-radius:10px;overflow:hidden;border:1px solid var(--code-line);">
              <div class="code-frame-bar">
                <span class="code-frame-meta" id="dl-meta">auto_submit: false · requires_user_click_to_spend_credits: true</span>
                <div class="code-frame-actions">
                  <button type="button" class="code-btn" id="dl-copy">Copy URL</button>
                  <a class="code-btn code-btn-studio" id="dl-open" href="https://freecreate.app/video" target="_blank" rel="noopener">Test Deep Link ↗</a>
                </div>
              </div>
              <pre class="code-block" id="dl-url"></pre>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- TAB 5: MODEL CAPABILITY MATRIX -->
    <div role="tabpanel" id="panel-matrix" aria-labelledby="tab-matrix" hidden="until-found">
      <div class="panel-inner">
        <div tabindex="0" role="region" aria-labelledby="model-matrix-caption" class="table-wrapper">
          <table class="matrix-table">
            <caption id="model-matrix-caption">
              Verified AI video model profiles as of <strong>${escHtml(registry.updated)}</strong> — canonical IDs stay backward-compatible while CLI, API, and MCP resolve modern aliases (<code>kling-4.5</code>, <code>seedance-2.6</code>, <code>wan-3.0</code>, <code>omni-1.2-flash</code>, <code>minimax-h3</code>, <code>happyhorse-1.1</code>).
            </caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Format Family</th>
                <th scope="col">Native Audio</th>
                <th scope="col">Durations</th>
                <th scope="col">Resolutions</th>
                <th scope="col">Key Strengths</th>
                <th scope="col">Links</th>
              </tr>
            </thead>
            <tbody>
${modelTableRows}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</main>

<footer class="site-footer">
  <div class="footer-inner">
    <div>
      <strong>Awesome AI Video Prompts</strong> · MIT License · Updated ${escHtml(registry.updated)}<br>
      Curated prompts are original to this repo; imported prompts retain upstream licenses &amp; attribution (<code>aivp credits</code>).
    </div>
    <div class="footer-links">
      <a href="https://freecreate.app" target="_blank" rel="noopener">freecreate.app</a>
      <a href="https://freecreate.app/mcp" target="_blank" rel="noopener">MCP Docs</a>
      <a href="https://github.com/FreeCreateApp" target="_blank" rel="noopener">GitHub</a>
      <a href="https://youtube.com/@FreeCreateApp" target="_blank" rel="noopener">YouTube</a>
      <a href="https://x.com/FreeCreateApp" target="_blank" rel="noopener">X</a>
    </div>
  </div>
</footer>

<script id="data" type="application/json">${JSON.stringify(payload).replace(/</g, "\\u003c")}</script>
<script>
(() => {
  const DATA = JSON.parse(document.getElementById("data").textContent);
  const { models, scenes, sources, counts, bySource, byTier, allowedSlugs, surfaces } = DATA;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const modelMap = new Map(models.map((m) => [m.id, m]));
  const countWords = (text) => String(text ?? "").trim().split(/\\s+/).filter(Boolean).length;
  const countCJK = (text) => (String(text ?? "").match(/[\\u4e00-\\u9fff]/g) || []).length;

  // ---- Theme toggle (dark-mode-toggle two-state diverge-on-store pattern) ----
  const themeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeBtn = document.getElementById("theme-toggle");
  const mqlDark = window.matchMedia("(prefers-color-scheme: dark)");

  function systemScheme() { return mqlDark.matches ? "dark" : "light"; }
  function renderedScheme() {
    const c = themeMeta.content.trim();
    return c === "dark" || c === "light" ? c : systemScheme();
  }
  function syncThemeLabel() {
    const next = renderedScheme() === "dark" ? "light" : "dark";
    themeBtn.setAttribute("aria-label", "Switch to " + next + " theme");
    themeBtn.title = "Switch to " + next + " theme";
  }
  themeBtn.addEventListener("click", () => {
    const target = renderedScheme() === "dark" ? "light" : "dark";
    try {
      if (target === systemScheme()) {
        localStorage.removeItem("color-scheme");
        themeMeta.content = "dark light";
      } else {
        localStorage.setItem("color-scheme", target);
        themeMeta.content = target;
      }
    } catch (_) {
      themeMeta.content = target;
    }
    syncThemeLabel();
  });
  window.addEventListener("storage", (ev) => {
    if (ev.key === "color-scheme") {
      themeMeta.content = ev.newValue === "dark" || ev.newValue === "light" ? ev.newValue : "dark light";
      syncThemeLabel();
    }
  });
  mqlDark.addEventListener("change", syncThemeLabel);
  syncThemeLabel();

  // ---- Copy helper ----
  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    if (btn) {
      const orig = btn.dataset.origLabel || btn.textContent;
      btn.dataset.origLabel = orig;
      btn.textContent = "Copied ✓";
      btn.classList.add("is-copied");
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(() => {
        btn.textContent = orig;
        btn.classList.remove("is-copied");
      }, 1500);
    }
  }

  // ---- Stateless FreeCreate Studio deep-link builder ----
  const FAMILY_TO_SLUG = {
    seedance: "seedance-2-6",
    kling: "kling-4-5",
    veo: "veo-3-1",
    wan: "wan-3-0",
    minimax: "minimax-h3",
    hailuo: "minimax-h3",
    happyhorse: "happyhorse-1-1",
    "gemini-omni": "omni-1-2-flash",
    runway: "omni-flash",
    vidu: "vidu-q3-pro",
    pixverse: "pixverse-v7",
  };
  function studioDeepLink(slug, prompt, surface, campaign) {
    const safeSlug = allowedSlugs.includes(slug) ? slug : "veo-3-1";
    const pathName = surfaces[surface] || "/video";
    const cleanPrompt = String(prompt ?? "")
      .replace(/\\r\\n?/g, "\\n")
      .replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]+/g, "")
      .trim()
      .slice(0, 2000);
    const u = new URL(pathName, "https://freecreate.app");
    u.searchParams.set("model", safeSlug);
    if (cleanPrompt) u.searchParams.set("prompt", cleanPrompt);
    u.searchParams.set("utm_source", "github");
    u.searchParams.set("utm_medium", "pages");
    if (campaign) u.searchParams.set("utm_campaign", campaign);
    return u.toString();
  }

  // ---- Accessible Tablist (roving tabindex + arrows + hidden="until-found" beforematch) ----
  const tablist = document.getElementById("main-tablist");
  const mainTabs = [...tablist.querySelectorAll('[role="tab"]')];
  const panels = new Map(mainTabs.map((t) => [t.dataset.view, document.getElementById("panel-" + t.dataset.view)]));

  function activateTab(view, { focus = false } = {}) {
    const targetTab = mainTabs.find((t) => t.dataset.view === view) || mainTabs[0];
    for (const tab of mainTabs) {
      const selected = tab === targetTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = panels.get(tab.dataset.view);
      if (panel) {
        if (selected) panel.removeAttribute("hidden");
        else panel.hidden = "until-found";
      }
    }
    if (focus) targetTab.focus();
    targetTab.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (targetTab.dataset.view === "imported") ensureImported();
  }

  for (const tab of mainTabs) {
    tab.addEventListener("click", () => activateTab(tab.dataset.view));
    tab.addEventListener("keydown", (ev) => {
      const idx = mainTabs.indexOf(tab);
      if (ev.key === "ArrowRight") { ev.preventDefault(); activateTab(mainTabs[(idx + 1) % mainTabs.length].dataset.view, { focus: true }); }
      else if (ev.key === "ArrowLeft") { ev.preventDefault(); activateTab(mainTabs[(idx - 1 + mainTabs.length) % mainTabs.length].dataset.view, { focus: true }); }
      else if (ev.key === "Home") { ev.preventDefault(); activateTab(mainTabs[0].dataset.view, { focus: true }); }
      else if (ev.key === "End") { ev.preventDefault(); activateTab(mainTabs[mainTabs.length - 1].dataset.view, { focus: true }); }
    });
  }
  for (const [view, panel] of panels.entries()) {
    panel.addEventListener("beforematch", () => activateTab(view));
  }
  document.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activateTab(btn.dataset.jump);
      document.getElementById("workspace").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });

  // Scroll-fade fallback when scroll-driven animations are not supported
  if (!CSS.supports("animation-timeline", "scroll()")) {
    const firstTab = mainTabs[0];
    const lastTab = mainTabs[mainTabs.length - 1];
    if (firstTab && lastTab && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          tablist.classList.toggle(e.target === firstTab ? "more-start" : "more-end", e.intersectionRatio < 1);
        }
      }, { root: tablist, threshold: 1, rootMargin: "1px" });
      io.observe(firstTab);
      io.observe(lastTab);
    }
  }

  // ---- TAB 1: CURATED SCENES (Single + Side-by-Side Diff) ----
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const curatedCountEl = document.getElementById("curated-count");
  const q = document.getElementById("q");
  const cat = document.getElementById("cat");
  const modelSel = document.getElementById("model");
  const modeSingleBtn = document.getElementById("mode-single");
  const modeDiffBtn = document.getElementById("mode-diff");
  const diffBar = document.getElementById("diff-bar");
  const diffASel = document.getElementById("diff-a");
  const diffBSel = document.getElementById("diff-b");
  const diffSwapBtn = document.getElementById("diff-swap");
  let diffMode = false;

  for (const c of [...new Set(scenes.map((s) => s.category))].sort()) {
    cat.insertAdjacentHTML("beforeend", '<option value="' + esc(c) + '">' + esc(c) + "</option>");
  }
  for (const m of models) {
    const label = m.name + (m.status === "retired" ? " (retired)" : "");
    modelSel.insertAdjacentHTML("beforeend", '<option value="' + esc(m.id) + '">' + esc(label) + "</option>");
    diffASel.insertAdjacentHTML("beforeend", '<option value="' + esc(m.id) + '">' + esc(label) + "</option>");
    diffBSel.insertAdjacentHTML("beforeend", '<option value="' + esc(m.id) + '">' + esc(label) + "</option>");
  }
  diffASel.value = "kling-3.0";
  diffBSel.value = "veo-3.1";

  function surfaceForCategory(category) {
    if (category === "motion-control") return "motion";
    if (category === "image-to-video") return "i2v";
    if (category === "reference-to-video") return "reference";
    if (category === "video-extension") return "extend";
    return "video";
  }

  function buildPromptFrame(scene, modelId, campaign) {
    const m = modelMap.get(modelId);
    const entry = scene.prompts[modelId];
    const promptText = entry.prompt.trim();
    const words = countWords(promptText);
    const surface = surfaceForCategory(scene.category);
    const isRetired = m?.status === "retired";
    const targetSlug = isRetired ? "veo-3-1" : (m?.freecreateSlug || "veo-3-1");
    const studioUrl = studioDeepLink(targetSlug, promptText, surface, campaign);

    const wrap = document.createElement("div");
    wrap.className = "diff-col";
    wrap.innerHTML =
      '<div class="code-frame">' +
        '<div class="code-frame-bar">' +
          '<span class="code-frame-meta">' +
            '<strong>' + esc(m?.name || modelId) + '</strong>' +
            '<span>· ' + esc(m?.format || "") + '</span>' +
            '<span>· ' + words + ' words</span>' +
            (isRetired ? '<span class="badge badge-danger">Retired</span>' : "") +
          '</span>' +
          '<div class="code-frame-actions">' +
            '<button type="button" class="code-btn js-copy">Copy Prompt</button>' +
            (isRetired
              ? '<button type="button" class="code-btn js-migrate">Migrate in Playground</button>'
              : "") +
            '<a class="code-btn code-btn-studio" href="' + esc(studioUrl) + '" target="_blank" rel="noopener">' +
              (isRetired ? "Try on Veo 3.1 ↗" : "Open in Studio ↗") +
            '</a>' +
          '</div>' +
        '</div>' +
        '<pre class="code-block"></pre>' +
      '</div>' +
      '<div class="card-note"></div>';

    wrap.querySelector("pre").textContent = promptText;
    const noteEl = wrap.querySelector(".card-note");
    if (entry.notes) noteEl.innerHTML = "<strong>Authoring note:</strong> " + esc(entry.notes);
    wrap.querySelector(".js-copy").addEventListener("click", (e) => copyText(promptText, e.currentTarget));
    const migrateBtn = wrap.querySelector(".js-migrate");
    if (migrateBtn) {
      migrateBtn.addEventListener("click", () => {
        pgFrom.value = "sora-2";
        pgTo.value = "kling-3.0";
        pgKind.value = ["image-to-video", "motion-control", "reference-to-video", "video-extension"].includes(scene.category) ? scene.category : "text-to-video";
        pgInput.value = promptText;
        runPlayground();
        activateTab("playground");
      });
    }
    return wrap;
  }

  function buildAnchorDetails(scene) {
    const det = document.createElement("details");
    det.className = "anchor-box";
    const entries = Object.entries(scene.anchor || {});
    det.innerHTML =
      "<summary>Scene Anchor (" + entries.length + " shared invariants across all models)</summary>" +
      '<dl class="anchor-grid">' +
      entries.map(([k, v]) => '<div class="anchor-item"><dt>' + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("") +
      "</dl>";
    return det;
  }

  function renderCurated() {
    const term = q.value.trim().toLowerCase();
    const c = cat.value;
    const mFilter = modelSel.value;
    let shown = 0;
    grid.innerHTML = "";

    for (const scene of scenes) {
      if (c && scene.category !== c) continue;
      if (!diffMode && mFilter && !scene.prompts[mFilter]) continue;
      const hay = (
        scene.title + " " + scene.id + " " + scene.category + " " + scene.useCase + " " +
        Object.values(scene.anchor || {}).join(" ")
      ).toLowerCase();
      if (term && !hay.includes(term)) continue;
      shown += 1;

      const ids = Object.keys(scene.prompts);
      const art = document.createElement("article");
      art.className = "card";
      art.innerHTML =
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(scene.title) + '</h2>' +
            '<p class="card-sub">' + esc(scene.useCase) + (scene.input ? " · Input: " + esc(scene.input) : "") + '</p>' +
          '</div>' +
          '<div class="card-badges">' +
            '<span class="badge badge-accent">' + esc(scene.category) + '</span>' +
            '<span class="badge badge-neutral">' + esc(scene.difficulty || "standard") + '</span>' +
          '</div>' +
        '</div>';

      if (diffMode) {
        const aId = diffASel.value;
        const bId = diffBSel.value;
        const diffGrid = document.createElement("div");
        diffGrid.className = "diff-grid";
        if (scene.prompts[aId]) diffGrid.appendChild(buildPromptFrame(scene, aId, "aivp_diff"));
        if (scene.prompts[bId]) diffGrid.appendChild(buildPromptFrame(scene, bId, "aivp_diff"));
        art.appendChild(diffGrid);
      } else {
        const first = mFilter || ids[0];
        const pillsWrap = document.createElement("div");
        pillsWrap.className = "model-pills";
        pillsWrap.setAttribute("role", "tablist");
        pillsWrap.setAttribute("aria-label", "Model dialects for " + scene.title);
        pillsWrap.innerHTML = ids
          .map((id) => {
            const meta = modelMap.get(id);
            const shortName = meta ? meta.name.replace(" / 2.0", "").replace(" / 3.0", "").replace(" / 2.7", "").replace(" / 1.0", "").replace(" / Hailuo 2.3", "").replace(" / Aleph 2.0", "").replace(" / Sora 2 Pro", " ⏹") : id;
            return '<button type="button" role="tab" data-model="' + esc(id) + '" aria-selected="' + (id === first) + '">' + esc(shortName) + "</button>";
          })
          .join("");
        const slot = document.createElement("div");
        const paint = (id) => {
          slot.innerHTML = "";
          slot.appendChild(buildPromptFrame(scene, id, "aivp_scene"));
          pillsWrap.querySelectorAll("button").forEach((b) => {
            b.setAttribute("aria-selected", String(b.dataset.model === id));
          });
        };
        pillsWrap.querySelectorAll("button").forEach((b) => {
          b.addEventListener("click", () => paint(b.dataset.model));
        });
        paint(first);
        art.appendChild(pillsWrap);
        art.appendChild(slot);
      }

      art.appendChild(buildAnchorDetails(scene));
      grid.appendChild(art);
    }

    curatedCountEl.textContent = "Showing " + shown + " of " + scenes.length + " scenes (" + (shown * models.length) + " model prompts)";
    empty.hidden = shown > 0;
  }

  modeSingleBtn.addEventListener("click", () => {
    diffMode = false;
    modeSingleBtn.setAttribute("aria-pressed", "true");
    modeDiffBtn.setAttribute("aria-pressed", "false");
    diffBar.hidden = true;
    modelSel.disabled = false;
    renderCurated();
  });
  modeDiffBtn.addEventListener("click", () => {
    diffMode = true;
    modeSingleBtn.setAttribute("aria-pressed", "false");
    modeDiffBtn.setAttribute("aria-pressed", "true");
    diffBar.hidden = false;
    modelSel.disabled = true;
    renderCurated();
  });
  diffASel.addEventListener("change", renderCurated);
  diffBSel.addEventListener("change", renderCurated);
  diffSwapBtn.addEventListener("click", () => {
    const tmp = diffASel.value;
    diffASel.value = diffBSel.value;
    diffBSel.value = tmp;
    renderCurated();
  });
  q.addEventListener("input", renderCurated);
  cat.addEventListener("change", renderCurated);
  modelSel.addEventListener("change", renderCurated);
  renderCurated();

  // ---- TAB 2: IMPORTED LIBRARY (Lazy fetch library.json) ----
  const lgrid = document.getElementById("lgrid");
  const lempty = document.getElementById("lempty");
  const libCountEl = document.getElementById("lib-count");
  const lq = document.getElementById("lq");
  const lfam = document.getElementById("lfam");
  const lsrc = document.getElementById("lsrc");
  const ltier = document.getElementById("ltier");
  const lkind = document.getElementById("lkind");
  const lmore = document.getElementById("lmore");
  const PAGE = 24;
  let shownCount = PAGE;
  let imported = [];
  let importedReady = false;
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  for (const s of sources) {
    lsrc.insertAdjacentHTML("beforeend", '<option value="' + esc(s.id) + '">' + esc(s.name) + " (" + (bySource?.[s.id] ?? 0) + ")</option>");
  }
  for (const [tier, n] of Object.entries(byTier || {}).sort((a, b) => b[1] - a[1])) {
    ltier.insertAdjacentHTML("beforeend", '<option value="' + esc(tier) + '">' + esc(tier) + " (" + n + ")</option>");
  }

  document.getElementById("lsources").innerHTML = sources
    .map(
      (s) =>
        '<li><strong>' + esc(s.name) + '</strong> — <a href="' + esc(s.repositoryUrl) + '" target="_blank" rel="noopener">' +
        esc(s.repositoryUrl) + "</a> · " + esc(s.license) + " · " + esc(bySource?.[s.id] ?? 0) + " records</li>",
    )
    .join("");

  async function ensureImported() {
    if (importedReady) return;
    importedReady = true;
    lgrid.innerHTML = '<div class="empty">Loading ' + counts.imported.toLocaleString("en-US") + " attributed prompts…</div>";
    try {
      const response = await fetch("library.json", { cache: "force-cache" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      imported = data.imported || [];
      for (const f of [...new Set(imported.map((p) => p.f))].sort()) {
        lfam.insertAdjacentHTML("beforeend", '<option value="' + esc(f) + '">' + esc(f) + " (" + imported.filter((p) => p.f === f).length + ")</option>");
      }
      renderImported(true);
    } catch (_) {
      lgrid.innerHTML =
        '<div class="empty">Could not fetch <code>library.json</code> (browsers block local <code>file://</code> fetch). Run <code>npm run site</code> or open on GitHub Pages to browse all ' +
        counts.imported.toLocaleString("en-US") + " imported prompts.</div>";
    }
  }

  function matchedLibrary() {
    const term = lq.value.trim().toLowerCase();
    const f = lfam.value, s = lsrc.value, t = ltier.value, k = lkind.value;
    const out = [];
    for (const p of imported) {
      if (f && p.f !== f) continue;
      if (s && p.s !== s) continue;
      if (t && p.tier !== t) continue;
      if (k && p.k !== k) continue;
      if (term) {
        const hay = (p.t + " " + p.m + " " + p.f + " " + p.c + " " + p.p).toLowerCase();
        if (!hay.includes(term)) continue;
      }
      out.push(p);
    }
    return out;
  }

  function renderImported(reset) {
    if (reset) shownCount = PAGE;
    const all = matchedLibrary();
    libCountEl.textContent = "Showing " + Math.min(shownCount, all.length) + " of " + all.length.toLocaleString("en-US") + " matching prompts";
    lempty.hidden = all.length > 0;
    const slice = all.slice(0, shownCount);
    lgrid.innerHTML = "";

    for (const p of slice) {
      const src = sourceById.get(p.s);
      const slug = FAMILY_TO_SLUG[p.f] || "veo-3-1";
      const promptText = p.p.trim();
      const studioUrl = studioDeepLink(slug, promptText, "video", "aivp_library");
      const art = document.createElement("article");
      art.className = "card";

      const creditBits = [];
      if (p.a) creditBits.push("Credit: " + esc(p.a));
      if (p.u) creditBits.push('<a href="' + esc(p.u) + '" target="_blank" rel="noopener nofollow">Upstream post ↗</a>');
      if (src) creditBits.push('<a href="' + esc(src.repositoryUrl) + '" target="_blank" rel="noopener">' + esc(src.id) + "</a> · " + esc(src.license));

      art.innerHTML =
        '<div class="card-head">' +
          '<div><h2 class="card-title">' + esc(p.t) + '</h2><p class="card-sub"><code>' + esc(p.id) + "</code> · " + esc(p.c) + "</p></div>" +
          '<div class="card-badges">' +
            '<span class="badge ' + (p.k === "snippet" ? "badge-warn" : "badge-accent") + '">' + esc(p.k) + "</span>" +
            '<span class="badge badge-neutral">' + esc(p.tier) + "</span>" +
            '<span class="badge badge-info">' + esc(p.m) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="code-frame">' +
          '<div class="code-frame-bar">' +
            '<span class="code-frame-meta">' + esc(p.f) + " · " + esc(p.l) + " · " + countWords(promptText) + " words</span>" +
            '<div class="code-frame-actions">' +
              '<button type="button" class="code-btn js-copy">Copy Prompt</button>' +
              '<a class="code-btn code-btn-studio" href="' + esc(studioUrl) + '" target="_blank" rel="noopener">Open in Studio ↗</a>' +
            "</div>" +
          "</div>" +
          '<pre class="code-block"></pre>' +
        "</div>" +
        '<div class="credit-bar">' + creditBits.join("<span>·</span>") + "</div>";

      art.querySelector("pre").textContent = promptText;
      art.querySelector(".js-copy").addEventListener("click", (e) => copyText(promptText, e.currentTarget));
      lgrid.appendChild(art);
    }

    lmore.hidden = all.length <= shownCount;
    lmore.textContent = "Load " + Math.min(PAGE, all.length - shownCount) + " more (" + (all.length - shownCount).toLocaleString("en-US") + " remaining)";
  }

  lq.addEventListener("input", () => renderImported(true));
  lfam.addEventListener("change", () => renderImported(true));
  lsrc.addEventListener("change", () => renderImported(true));
  ltier.addEventListener("change", () => renderImported(true));
  lkind.addEventListener("change", () => renderImported(true));
  lmore.addEventListener("click", () => { shownCount += PAGE; renderImported(false); });

  // ---- TAB 3: IN-BROWSER STRUCTURAL TRANSLATOR & LINTER ----
  const FIELD_ALIASES = {
    style: ["style", "visual style", "look", "grade", "aesthetic"],
    cinematography: ["cinematography", "camera", "shot", "framing", "lens"],
    actions: ["actions", "action", "beats", "motion", "movement"],
    backgroundSound: ["background sound", "sound", "audio", "sfx", "ambience", "ambient"],
    dialogue: ["dialogue", "speech", "lines", "voices"],
    scene: ["scene", "setting", "environment", "location"],
    characters: ["characters", "character", "subject", "subjects", "cast"],
    entity: ["entity", "entities"],
    negative: ["negative", "negative prompt", "avoid", "constraints", "exclusions"],
    light: ["light", "lighting", "key light"],
    audioStyle: ["audio & style", "audio and style"],
  };
  const LABEL_LOOKUP = new Map();
  for (const [k, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const a of aliases) LABEL_LOOKUP.set(a, k);
  }
  const NONE_RE = /^(none|n\\/a|no dialogue|no audio|nobody)\\.?$/i;
  const usable = (v) => typeof v === "string" && v.trim() !== "" && !NONE_RE.test(v.trim());
  const trimEnd = (v) => (typeof v === "string" ? v.trim().replace(/\\s+$/, "").replace(/(?<![.!?])\\.$/, "") : "");
  const period = (v) => { const t = trimEnd(v); return t ? t + "." : ""; };
  const asSentences = (actions) => {
    const t = Array.isArray(actions) ? actions.map(trimEnd).filter(Boolean).join(". ") : trimEnd(actions);
    return !t ? "" : /[.!?]$/.test(t) ? t : t + ".";
  };
  const joinSentences = (parts) => {
    const clean = parts.filter(usable).map(trimEnd).filter(Boolean);
    return clean.length ? clean.join(". ") + "." : "";
  };
  const soundText = (f) => [f.backgroundSound, f.dialogue].filter(usable).map(trimEnd).join(". ");

  function parseLabeled(prompt) {
    const out = {};
    let current = null;
    for (const line of String(prompt).split(/\\r?\\n/)) {
      const m = /^\\s*([A-Za-z][A-Za-z &'-]{1,24})\\s*:\\s*(.*)$/.exec(line);
      const canonical = m ? LABEL_LOOKUP.get(m[1].trim().toLowerCase()) : null;
      if (canonical) {
        current = canonical;
        const val = m[2].trim();
        out[current] = val ? (out[current] ? out[current] + "\\n" + val : val) : (out[current] ?? "");
      } else if (current) {
        out[current] = (out[current] + "\\n" + line).trim();
      }
    }
    if (typeof out.actions === "string") {
      out.actions = out.actions.split(/\\r?\\n/).map((l) => l.replace(/^\\s*[-*•]\\s*/, "").trim()).filter(Boolean);
    }
    return out;
  }

  function translateClient(prompt, fromId, toId) {
    const source = modelMap.get(fromId);
    const target = modelMap.get(toId);
    const warnings = [];
    if (fromId === toId) {
      return { prompt: prompt.trim(), warnings: [], missing: [], deterministic: true };
    }
    let fields;
    if (source.format === "four-block") {
      const p = parseLabeled(prompt);
      fields = {};
      if (p.entity) fields.characters = p.entity;
      if (p.scene) fields.scene = p.scene;
      if (p.actions) fields.actions = p.actions;
      if (p.backgroundSound) fields.backgroundSound = p.backgroundSound;
    } else if (source.format === "labeled-blocks") {
      fields = parseLabeled(prompt);
      if (fields.audioStyle) warnings.push("Audio & Style packs sound and visual style together; kept combined rather than guessed apart.");
    } else {
      const p = parseLabeled(prompt);
      if (Object.keys(p).length > 0) {
        fields = p;
        warnings.push("Source " + source.name + " is prose, but input is labeled; parsed as labeled.");
      } else {
        return {
          prompt: prompt.trim(),
          warnings: [
            "Source " + source.name + " has no labeled structure. Unstructured prose cannot be deterministically mapped — returned unchanged.",
          ],
          missing: [],
          deterministic: false,
        };
      }
    }
    if (!fields.negative) warnings.push("Source had no negative block; target negative field uses safe defaults.");

    const missing = [];
    const negative = usable(fields.negative) ? trimEnd(fields.negative) : "no watermark, no subtitles, no logo, no text, no morphing";
    let rendered = "";

    switch (target.format) {
      case "labeled-blocks": {
        const lines = [];
        const put = (l, v) => { if (v) lines.push(l + ": " + v); };
        put("Scene", period(fields.scene));
        put("Characters", period(fields.characters));
        const act = asSentences(fields.actions);
        if (act) lines.push("Action: " + act);
        put("Camera", period(fields.cinematography));
        put("Light", period(fields.light));
        const as = [soundText(fields), usable(fields.style) ? trimEnd(fields.style) : ""].filter(Boolean).join(". ");
        if (as) lines.push("Audio & Style: " + period(as));
        lines.push("Negative: " + period(negative));
        for (const [l, v] of [["Scene", fields.scene], ["Characters", fields.characters], ["Action", act], ["Camera", fields.cinematography]]) {
          if (!v) missing.push(l);
        }
        rendered = lines.join("\\n");
        break;
      }
      case "four-block": {
        const lines = [];
        const ent = fields.characters ?? fields.entity;
        if (usable(ent)) lines.push("Entity: " + period(ent)); else missing.push("Entity");
        if (usable(fields.scene)) lines.push("Scene: " + period(fields.scene)); else missing.push("Scene");
        const mot = asSentences(fields.actions);
        if (mot) lines.push("Motion: " + mot); else missing.push("Motion");
        lines.push("Sound: " + period(soundText(fields) || "natural ambience, no music"));
        rendered = lines.join("\\n");
        break;
      }
      case "prose-audio": {
        const body = joinSentences([fields.scene, fields.characters, asSentences(fields.actions), fields.cinematography, fields.style, fields.light]);
        const dlg = usable(fields.dialogue) ? trimEnd(fields.dialogue) : "none";
        const aud = usable(fields.backgroundSound) ? trimEnd(fields.backgroundSound) : "natural ambience, no music";
        rendered = body + "\\n\\nDialogue: " + dlg + ".\\nAudio: " + aud + ".";
        break;
      }
      case "prose-8e":
        rendered = joinSentences([fields.characters, asSentences(fields.actions), fields.scene, fields.light, fields.cinematography, fields.style, soundText(fields), negative]);
        break;
      case "compact-prose": {
        const lead = Array.isArray(fields.actions) ? fields.actions[0] : fields.actions;
        let out = [fields.characters, lead, fields.scene, fields.cinematography].filter(usable).map(trimEnd).join(", ");
        const ws = out.split(/\\s+/).filter(Boolean);
        if (ws.length > 55) {
          out = ws.slice(0, 55).join(" ");
          warnings.push("Trimmed to 55 words for " + target.name + " (prefers 30–55 words).");
        }
        rendered = out + ".";
        break;
      }
      case "terse-prose": {
        const lead = Array.isArray(fields.actions) ? fields.actions[0] : fields.actions;
        rendered = [fields.characters, lead, fields.scene].filter(usable).map(trimEnd).join(", ") + ".";
        break;
      }
      case "instruction":
        rendered = joinSentences(["Reproduce the following scene and apply any edits described", fields.scene, fields.characters, asSentences(fields.actions), fields.cinematography, fields.style, usable(fields.backgroundSound) ? "Audio: " + trimEnd(fields.backgroundSound) : ""]);
        break;
      default:
        rendered = joinSentences([fields.characters, asSentences(fields.actions), fields.scene, fields.light, fields.cinematography, fields.style, usable(fields.negative) ? "Avoid: " + trimEnd(fields.negative) : ""]);
    }

    if (missing.length) warnings.push("Source omitted " + missing.join(", ") + "; omitted rather than invented.");
    if (target.status === "retired") warnings.push(target.name + " is retired (" + target.retiredOn + "). Pick an active target.");
    if (source.status === "retired") warnings.push(source.name + " was retired on " + source.retiredOn + "; source prompt is historical.");
    return { prompt: rendered, warnings, missing, deterministic: true };
  }

  const CONTRADICTIONS = [
    { id: "sharp-vs-grain", a: /\\b(4k|ultra[- ]?sharp|hyper[- ]?detailed|crystal clear)\\b/i, b: /\\b(film grain|8mm|vhs|vhs grain)\\b/i, message: "Film-grain/8mm conflicts with ultra-sharp/4K requests." },
    { id: "slow-vs-fast", a: /\\bslow[- ]?motion\\b/i, b: /\\b(high[- ]?speed|fast[- ]?action|rapid motion)\\b/i, message: "Slow motion and high-speed action cancel each other out." },
    { id: "cinematic-vs-handheld", a: /\\b(cinematic|anamorphic|dolly|steadicam)\\b/i, b: /\\b(handheld|shaky|verite|vérité)\\b/i, message: "Locked-off cinematic language conflicts with handheld documentary language." },
    { id: "no-zoom-vs-zoom", a: /\\bno (zoom|push in|dolly)\\b/i, b: /\\b(slow push in|zoom in|dolly in)\\b/i, message: "Prompt forbids zoom while also requesting a zoom move." },
    { id: "static-vs-moving-camera", a: /\\b(locked[- ]?off|static camera|stationary tripod)\\b/i, b: /\\b(?<!no\\s)(dolly|orbit|tracking shot|whip pan|crane shot|steadicam)\\b/i, message: "Static/locked-off camera conflicts with a moving-camera shot." },
  ];
  const ARTISTS = ["wes anderson", "tarantino", "nolan", "villeneuve", "miyazaki", "ghibli", "kubrick", "fincher", "spielberg", "jeunet", "burton"];
  const PLACEHOLDER_RE = /\\[(?=[^\\]"']*[A-Z]{3,})[^\\]"']{1,60}\\]|<(?=[^>"']*[A-Z]{3,})[^>"']{1,60}>|\\{[A-Za-z][A-Za-z ]{2,}\\}|\\b(BRAND NAME|CHARACTER NAME|PRODUCT NAME|CITY NAME)\\b/;
  const I2V_RE = /\\b(reference image|supplied image|the source image|animate this|animate the still|the supplied still|input_reference)\\b/i;
  const PRESERVE_RE = /\\b(keep|preserve|unchanged|identical|exactly as|same face|same pose|consistent|lock)\\b/i;
  const REF_ANCHOR_RE = /\\b(reference (sheet|image|photo|portrait|turnaround)|turnaround (reference )?sheet|character (turnaround|sheet)|image 1|supplied (turnaround|sheet|character|reference))\\b/i;
  const EXT_CONT_RE = /\\b(continu(e|ing|ation)|extend(ing)?|from the (last|final|ending) frame|seamless(ly)?|pick(s|ing)? up (directly )?from|match(ing)? (the )?(previous|ending|last))\\b/i;
  const EXT_RESET_RE = /\\b(fade in from black|cut to a (brand )?new scene|brand new location|jump cut to)\\b/i;
  const AUDIO_RE = /\\b(audio|sound|music|dialogue|voice|sfx|ambien|room tone|wind|rain|silence)\\b/i;
  const NO_MUSIC_RE = /\\bno music\\b/i;
  const NEG_RE = /\\b(negative|avoid|no watermark|no subtitles|no logo|no text|do not|don't)\\b/i;

  function hasBlock(prompt, label) {
    const target = label.toLowerCase();
    return String(prompt).split(/\\r?\\n/).some((line) => {
      const idx = line.indexOf(":");
      return idx > 0 && line.slice(0, idx).trim().toLowerCase() === target;
    });
  }

  function validateClient(prompt, modelId, kind) {
    const model = modelMap.get(modelId);
    const issues = [];
    const words = countWords(prompt);
    const cjk = countCJK(prompt);
    const add = (level, id, message) => issues.push({ level, id, message });

    if (PLACEHOLDER_RE.test(prompt)) add("error", "placeholder", "Unresolved template placeholder (e.g. [BRAND NAME] or {CITY}) detected.");
    for (const r of CONTRADICTIONS) if (r.a.test(prompt) && r.b.test(prompt)) add("warning", "contradiction:" + r.id, r.message);
    const artists = ARTISTS.filter((a) => prompt.toLowerCase().includes(a));
    if (artists.length > 2) add("warning", "style-pileup", "References " + artists.length + " director styles (" + artists.join(", ") + ").");
    if (model.format === "labeled-blocks" && model.labels.length) {
      const miss = model.labels.filter((l) => !hasBlock(prompt, l));
      if (miss.length) add(miss.length === model.labels.length ? "error" : "warning", "missing-labels", model.name + " expects labeled blocks. Missing: " + miss.join(", ") + ".");
    }
    if (model.format === "four-block") {
      const miss = ["Entity", "Scene", "Motion", "Sound"].filter((b) => !hasBlock(prompt, b));
      if (miss.length) add("warning", "missing-blocks", model.name + " uses Entity/Scene/Motion/Sound. Missing: " + miss.join(", ") + ".");
    }
    if (model.format === "compact-prose" && words > 60) add("warning", "length", model.name + " performs best at 30–55 words; got " + words + ".");
    if (model.format === "terse-prose" && words > 90) add("info", "length", model.name + " prefers terse prompts; " + words + " words may dilute subject.");
    if ((model.format === "prose-8e" || model.format === "prose-audio") && words < 40) add("info", "length", model.name + " benefits from a fuller description (" + words + " words).");
    if (cjk > 0 && model.promptLanguage && !model.promptLanguage.includes("zh")) add("warning", "language", model.name + " is documented in " + model.promptLanguage.join("/") + "; " + cjk + " CJK chars detected.");
    if (model.nativeAudio && !AUDIO_RE.test(prompt)) add("info", "audio-unspecified", model.name + " generates audio natively; specify sound cues to prevent an invented music bed.");
    if (model.nativeAudio && !NO_MUSIC_RE.test(prompt) && model.format !== "compact-prose") add("info", "music-unspecified", "No 'no music' clause found; audio-native models frequently add a score.");
    if (model.status === "retired") add("error", "retired", model.name + " was retired on " + model.retiredOn + ". Migrate to an active target.");
    if ((kind === "image-to-video" || I2V_RE.test(prompt)) && !PRESERVE_RE.test(prompt)) add("warning", "no-preservation", "Image-to-video prompts should state what stays unchanged.");
    if (!NEG_RE.test(prompt) && model.format !== "instruction") add("info", "no-negatives", "No negative constraints found (e.g. 'no watermark, no subtitles').");
    if (kind === "motion-control" && !/\\b(reference (video|clip)|video 1)\\b/i.test(prompt)) add("error", "no-motion-source", "Motion-control prompts must name the reference video/clip.");
    if (kind === "reference-to-video") {
      if (!REF_ANCHOR_RE.test(prompt)) add("error", "no-reference-anchor", "Reference-to-video prompts must name the reference sheet or character image they anchor to.");
      if (!PRESERVE_RE.test(prompt)) add("warning", "no-identity-lock", "Reference-to-video prompts should explicitly lock face, wardrobe, or proportions.");
    }
    if (kind === "video-extension") {
      if (!EXT_CONT_RE.test(prompt)) add("warning", "no-continuity-anchor", "Clip-extension prompts should anchor continuation from the previous/final frame (lens, light, wardrobe).");
      if (EXT_RESET_RE.test(prompt)) add("warning", "contradiction:extension-reset", "Clip-extension prompt requests a hard reset that breaks seamless continuation.");
    }

    const errs = issues.filter((i) => i.level === "error").length;
    const warns = issues.filter((i) => i.level === "warning").length;
    const score = Math.max(0, 100 - errs * 25 - warns * 8 - (issues.length - errs - warns) * 2);
    return { ok: errs === 0, score, words, issues };
  }

  const pgFrom = document.getElementById("pg-from");
  const pgTo = document.getElementById("pg-to");
  const pgKind = document.getElementById("pg-kind");
  const pgInput = document.getElementById("pg-input");
  const pgOutput = document.getElementById("pg-output");
  const pgWarnings = document.getElementById("pg-warnings");
  const pgScore = document.getElementById("pg-score");
  const pgStatusPills = document.getElementById("pg-status-pills");
  const pgIssues = document.getElementById("pg-issues");
  const pgDetBadge = document.getElementById("pg-det-badge");
  const pgTargetMeta = document.getElementById("pg-target-meta");
  const pgCopy = document.getElementById("pg-copy");
  const pgStudio = document.getElementById("pg-studio");

  for (const m of models) {
    const label = m.name + (m.status === "retired" ? " (retired)" : "");
    pgFrom.insertAdjacentHTML("beforeend", '<option value="' + esc(m.id) + '">' + esc(label) + "</option>");
    pgTo.insertAdjacentHTML("beforeend", '<option value="' + esc(m.id) + '">' + esc(label) + "</option>");
  }

  function runPlayground() {
    const raw = pgInput.value.trim();
    if (!raw) {
      pgOutput.textContent = "Enter or select a sample prompt on the left to translate and lint.";
      pgWarnings.textContent = "";
      pgScore.textContent = "—";
      pgStatusPills.innerHTML = "";
      pgIssues.innerHTML = "";
      pgDetBadge.className = "badge badge-neutral";
      pgDetBadge.textContent = "Empty";
      return;
    }
    const res = translateClient(raw, pgFrom.value, pgTo.value);
    const lint = validateClient(res.prompt, pgTo.value, pgKind.value);
    const target = modelMap.get(pgTo.value);
    const surface = surfaceForCategory(pgKind.value);
    const slug = target?.status === "retired" ? "veo-3-1" : (target?.freecreateSlug || "veo-3-1");

    pgOutput.textContent = res.prompt;
    pgTargetMeta.textContent = (target?.name || pgTo.value) + " · " + lint.words + " words";
    pgStudio.href = studioDeepLink(slug, res.prompt, surface, "aivp_playground");
    pgStudio.textContent = target?.status === "retired" ? "Try on Veo 3.1 ↗" : "Open in Studio ↗";

    pgDetBadge.className = "badge " + (res.deterministic ? "badge-ok" : "badge-warn");
    pgDetBadge.textContent = res.deterministic ? "Deterministic" : "Prose (Unchanged)";

    pgWarnings.innerHTML = res.warnings.map((w) => "<div>• " + esc(w) + "</div>").join("");
    pgScore.textContent = lint.score + " / 100";
    pgScore.style.color = lint.ok ? (lint.score >= 85 ? "var(--ok)" : "var(--warn)") : "var(--danger)";

    const errN = lint.issues.filter((i) => i.level === "error").length;
    const warnN = lint.issues.filter((i) => i.level === "warning").length;
    const infoN = lint.issues.length - errN - warnN;
    pgStatusPills.innerHTML =
      '<span class="badge ' + (lint.ok ? "badge-ok" : "badge-danger") + '">' + (lint.ok ? "PASS" : "FAIL") + "</span>" +
      '<span class="badge badge-danger">' + errN + " errors</span>" +
      '<span class="badge badge-warn">' + warnN + " warnings</span>" +
      '<span class="badge badge-neutral">' + infoN + " info</span>";

    if (lint.issues.length === 0) {
      pgIssues.innerHTML = '<li class="issue-item"><span class="badge badge-ok">CLEAN</span><span>Zero lint issues for ' + esc(target?.name || pgTo.value) + ".</span></li>";
    } else {
      pgIssues.innerHTML = lint.issues
        .map((i) => {
          const cls = i.level === "error" ? "badge-danger" : i.level === "warning" ? "badge-warn" : "badge-info";
          return '<li class="issue-item"><span class="badge ' + cls + '">' + esc(i.level.toUpperCase()) + "</span><div><code>" + esc(i.id) + "</code> — " + esc(i.message) + "</div></li>";
        })
        .join("");
    }
  }

  const SAMPLES = {
    "sora-kling": {
      from: "sora-2", to: "kling-3.0", kind: "text-to-video",
      prompt: scenes.find((s) => s.id === "scene-10-wuxia-duel")?.prompts["sora-2"]?.prompt || "",
    },
    "sora-veo": {
      from: "sora-2", to: "veo-3.1", kind: "text-to-video",
      prompt: scenes.find((s) => s.id === "scene-01-product-hero")?.prompts["sora-2"]?.prompt || "",
    },
    "kling-wan": {
      from: "kling-3.0", to: "wan-2.7", kind: "image-to-video",
      prompt: scenes.find((s) => s.id === "scene-11-ecommerce-runway")?.prompts["kling-3.0"]?.prompt || "",
    },
    "r2v-kling": {
      from: "sora-2", to: "seedance-2.0", kind: "reference-to-video",
      prompt: scenes.find((s) => s.id === "scene-13-character-consistency")?.prompts["sora-2"]?.prompt || "",
    },
    "ext-veo": {
      from: "kling-3.0", to: "veo-3.1", kind: "video-extension",
      prompt: scenes.find((s) => s.id === "scene-14-clip-extension")?.prompts["kling-3.0"]?.prompt || "",
    },
    "lint-bad": {
      from: "veo-3.1", to: "veo-3.1", kind: "image-to-video",
      prompt: "Animate this reference image in 4K ultra-sharp detail with heavy 8mm film grain and shaky handheld cinematic dolly motion for [BRAND NAME].",
    },
  };
  document.querySelectorAll("[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = SAMPLES[btn.dataset.sample];
      if (!s) return;
      pgFrom.value = s.from;
      pgTo.value = s.to;
      pgKind.value = s.kind;
      pgInput.value = s.prompt;
      runPlayground();
    });
  });
  document.getElementById("pg-run").addEventListener("click", runPlayground);
  document.getElementById("pg-swap").addEventListener("click", () => {
    const tmp = pgFrom.value;
    pgFrom.value = pgTo.value;
    pgTo.value = tmp;
    runPlayground();
  });
  document.getElementById("pg-clear").addEventListener("click", () => { pgInput.value = ""; runPlayground(); });
  pgFrom.addEventListener("change", runPlayground);
  pgTo.addEventListener("change", runPlayground);
  pgKind.addEventListener("change", runPlayground);
  pgInput.addEventListener("input", runPlayground);
  pgCopy.addEventListener("click", (e) => copyText(pgOutput.textContent, e.currentTarget));
  // Load default sample
  pgFrom.value = SAMPLES["sora-kling"].from;
  pgTo.value = SAMPLES["sora-kling"].to;
  pgKind.value = SAMPLES["sora-kling"].kind;
  pgInput.value = SAMPLES["sora-kling"].prompt;
  runPlayground();

  // ---- TAB 4: MCP CLIENT CONFIG & LIVE DEEPLINK BUILDER ----
  const MCP_SNIPPETS = {
    claude: {
      path: "~/Library/Application Support/Claude/claude_desktop_config.json",
      code: JSON.stringify({
        mcpServers: {
          "freecreate-aivp": {
            command: "npx",
            args: ["-y", "github:FreeCreateApp/awesome-ai-video-prompts", "mcp"],
          },
        },
      }, null, 2),
    },
    cursor: {
      path: ".cursor/mcp.json",
      code: JSON.stringify({
        mcpServers: {
          "freecreate-aivp": {
            command: "npx",
            args: ["-y", "github:FreeCreateApp/awesome-ai-video-prompts", "mcp"],
          },
        },
      }, null, 2),
    },
    vscode: {
      path: ".vscode/mcp.json",
      code: JSON.stringify({
        servers: {
          "freecreate-aivp": {
            type: "stdio",
            command: "npx",
            args: ["-y", "github:FreeCreateApp/awesome-ai-video-prompts", "mcp"],
          },
        },
      }, null, 2),
    },
    cli: {
      path: "Local checkout (Node >= 18, zero dependencies)",
      code: [
        "git clone https://github.com/FreeCreateApp/awesome-ai-video-prompts.git",
        "cd awesome-ai-video-prompts",
        "",
        "# Start read-only stdio MCP server",
        "node bin/cli.mjs mcp",
        "",
        "# Build a safe FreeCreate Studio deep link directly",
        'node bin/cli.mjs deeplink kling-4.5 "Slow 24mm architectural push-in at dusk" --json',
      ].join("\\n"),
    },
  };

  const mcpSwitch = document.getElementById("mcp-client-switch");
  const mcpPathEl = document.getElementById("mcp-config-path");
  const mcpCodeEl = document.getElementById("mcp-config-code");
  const mcpCopyBtn = document.getElementById("mcp-copy");

  function setMcpClient(key) {
    const item = MCP_SNIPPETS[key] || MCP_SNIPPETS.claude;
    mcpPathEl.textContent = item.path;
    mcpCodeEl.textContent = item.code;
    mcpSwitch.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.client === key)));
  }
  mcpSwitch.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setMcpClient(b.dataset.client)));
  mcpCopyBtn.addEventListener("click", (e) => copyText(mcpCodeEl.textContent, e.currentTarget));
  setMcpClient("claude");

  const dlModel = document.getElementById("dl-model");
  const dlSurface = document.getElementById("dl-surface");
  const dlPrompt = document.getElementById("dl-prompt");
  const dlUrlEl = document.getElementById("dl-url");
  const dlMetaEl = document.getElementById("dl-meta");
  const dlOpen = document.getElementById("dl-open");
  const dlCopy = document.getElementById("dl-copy");

  for (const slug of allowedSlugs) {
    dlModel.insertAdjacentHTML("beforeend", '<option value="' + esc(slug) + '">' + esc(slug) + "</option>");
  }
  dlModel.value = "kling-4-5";

  function updateDeeplinkPreview() {
    const url = studioDeepLink(dlModel.value, dlPrompt.value, dlSurface.value, "aivp_mcp_builder");
    dlUrlEl.textContent = url;
    dlOpen.href = url;
    dlMetaEl.textContent = "model=" + dlModel.value + " · promptLength=" + Math.min(2000, dlPrompt.value.trim().length) + " · auto_submit: false";
  }
  dlModel.addEventListener("change", updateDeeplinkPreview);
  dlSurface.addEventListener("change", updateDeeplinkPreview);
  dlPrompt.addEventListener("input", updateDeeplinkPreview);
  dlCopy.addEventListener("click", (e) => copyText(dlUrlEl.textContent, e.currentTarget));
  updateDeeplinkPreview();
})();
</script>
</body>
</html>
`;

writeFileSync(path.join(siteDir, "index.html"), html);
console.log(
  `Wrote site/index.html — ${counts.curated} curated + ${counts.imported} imported prompts (${counts.mcpTools} MCP tools)`,
);
