import { initComparisons, compareLink, syncComparison } from "./compare.js";

const REPO_SLUG = "0xBakeer/llm-demos";

const state = {
  manifest: null,
  demos: [],
  view: "grid",
  search: "",
  model: "all",
  quant: "all",
  hardware: "all",
  tag: "all",
  sort: "featured",
  activeStageSlug: null,
  activeDrawerSlug: null,
  promptCache: new Map(),
};

const els = {
  themeToggle: document.getElementById("themeToggle"),
  repoStarCount: document.getElementById("repoStarCount"),
  repoStarsLink: document.getElementById("repoStarsLink"),
  featuredHost: document.getElementById("featuredHost"),
  resultsCount: document.getElementById("resultsCount"),
  viewGridBtn: document.getElementById("viewGridBtn"),
  viewTableBtn: document.getElementById("viewTableBtn"),
  searchInput: document.getElementById("searchInput"),
  filterModel: document.getElementById("filterModel"),
  filterQuant: document.getElementById("filterQuant"),
  filterHardware: document.getElementById("filterHardware"),
  sortSelect: document.getElementById("sortSelect"),
  tagChips: document.getElementById("tagChips"),
  catalogGrid: document.getElementById("catalogGrid"),
  catalogTableWrap: document.getElementById("catalogTableWrap"),
  emptyState: document.getElementById("emptyState"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  specDrawer: document.getElementById("specDrawer"),
  drawerCategory: document.getElementById("drawerCategory"),
  drawerTitle: document.getElementById("drawerTitle"),
  drawerClose: document.getElementById("drawerClose"),
  drawerBody: document.getElementById("drawerBody"),
  stageOverlay: document.getElementById("stageOverlay"),
  stageBackBtn: document.getElementById("stageBackBtn"),
  stageTitle: document.getElementById("stageTitle"),
  stageSpecs: document.getElementById("stageSpecs"),
  stageInspectBtn: document.getElementById("stageInspectBtn"),
  stageReloadBtn: document.getElementById("stageReloadBtn"),
  stageFullscreenBtn: document.getElementById("stageFullscreenBtn"),
  stageOpenDirect: document.getElementById("stageOpenDirect"),
  stageFrame: document.getElementById("stageFrame"),
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtInt(n) {
  if (n == null || Number.isNaN(Number(n))) return "–";
  return Math.round(Number(n)).toLocaleString("en-US");
}

function fmtCompact(n) {
  if (n == null || Number.isNaN(Number(n))) return "–";
  const v = Number(n);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return String(Math.round(v));
}

function fmtDuration(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds))) return "–";
  const s = Math.round(Number(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${String(rem).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${String(remM).padStart(2, "0")}m`;
}

function fmtKb(bytes) {
  return `${(Number(bytes || 0) / 1024).toFixed(1)} KB`;
}

function demoEntryUrl(demo) {
  return `./demos/${encodeURIComponent(demo.slug)}/${demo.entry}`;
}

function demoPreviewUrl(demo) {
  return `./demos/${encodeURIComponent(demo.slug)}/${demo.preview}`;
}

function demoPromptUrl(demo) {
  return demo.prompt_file
    ? `./demos/${encodeURIComponent(demo.slug)}/${demo.prompt_file}`
    : null;
}

function speedValue(demo) {
  const g = demo.generation || {};
  const v = g.avg_speed_pure_tok_s ?? g.avg_speed_all_turns_tok_s;
  return v != null ? Number(v) : null;
}

function fmtSpeed(demo) {
  const v = speedValue(demo);
  return v != null ? `${v.toFixed(1)} tok/s` : "–";
}

/* Theme */
function initTheme() {
  const saved = localStorage.getItem("llm-demos-theme");
  const theme = saved === "light" ? "light" : "dark";
  applyTheme(theme);
  els.themeToggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem("llm-demos-theme", next);
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const lbl = els.themeToggle.querySelector(".theme-label");
  if (lbl) lbl.textContent = theme === "dark" ? "Light" : "Dark";
}

/* Stats Ribbon */
function renderStats(manifest) {
  const s = manifest.stats;
  const set = (key, text) => {
    const el = document.querySelector(`[data-stat="${key}"]`);
    if (el) el.textContent = text;
  };
  set("demos", fmtInt(s.demo_count));
  const modelLabel =
    manifest.facets.models.length === 1
      ? manifest.facets.models[0]
      : `${s.model_count} models`;
  set("models-sub", `${modelLabel} · ${manifest.comparisons?.length ?? 0} shared prompts`);
  set("tokens", fmtCompact(s.total_tokens_generated));
  set(
    "tokens-sub",
    `Reported by ${manifest.demos.filter(d => d.generation.tokens_generated != null).length} of ${s.demo_count} runs`
  );
  set("speed", `${s.weighted_avg_pure_tok_s.toFixed(1)} tok/s`);
  set("speed-sub", `${s.weighted_avg_all_turns_tok_s.toFixed(1)} tok/s incl. tool runs`);
  set("time", fmtDuration(s.total_wall_time_s));
  set("time-sub", `${fmtDuration(s.total_active_turn_time_s)} active turns`);
  set("code", `${fmtInt(s.total_lines)} LOC`);
  set("code-sub", `${fmtInt(s.total_files)} files · 0 external deps`);
}

/* Featured Spotlight */
function renderFeatured(demos) {
  const featured = demos.find((d) => d.featured) || demos[0];
  if (!featured) {
    els.featuredHost.innerHTML = "";
    return;
  }
  const g = featured.generation;
  const m = featured.model;
  const h = featured.hardware;
  const c = featured.code;
  const auditErrors =
    (featured.audit?.console_errors || 0) + (featured.audit?.page_errors || 0);

  els.featuredHost.innerHTML = `
    <article class="featured-card">
      <div class="featured-media" data-launch="${esc(featured.slug)}" role="button" tabindex="0" aria-label="Launch ${esc(featured.title)} interactive demo">
        <img src="${esc(demoPreviewUrl(featured))}" alt="${esc(featured.title)} live render preview" width="1280" height="720">
        <div class="media-badges">
          <span class="badge badge-featured">Featured</span>
          <span class="badge">${esc(featured.audit?.viewport || "WebGL2")} &middot; ${auditErrors} errors</span>
        </div>
        <div class="media-overlay">
          <span class="play-pill">Launch interactive stage</span>
        </div>
      </div>
      <div class="featured-body">
        <div>
          <p class="kicker">${esc(featured.category || "Interactive demo")}</p>
          <h2>${esc(featured.title)}</h2>
          <p class="featured-subtitle">${esc(featured.subtitle || "")}</p>
          <p class="featured-summary">${esc(featured.summary)}</p>
        </div>

        <div class="spec-grid-6">
          <div class="spec-tile">
            <span>Model</span>
            <strong>${esc(m.name)}</strong>
          </div>
          <div class="spec-tile">
            <span>Quant</span>
            <strong>${esc(m.quantization || "Cloud API")}</strong>
          </div>
          <div class="spec-tile">
            <span>Hardware</span>
            <strong>${esc(h.name.replace("NVIDIA ", ""))}</strong>
          </div>
          <div class="spec-tile">
            <span>Avg speed</span>
            <strong style="color: var(--cyan)">${fmtSpeed(featured)}</strong>
          </div>
          <div class="spec-tile">
            <span>Tokens</span>
            <strong>${fmtCompact(g.tokens_generated ?? g.tokens_output)}</strong>
          </div>
          <div class="spec-tile">
            <span>Wall time</span>
            <strong>${fmtDuration(g.wall_time_s)}</strong>
          </div>
        </div>

        <div class="action-row">
          <button class="btn btn-primary" type="button" data-launch="${esc(featured.slug)}">Launch live demo</button>
          ${compareLink(featured)}
          <button class="btn btn-secondary" type="button" data-inspect="${esc(featured.slug)}">Specs &amp; prompt</button>
          <a class="btn btn-ghost" href="${esc(demoEntryUrl(featured))}" target="_blank" rel="noopener">Open tab &#8599;</a>
        </div>
      </div>
    </article>
  `;
}

/* Filters */
function populateFilters(manifest) {
  const fillSelect = (selectEl, items, allLabel) => {
    selectEl.innerHTML = `<option value="all">${esc(allLabel)}</option>`;
    for (const item of items) {
      const opt = document.createElement("option");
      opt.value = item;
      opt.textContent = item;
      selectEl.appendChild(opt);
    }
  };
  fillSelect(els.filterModel, manifest.facets.models, "All models");
  fillSelect(els.filterQuant, manifest.facets.quantizations, "All quants");
  fillSelect(els.filterHardware, manifest.facets.hardware, "All hardware");

  const chipItems = ["all", ...manifest.facets.categories];
  if (manifest.facets.tags.includes("Single Pass")) {
    chipItems.push("Single Pass");
  }
  els.tagChips.innerHTML = chipItems
    .map(
      (item) =>
        `<button class="chip ${item === state.tag ? "active" : ""}" type="button" data-tag="${esc(item)}">${
          item === "all" ? "All categories" : esc(item)
        }</button>`
    )
    .join("");
}

function getFilteredDemos() {
  const q = state.search.trim().toLowerCase();
  const list = state.demos.filter((d) => {
    if (state.model !== "all" && d.model.name !== state.model) return false;
    if (state.quant !== "all" && (d.model.quantization || "Cloud API") !== state.quant) return false;
    if (state.hardware !== "all" && d.hardware.name !== state.hardware) return false;
    if (state.tag !== "all") {
      const matchCat = d.category === state.tag;
      const matchTag = (d.tags || []).includes(state.tag);
      if (!matchCat && !matchTag) return false;
    }
    if (q) {
      const hay = [
        d.title,
        d.subtitle,
        d.summary,
        d.category,
        d.model.name,
        d.model.quantization,
        d.hardware.name,
        ...(d.tags || []),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...list];
  switch (state.sort) {
    case "speed-desc":
      sorted.sort((a, b) => (speedValue(b) ?? -1) - (speedValue(a) ?? -1));
      break;
    case "time-asc":
      sorted.sort(
        (a, b) =>
          (a.generation.wall_time_s ?? Number.POSITIVE_INFINITY) -
          (b.generation.wall_time_s ?? Number.POSITIVE_INFINITY)
      );
      break;
    case "tokens-desc":
      sorted.sort(
        (a, b) =>
          (b.generation.tokens_generated ?? b.generation.tokens_output ?? -1) -
          (a.generation.tokens_generated ?? a.generation.tokens_output ?? -1)
      );
      break;
    case "loc-desc":
      sorted.sort((a, b) => b.code.total_lines - a.code.total_lines);
      break;
    case "date-desc":
      sorted.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      break;
    default:
      sorted.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  }
  return sorted;
}

function renderCatalog() {
  const demos = getFilteredDemos();
  els.resultsCount.textContent = `Showing ${demos.length} of ${state.demos.length} demos`;

  const hasResults = demos.length > 0;
  els.emptyState.hidden = hasResults;
  els.catalogGrid.hidden = !hasResults || state.view !== "grid";
  els.catalogTableWrap.hidden = !hasResults || state.view !== "table";

  if (!hasResults) return;

  if (state.view === "grid") {
    els.catalogGrid.innerHTML = demos.map(renderCardHtml).join("");
  } else {
    els.catalogTableWrap.innerHTML = renderTableHtml(demos);
  }
}

function renderCardHtml(d) {
  const g = d.generation;
  const c = d.code;
  const passBadgeClass = g.passes_count === 1 ? "badge badge-single" : "badge";
  const passLabel = g.passes_count === 1 ? "1 pass" : `${g.passes_count} passes`;
  const hasOutReas =
    g.tokens_generated != null && g.tokens_output != null && g.tokens_generated > 0;
  const outPct = hasOutReas
    ? Math.round((g.tokens_output / g.tokens_generated) * 100)
    : null;
  const tokLabel =
    g.tokens_generated != null
      ? outPct != null
        ? `${fmtCompact(g.tokens_generated)} (${outPct}% out)`
        : fmtCompact(g.tokens_generated)
      : g.tokens_output != null
      ? `${fmtCompact(g.tokens_output)} out`
      : "–";
  const authorPill = d.author?.github
    ? `<span class="meta-pill">@${esc(d.author.github)}</span>`
    : "";

  return `
    <article class="demo-card">
      <div class="card-media" data-launch="${esc(d.slug)}" role="button" tabindex="0" aria-label="Launch ${esc(d.title)}">
        <img src="${esc(demoPreviewUrl(d))}" alt="${esc(d.title)} preview" loading="lazy" width="1280" height="720">
        <div class="media-badges">
          <span class="${passBadgeClass}">${esc(passLabel)}</span>
          <span class="badge">${esc(d.category || "WebGL2")}</span>
        </div>
        <div class="media-overlay">
          <span class="play-pill">Launch demo</span>
        </div>
      </div>

      <div class="card-body">
        <div class="card-head">
          <h3>${esc(d.title)}</h3>
          <p class="card-subtitle">${esc(d.subtitle || "")}</p>
        </div>

        <p class="card-summary">${esc(d.summary)}</p>

        <div class="mini-metrics">
          <div class="mini-cell">
            <span>Avg speed</span>
            <strong class="speed-val">${fmtSpeed(d)}</strong>
          </div>
          <div class="mini-cell">
            <span>Generated</span>
            <strong>${tokLabel}</strong>
          </div>
          <div class="mini-cell">
            <span>Wall time</span>
            <strong>${fmtDuration(g.wall_time_s)}</strong>
          </div>
          <div class="mini-cell">
            <span>Code</span>
            <strong>${fmtInt(c.total_lines)} LOC &middot; ${c.files_count}f</strong>
          </div>
        </div>

        <div class="meta-pills">
          <span class="meta-pill">${esc(d.model.name)}</span>
          <span class="meta-pill">${esc(d.model.quantization || "Cloud API")}</span>
          <span class="meta-pill">${esc(d.hardware.name.replace("NVIDIA ", ""))}</span>
          ${authorPill}
        </div>

        <div class="card-actions">
          <button class="btn btn-primary" type="button" data-launch="${esc(d.slug)}">Launch</button>
          ${compareLink(d)}
          <button class="btn btn-secondary" type="button" data-inspect="${esc(d.slug)}">Specs</button>
          <a class="btn btn-ghost" href="${esc(demoEntryUrl(d))}" target="_blank" rel="noopener" title="Open standalone page">&#8599;</a>
        </div>
      </div>
    </article>
  `;
}

function renderTableHtml(demos) {
  const rows = demos
    .map((d) => {
      const g = d.generation;
      const c = d.code;
      return `
        <tr>
          <td>
            <div class="demo-cell">
              <img class="demo-thumb" src="${esc(demoPreviewUrl(d))}" alt="" width="56" height="32" loading="lazy">
              <div>
                <strong>${esc(d.title)}</strong>
                <div style="font-size: 0.72rem; color: var(--text-dim)">${esc(d.category || "")}</div>
              </div>
            </div>
          </td>
          <td>
            <div class="mono" style="font-size:0.8rem">${esc(d.model.name)}</div>
            <div style="font-size:0.71rem; color:var(--text-dim)">${esc(d.model.quantization || "Cloud API")} &middot; ${esc(d.hardware.name.replace("NVIDIA ", ""))}</div>
          </td>
          <td class="num">${g.passes_count}</td>
          <td class="num">${fmtDuration(g.wall_time_s)}</td>
          <td class="num">
            <div>${fmtCompact(g.tokens_generated ?? g.tokens_output)}</div>
            ${
              g.tokens_output != null && g.tokens_reasoning != null
                ? `<div style="font-size: 0.7rem; color: var(--text-dim)">${fmtCompact(g.tokens_output)} out &middot; ${fmtCompact(g.tokens_reasoning)} think</div>`
                : ""
            }
          </td>
          <td class="num">${g.kv_cache_hit_pct != null ? `${g.kv_cache_hit_pct.toFixed(1)}%` : "&ndash;"}</td>
          <td class="num" style="color:var(--cyan); font-weight:600">${fmtSpeed(d)}</td>
          <td class="num">${fmtInt(c.total_lines)} LOC</td>
          <td>
            <div class="table-actions">
              <button class="table-btn table-btn-primary" type="button" data-launch="${esc(d.slug)}">Launch</button>
              ${compareLink(d, "table-btn")}
              <button class="table-btn" type="button" data-inspect="${esc(d.slug)}">Specs</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <table class="bench-table">
      <thead>
        <tr>
          <th>Demo</th>
          <th>Model &amp; hardware</th>
          <th>Passes</th>
          <th>Wall time</th>
          <th>Tokens</th>
          <th>KV hit</th>
          <th>Avg speed</th>
          <th>Code</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

/* Drawer (Specs & Prompt) */
async function openDrawer(slug, pushHash = true) {
  const d = state.demos.find((item) => item.slug === slug);
  if (!d) return;
  state.activeDrawerSlug = slug;

  const g = d.generation;
  const m = d.model;
  const r = d.runtime || {};
  const h = d.hardware;
  const c = d.code;
  const audit = d.audit || {};

  const hasSplit =
    g.tokens_generated != null &&
    g.tokens_output != null &&
    g.tokens_reasoning != null &&
    g.tokens_generated > 0;
  const outPct = hasSplit ? (g.tokens_output / g.tokens_generated) * 100 : 0;
  const reasPct = hasSplit ? 100 - outPct : 0;
  const ctxWindow = m.context_window || 262144;
  const ctxPct = Math.min(100, ((g.peak_context_tokens || 0) / ctxWindow) * 100);

  const tokenBarHtml = hasSplit
    ? `<div class="bar-block">
        <div class="bar-head">
          <span>Generated tokens</span>
          <strong class="mono">${fmtInt(g.tokens_generated)}</strong>
        </div>
        <div class="bar-track" aria-hidden="true">
          <div class="bar-out" style="width:${outPct.toFixed(1)}%"></div>
          <div class="bar-reas" style="width:${reasPct.toFixed(1)}%"></div>
        </div>
        <div class="bar-legend">
          <span><i class="dot" style="background:var(--accent)"></i>Output: ${fmtInt(g.tokens_output)} (${outPct.toFixed(1)}%)</span>
          <span><i class="dot" style="background:var(--cyan)"></i>Reasoning: ${fmtInt(g.tokens_reasoning)} (${reasPct.toFixed(1)}%)</span>
        </div>
      </div>`
    : g.tokens_generated != null || g.tokens_output != null
    ? `<div class="bar-block">
        <div class="bar-head">
          <span>Generated tokens</span>
          <strong class="mono">${fmtInt(g.tokens_generated ?? g.tokens_output)}</strong>
        </div>
      </div>`
    : "";

  els.drawerCategory.textContent = `${d.category || "Demo"} · ${d.created_at}`;
  els.drawerTitle.textContent = d.title;

  const highlightsHtml = (d.highlights || []).length
    ? `<div class="drawer-section">
        <h3>Highlights</h3>
        <ul class="highlights-list">${d.highlights.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>`
    : "";

  const passesHtml = (g.passes || []).length
    ? `<div class="drawer-section">
        <h3>Pass log (${g.passes.length})</h3>
        <div class="pass-list">
          ${g.passes
            .map((p) => {
              const spd = p.avg_speed_pure_tok_s || p.avg_speed_all_turns_tok_s || 0;
              return `
                <div class="pass-card">
                  <div class="pass-top">
                    <strong>${esc(p.id)}</strong>
                    <span>${esc(p.kind)}${p.timed_out ? " · timeout cap" : ""} · ${fmtDuration(p.wall_time_s)}</span>
                  </div>
                  <div class="pass-stats">
                    <span>${p.steps} steps</span>
                    <span>${p.tool_calls} tools</span>
                    <span>${fmtCompact(p.tokens_output)} out</span>
                    <span>${fmtCompact(p.tokens_reasoning)} think</span>
                    <span style="color:var(--cyan)">${spd.toFixed(1)} tok/s</span>
                    ${p.peak_context_tokens ? `<span>peak ${fmtCompact(p.peak_context_tokens)} ctx</span>` : ""}
                  </div>
                  ${p.note ? `<p class="pass-note">${esc(p.note)}</p>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>`
    : "";

  els.drawerBody.innerHTML = `
    <img class="drawer-preview" src="${esc(demoPreviewUrl(d))}" alt="${esc(d.title)} preview">

    <div class="action-row">
      <button class="btn btn-primary" type="button" data-launch="${esc(d.slug)}">Launch live demo</button>
      ${compareLink(d)}
      <a class="btn btn-secondary" href="${esc(demoEntryUrl(d))}" target="_blank" rel="noopener">Open standalone &#8599;</a>
      <a class="btn btn-ghost" href="./demos/${esc(d.slug)}/meta.json" target="_blank" rel="noopener">meta.json</a>
      <a class="btn btn-ghost" href="./demos/${esc(d.slug)}/README.md" target="_blank" rel="noopener">README</a>
    </div>

    <p style="margin:0; color:var(--text-muted); font-size:0.92rem">${esc(d.summary)}</p>

    ${highlightsHtml}

    ${
      tokenBarHtml || g.peak_context_tokens
        ? `<div class="drawer-section">
            <h3>Token and context distribution</h3>
            ${tokenBarHtml}
            ${
              g.peak_context_tokens
                ? `<div class="bar-block" style="margin-top:${tokenBarHtml ? "8px" : "0"}">
                    <div class="bar-head">
                      <span>Peak context reached</span>
                      <strong class="mono">${fmtInt(g.peak_context_tokens)} / ${fmtInt(ctxWindow)} (${ctxPct.toFixed(1)}%)</strong>
                    </div>
                    <div class="bar-track" aria-hidden="true">
                      <div class="bar-ctx" style="width:${ctxPct.toFixed(1)}%"></div>
                    </div>
                    <div class="bar-legend">
                      <span>Prompt tokens total: ${fmtInt(g.tokens_prompt_total || 0)}</span>
                      ${g.kv_cache_hit_pct != null ? `<span>Prefix cache hit: ${g.kv_cache_hit_pct.toFixed(1)}%</span>` : ""}
                    </div>
                  </div>`
                : ""
            }
          </div>`
        : ""
    }

    <div class="drawer-section">
      <h3>Measured telemetry</h3>
      ${g.note ? `<p class="section-sub">${esc(g.note)}</p>` : ""}
      <table class="kv-table">
        <tr><th>Average speed (non-shell turns)</th><td style="color:var(--cyan)">${fmtSpeed(d)}</td></tr>
        ${g.avg_speed_all_turns_tok_s != null ? `<tr><th>Average speed (all turns incl. tools)</th><td>${g.avg_speed_all_turns_tok_s.toFixed(1)} tok/s</td></tr>` : ""}
        ${g.peak_turn_speed_tok_s != null ? `<tr><th>Peak single-turn speed</th><td>${g.peak_turn_speed_tok_s.toFixed(1)} tok/s</td></tr>` : ""}
        ${g.wall_time_s != null ? `<tr><th>Total wall time</th><td>${fmtDuration(g.wall_time_s)} (${g.wall_time_s.toFixed(1)} s)</td></tr>` : ""}
        ${g.active_turn_time_s != null ? `<tr><th>Active turn time</th><td>${fmtDuration(g.active_turn_time_s)} (${g.active_turn_time_s.toFixed(1)} s)</td></tr>` : ""}
        <tr><th>Passes / steps / tool calls</th><td>${g.passes_count} passes${g.steps != null ? ` &middot; ${fmtInt(g.steps)} steps` : ""}${g.tool_calls != null ? ` &middot; ${fmtInt(g.tool_calls)} tool calls` : ""}</td></tr>
        <tr><th>Source output</th><td>${c.files_count} files &middot; ${fmtInt(c.total_lines)} lines &middot; ${fmtKb(c.total_bytes)} &middot; ${c.external_dependencies ?? 0} external deps</td></tr>
        ${
          audit.viewport
            ? `<tr><th>Browser audit</th><td>${audit.console_errors} console / ${audit.page_errors} page / ${audit.failed_requests} network errors (${esc(audit.viewport)}, ${audit.controls_count} controls)</td></tr>`
            : ""
        }
      </table>
    </div>

    <div class="drawer-section">
      <h3>Model, runtime, and hardware</h3>
      <table class="kv-table">
        <tr><th>Model</th><td>${esc(m.name)}</td></tr>
        ${m.deployment ? `<tr><th>Deployment</th><td>${esc(m.deployment)}</td></tr>` : ""}
        ${m.provider ? `<tr><th>Provider</th><td>${esc(m.provider)}</td></tr>` : ""}
        ${m.architecture ? `<tr><th>Architecture</th><td>${esc(m.architecture)}</td></tr>` : ""}
        ${m.checkpoint ? `<tr><th>Checkpoint</th><td>${esc(m.checkpoint)}${m.revision ? ` (${esc(m.revision.slice(0, 10))})` : ""}</td></tr>` : ""}
        <tr><th>Quantization</th><td>${esc(m.quantization || "Cloud API")}${m.quantization_detail ? ` (${esc(m.quantization_detail)})` : ""}</td></tr>
        ${m.kv_cache ? `<tr><th>KV cache</th><td>${esc(m.kv_cache)}</td></tr>` : ""}
        <tr><th>Hardware</th><td>${esc(h.name)}${h.chip || h.memory ? ` (${esc([h.chip, h.memory].filter(Boolean).join(", "))})` : ""}</td></tr>
        ${r.engine ? `<tr><th>Inference engine</th><td>${esc(r.engine)}${r.engine_version ? ` ${esc(r.engine_version)}` : ""}</td></tr>` : ""}
        ${r.speculative_decoding ? `<tr><th>Speculative decoding</th><td>${esc(r.speculative_decoding)}</td></tr>` : ""}
        ${r.harness ? `<tr><th>Agent harness</th><td>${esc(r.harness)}</td></tr>` : ""}
        ${r.reasoning_effort ? `<tr><th>Reasoning effort</th><td>${esc(r.reasoning_effort)}</td></tr>` : ""}
        ${r.temperature != null ? `<tr><th>Sampling</th><td>temperature ${r.temperature}${r.top_p != null ? `, top_p ${r.top_p}` : ""}</td></tr>` : ""}
        ${d.author?.github ? `<tr><th>Submitted by</th><td><a href="https://github.com/${encodeURIComponent(d.author.github)}" target="_blank" rel="noopener" style="color:var(--accent)">@${esc(d.author.github)}</a></td></tr>` : ""}
      </table>
    </div>

    ${passesHtml}

    <div class="drawer-section">
      <div class="prompt-header">
        <h3 style="margin:0">Original prompt</h3>
        <button id="copyPromptBtn" class="table-btn" type="button">Copy prompt</button>
      </div>
      <pre id="drawerPromptBox" class="prompt-box">Loading prompt...</pre>
    </div>

    <div class="drawer-section">
      <h3>App files</h3>
      <div class="meta-pills">
        ${(c.files || []).map((f) => `<span class="meta-pill">app/${esc(f)}</span>`).join("")}
      </div>
    </div>
  `;

  els.drawerBackdrop.hidden = false;
  els.specDrawer.classList.add("open");
  els.specDrawer.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  if (pushHash && !state.activeStageSlug) {
    history.replaceState(null, "", `#specs=${encodeURIComponent(slug)}`);
  }

  const promptUrl = demoPromptUrl(d);
  const promptBox = document.getElementById("drawerPromptBox");
  const copyBtn = document.getElementById("copyPromptBtn");
  if (!promptUrl) {
    promptBox.textContent = "No prompt file attached for this demo.";
    copyBtn.hidden = true;
    return;
  }

  try {
    let promptText = state.promptCache.get(slug);
    if (promptText == null) {
      const resp = await fetch(promptUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      promptText = await resp.text();
      state.promptCache.set(slug, promptText);
    }
    if (state.activeDrawerSlug === slug) {
      promptBox.textContent = promptText;
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(promptText);
          copyBtn.textContent = "Copied";
          setTimeout(() => (copyBtn.textContent = "Copy prompt"), 1500);
        } catch {
          copyBtn.textContent = "Copy failed";
        }
      };
    }
  } catch (err) {
    if (state.activeDrawerSlug === slug) {
      promptBox.textContent = `Could not load prompt (${err.message}).`;
    }
  }
}

function closeDrawer(clearHash = true) {
  state.activeDrawerSlug = null;
  els.specDrawer.classList.remove("open");
  els.specDrawer.setAttribute("aria-hidden", "true");
  els.drawerBackdrop.hidden = true;
  if (!state.activeStageSlug) {
    document.body.classList.remove("modal-open");
    if (clearHash && location.hash.startsWith("#specs=")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
}

/* Full-Bleed Live Stage */
function openStage(slug, pushHash = true) {
  const d = state.demos.find((item) => item.slug === slug);
  if (!d) return;
  closeDrawer(false);

  state.activeStageSlug = slug;
  const entry = demoEntryUrl(d);
  els.stageTitle.textContent = d.title;
  const stageParts = [d.model.name, d.model.quantization || "Cloud API"];
  if (speedValue(d) != null) stageParts.push(fmtSpeed(d));
  const stageTok = d.generation.tokens_generated ?? d.generation.tokens_output;
  if (stageTok != null) stageParts.push(`${fmtCompact(stageTok)} tok`);
  els.stageSpecs.textContent = stageParts.join(" · ");
  els.stageOpenDirect.href = entry;
  els.stageFrame.src = entry;
  els.stageOverlay.hidden = false;
  document.body.classList.add("modal-open");

  if (pushHash) {
    history.replaceState(null, "", `#demo=${encodeURIComponent(slug)}`);
  }
}

function closeStage(clearHash = true) {
  if (!state.activeStageSlug) return;
  state.activeStageSlug = null;
  els.stageOverlay.hidden = true;
  els.stageFrame.src = "about:blank";
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  if (!state.activeDrawerSlug) {
    document.body.classList.remove("modal-open");
  }
  if (clearHash && location.hash.startsWith("#demo=")) {
    history.replaceState(null, "", location.pathname + location.search);
  }
}

/* Events */
function bindEvents() {
  document.addEventListener("click", (e) => {
    const launchEl = e.target.closest("[data-launch]");
    if (launchEl) {
      e.preventDefault();
      openStage(launchEl.dataset.launch);
      return;
    }
    const inspectEl = e.target.closest("[data-inspect]");
    if (inspectEl) {
      e.preventDefault();
      openDrawer(inspectEl.dataset.inspect);
      return;
    }
    const chipEl = e.target.closest(".chip[data-tag]");
    if (chipEl) {
      state.tag = chipEl.dataset.tag;
      for (const c of els.tagChips.querySelectorAll(".chip")) {
        c.classList.toggle("active", c.dataset.tag === state.tag);
      }
      renderCatalog();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.activeDrawerSlug) {
        closeDrawer();
      } else if (state.activeStageSlug) {
        closeStage();
      }
      return;
    }
    if (
      e.key === "/" &&
      document.activeElement?.tagName !== "INPUT" &&
      document.activeElement?.tagName !== "TEXTAREA" &&
      !state.activeStageSlug &&
      !state.activeDrawerSlug
    ) {
      e.preventDefault();
      els.searchInput.focus();
    }
    if (e.key === "Enter" && e.target.matches("[data-launch][role='button']")) {
      openStage(e.target.dataset.launch);
    }
  });

  els.searchInput.addEventListener("input", () => {
    state.search = els.searchInput.value;
    renderCatalog();
  });

  els.filterModel.addEventListener("change", () => {
    state.model = els.filterModel.value;
    renderCatalog();
  });

  els.filterQuant.addEventListener("change", () => {
    state.quant = els.filterQuant.value;
    renderCatalog();
  });

  els.filterHardware.addEventListener("change", () => {
    state.hardware = els.filterHardware.value;
    renderCatalog();
  });

  els.sortSelect.addEventListener("change", () => {
    state.sort = els.sortSelect.value;
    renderCatalog();
  });

  const setView = (view) => {
    state.view = view;
    els.viewGridBtn.classList.toggle("active", view === "grid");
    els.viewTableBtn.classList.toggle("active", view === "table");
    renderCatalog();
  };
  els.viewGridBtn.addEventListener("click", () => setView("grid"));
  els.viewTableBtn.addEventListener("click", () => setView("table"));

  els.resetFiltersBtn.addEventListener("click", () => {
    state.search = "";
    state.model = "all";
    state.quant = "all";
    state.hardware = "all";
    state.tag = "all";
    state.sort = "featured";
    els.searchInput.value = "";
    els.filterModel.value = "all";
    els.filterQuant.value = "all";
    els.filterHardware.value = "all";
    els.sortSelect.value = "featured";
    for (const c of els.tagChips.querySelectorAll(".chip")) {
      c.classList.toggle("active", c.dataset.tag === "all");
    }
    renderCatalog();
  });

  els.drawerClose.addEventListener("click", () => closeDrawer());
  els.drawerBackdrop.addEventListener("click", () => closeDrawer());

  els.stageBackBtn.addEventListener("click", () => closeStage());
  els.stageInspectBtn.addEventListener("click", () => {
    if (state.activeStageSlug) openDrawer(state.activeStageSlug, false);
  });
  els.stageReloadBtn.addEventListener("click", () => {
    if (state.activeStageSlug) {
      const d = state.demos.find((item) => item.slug === state.activeStageSlug);
      if (d) els.stageFrame.src = demoEntryUrl(d);
    }
  });
  els.stageFullscreenBtn.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      els.stageOverlay.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  window.addEventListener("hashchange", syncFromHash);
}

function syncFromHash() {
  const h = location.hash || "";
  syncComparison(h);
  if (h === "#compare") document.getElementById("compare").scrollIntoView();
  if (h.startsWith("#demo=")) {
    const slug = decodeURIComponent(h.slice(6));
    if (state.demos.some((d) => d.slug === slug)) {
      if (slug !== state.activeStageSlug) openStage(slug, false);
      return;
    }
    closeStage(false);
    closeDrawer(false);
    return;
  }
  if (h.startsWith("#specs=")) {
    const slug = decodeURIComponent(h.slice(7));
    if (state.activeStageSlug) closeStage(false);
    if (state.demos.some((d) => d.slug === slug)) {
      if (slug !== state.activeDrawerSlug) openDrawer(slug, false);
      return;
    }
    closeDrawer(false);
    return;
  }
  if (state.activeStageSlug) closeStage(false);
  if (state.activeDrawerSlug) closeDrawer(false);
}

async function loadRepoStars() {
  if (!els.repoStarCount) return;
  const cacheKey = `gh-stars:${REPO_SLUG}`;
  const setCount = (count) => {
    const num = Number(count);
    if (!Number.isFinite(num) || num < 0) return;
    els.repoStarCount.textContent = fmtCompact(num);
    els.repoStarCount.hidden = false;
    if (els.repoStarsLink) {
      els.repoStarsLink.title = `${fmtInt(num)} stars on GitHub`;
      els.repoStarsLink.setAttribute("aria-label", `${fmtInt(num)} stars on GitHub`);
    }
  };

  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (raw) {
      const cached = JSON.parse(raw);
      if (Date.now() - cached.ts < 5 * 60 * 1000) {
        setCount(cached.stars);
        return;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const resp = await fetch(`https://api.github.com/repos/${REPO_SLUG}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (typeof data.stargazers_count === "number") {
      setCount(data.stargazers_count);
      try {
        sessionStorage.setItem(
          cacheKey,
          JSON.stringify({ stars: data.stargazers_count, ts: Date.now() })
        );
      } catch {
        // ignore storage errors
      }
    }
  } catch {
    // keep static Star pill cleanly when offline or rate-limited
  }
}

async function init() {
  initTheme();
  bindEvents();
  loadRepoStars();
  try {
    const resp = await fetch("./demos/manifest.json", { cache: "no-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const manifest = await resp.json();
    state.manifest = manifest;
    state.demos = manifest.demos || [];
    initComparisons(manifest, { esc, demoEntryUrl, demoPreviewUrl, demoPromptUrl, fmtInt, fmtDuration });
    renderStats(manifest);
    renderFeatured(state.demos);
    populateFilters(manifest);
    renderCatalog();
    syncFromHash();
  } catch (err) {
    els.resultsCount.textContent = `Failed to load demos/manifest.json (${err.message}).`;
    els.catalogGrid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1">
        <p>Could not load <code>demos/manifest.json</code>. Serve this repository over HTTP (for example <code>python3 -m http.server 8080</code>) or GitHub Pages.</p>
      </div>
    `;
  }
}

init();
