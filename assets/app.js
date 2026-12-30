import { initComparisons, compareLink, syncComparison } from "./compare.js?v=gallery-2";

const $ = id => document.getElementById(id);
const els = {
  drawerBody: $("drawerBody"), drawerTitle: $("drawerTitle"),
  drawerCategory: $("drawerCategory"), specDrawer: $("specDrawer")
};
const state = { demos: [], activeDrawerSlug: null, promptCache: new Map() };
const search = $("searchInput");
const compact = matchMedia("(max-width: 700px)");
function searchHint() {
  search.placeholder = compact.matches ? "Search demos" : "Search demos, models, tags…";
}
compact.addEventListener("change", searchHint);
searchHint();
const filters = $("filters");
const grid = $("catalogGrid");
const stage = $("stageOverlay");
const frame = $("stageFrame");
const about = $("about");
const drawer = els.specDrawer;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let page = 1;
let activeDemo;

// Nine cards plus the Pelagic feature. The complete, generated manifest makes
// filtering across pages possible without downloading any off-page media.
const PAGE_SIZE = 9;
const picks = new Map([
  ["event-horizon-gemini-helium", 1.56],
  ["skyward-marches", 1.14],
  ["lantern-tide-gemini-helium", 1.11],
  ["ferrofluid-sculptor-gemini-helium", 1.39],
  ["the-last-dragon-gemini-helium", 1.13],
  ["helios", 1.06],
  ["origami-metamorphosis", 1.24],
  ["inside-the-loop", 1.14],
  ["domino-cathedral", 1.18],
]);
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

// An explicit refresh also requests fresh previews, entry pages and prompts.
let assetRevision = "";
function demoEntryUrl(demo) {
  return `./demos/${encodeURIComponent(demo.slug)}/${demo.entry}${assetRevision}`;
}

function demoPreviewUrl(demo) {
  return `./demos/${encodeURIComponent(demo.slug)}/${demo.preview}${assetRevision}`;
}

function demoPromptUrl(demo) {
  return demo.prompt_file
    ? `./demos/${encodeURIComponent(demo.slug)}/${demo.prompt_file}${assetRevision}`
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


function theme(light) {
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("themeToggle").setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
  $("themeToggle").querySelector("use").setAttribute("href", light ? "#moon" : "#sun");
}
try { theme(localStorage.getItem("llm-demos-theme") === "light"); } catch {}
$("themeToggle").onclick = () => {
  theme(document.documentElement.dataset.theme !== "light");
  try { localStorage.setItem("llm-demos-theme", document.documentElement.dataset.theme); } catch {}
};

const facets = {
  category: ["categories", d => d.category],
  model: ["models", d => d.model.name],
  hardware: ["hardware", d => d.hardware.name],
  quant: ["quantizations", d => d.model.quantization || "Cloud API"]
};
const releaseTime = d => Date.parse(d.published_at || d.created_at) || 0;
const sorters = {
  title: (a,b) => a.title.localeCompare(b.title),
  date: (a,b) => releaseTime(b) - releaseTime(a),
  lines: (a,b) => b.code.total_lines - a.code.total_lines,
  speed: (a,b) => (speedValue(b) ?? -1) - (speedValue(a) ?? -1),
  time: (a,b) => (a.generation.wall_time_s ?? Infinity) - (b.generation.wall_time_s ?? Infinity),
  tokens: (a,b) => (b.generation.tokens_generated ?? b.generation.tokens_output ?? -1)
    - (a.generation.tokens_generated ?? a.generation.tokens_output ?? -1)
};
const normalize = s => s.toLowerCase().replace(/[-_]/g, " ");
function results() {
  const terms = normalize(search.value).trim().split(/\s+/);
  const selected = Object.entries(facets).filter(([id]) => $(id).value);
  const count = selected.length + Number($("sort").value !== "date");
  const badge = $("filterToggle").querySelector("b");
  badge.hidden = !count;
  badge.textContent = count;
  const matches = state.demos.filter(d => {
    if (selected.some(([id, [, get]]) => get(d) !== $(id).value)) return false;
    const haystack = normalize([d.slug,d.title,d.subtitle,d.summary,d.category,d.model.name,
      d.model.quantization,d.hardware.name,d.author?.github,...(d.tags || [])].join(" "));
    return terms.every(t => haystack.includes(t));
  });
  const sort = sorters[$("sort").value];
  return sort ? matches.sort(sort) : matches;
}

function pager(nav, current, total, change) {
  nav.replaceChildren();
  nav.hidden = total < 2;
  if (nav.hidden) return;
  const add = (n, label, icon) => {
    const button = document.createElement("button");
    button.className = "icon";
    button.setAttribute("aria-label", label);
    if (icon) button.innerHTML = `<svg><use href="#${icon}"/></svg>`;
    else button.textContent = n;
    if (current === n) button.setAttribute("aria-current", "page");
    button.disabled = n < 1 || n > total;
    button.onclick = () => change(n);
    nav.append(button);
  };
  add(current - 1, "Previous page", "left");
  const start = Math.max(1, Math.min(current - 2, total - 4));
  for (let i = start; i <= Math.min(total, start+4); i++) add(i, `Page ${i} of ${total}`);
  add(current + 1, "Next page", "right");
}

// Native lazy loading may fetch several screens ahead. Observe the actual
// cards too so a short viewport never downloads an entire page at once.
const previews = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    target.src = target.dataset.src;
    previews.unobserve(target);
  }
}, {rootMargin: "160px 0px"});

function card(d) {
  const title = esc(d.title);
  const name = esc(d.model.name);
  const slug = encodeURIComponent(d.slug);
  return `<article class="card" data-demo="${slug}">
    <div class="cover" style="--crop:${picks.get(d.slug) || 1}">
      <img loading="lazy" decoding="async" data-src="${esc(demoPreviewUrl(d))}" width="1280" height="720" alt="">
      <span class="watch"><svg><use href="#play"/></svg></span>
    </div>
    <div class="meta">
      <div class="summary">
        <a class="launch" href="#demo=${slug}" aria-label="Launch ${title} by ${name}">${title}</a>
        <p title="${name}">${name} &nbsp;·&nbsp; ${esc(d.category)}</p>
      </div>
      <div class="run-data">
        <span>Passes<strong>${fmtInt(d.generation.passes_count)}</strong></span>
        <span>Lines<strong>${fmtInt(d.code.total_lines)}</strong></span>
        <span>Tokens<strong>${fmtCompact(d.generation.tokens_generated)}</strong></span>
        <span>Speed<strong>${fmtSpeed(d)}</strong></span>
      </div>
      <a class="details icon" href="#specs=${slug}" aria-label="Details for ${title} by ${name}" title="Details and prompt"><svg><use href="#info"/></svg></a>
    </div>
  </article>`;
}

function render() {
  const demos = results();
  const start = (page - 1) * PAGE_SIZE;
  $("resultsCount").textContent = demos.length;
  $("emptyState").hidden = !!demos.length;
  previews.disconnect();
  grid.innerHTML = demos.slice(start, start + PAGE_SIZE).map(card).join("");
  grid.querySelectorAll("img").forEach(img => previews.observe(img));
  pager($("pages"), page, Math.ceil(demos.length / PAGE_SIZE), n => {
    page = n;
    render();
    $("catalog").scrollIntoView();
    grid.querySelector("a")?.focus({preventScroll: true});
  });
}

function setupGallery() {
  $("filterToggle").onclick = () => {
    filters.hidden = !filters.hidden;
    $("filterToggle").setAttribute("aria-expanded", String(!filters.hidden));
  };
  function resetPage() {
    page = 1;
    render();
  }
  search.oninput = filters.onchange = resetPage;
  document.querySelectorAll(".reset").forEach(btn => btn.onclick = () => {
    search.value = "";
    filters.querySelectorAll("select").forEach(el => el.selectedIndex = 0);
    resetPage();
    search.focus();
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target === search ||
        $("catalog").hidden || document.querySelector("dialog[open]")) return;
    e.preventDefault();
    search.focus();
    search.select();
  });
  for (const list of [true,false]) {
    const button = list ? $("viewTableBtn") : $("viewGridBtn");
    button.onclick = () => {
      $("viewGridBtn").setAttribute("aria-pressed", String(!list));
      $("viewTableBtn").setAttribute("aria-pressed", String(list));
      grid.classList.toggle("rows", list);
    };
  }
}

function updateGallery(manifest) {
  for (const [id, [key]] of Object.entries(facets)) {
    const select = $(id);
    const previous = select.value;
    select.replaceChildren(new Option("All " + key, ""));
    for (const value of manifest.facets[key]) select.add(new Option(value, value));
    if (manifest.facets[key].includes(previous)) select.value = previous;
  }
  page = 1;
  const s = manifest.stats;
  $("stats").textContent = `${s.demo_count} demos from ${s.model_count} models · ${fmtInt(s.total_lines)} lines of code`;
  render();
}
async function openDrawer(slug) {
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

  els.drawerCategory.textContent = [d.category, d.created_at?.slice(0, 10)].filter(Boolean).join(" · ");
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
        <button id="copyPromptBtn" disabled class="table-btn" type="button">Copy prompt</button>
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
  drawer.showModal();
  els.drawerBody.scrollTop = 0;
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
      copyBtn.disabled = false;
      copyBtn.onclick = () => copyPrompt(copyBtn, promptBox, "Copy prompt");
    }
  } catch (err) {
    if (state.activeDrawerSlug === slug) {
      promptBox.textContent = `Could not load prompt (${err.message}).`;
    }
  }
}

const invite = $("starInvite");
const copyCountKey = "llm-demos:prompt-copies";
const starClickedKey = "llm-demos:star-link-clicked";
let copyCount = 0;
let starClicked = false;

function alreadyClickedStar() {
  try { return starClicked || localStorage.getItem(starClickedKey) === "1"; }
  catch { return starClicked; }
}

function dismissStarInvite() {
  starClicked = true;
  try { localStorage.setItem(starClickedKey, "1"); } catch {}
  invite.close();
}

const starLink = invite.querySelector("a");
starLink.onclick = dismissStarInvite;
starLink.onauxclick = event => {
  if (event.button === 1) dismissStarInvite();
};
window.addEventListener("storage", event => {
  if (event.key === starClickedKey && event.newValue === "1" && invite.open) invite.close();
});

// Re-read on each copy to include other tabs. Keep counting in memory when
// the browser blocks storage. Only the count is saved, never the prompt.
function recordCopy() {
  try {
    const saved = Number(localStorage.getItem(copyCountKey));
    if (Number.isSafeInteger(saved) && saved >= 0) copyCount = Math.max(saved, copyCount);
  } catch {}
  copyCount++;
  try { localStorage.setItem(copyCountKey, String(copyCount)); } catch {}
  return copyCount;
}

invite.onclick = event => {
  // The form fills the dialog so only a backdrop click targets the dialog itself.
  if (event.target === invite) invite.close();
};

async function copyPrompt(button, source, label) {
  const parent = button.closest("dialog");
  const text = source.textContent;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    if (parent.open && button.isConnected) {
      window.getSelection().selectAllChildren(source);
      button.textContent = "Text selected";
    }
    return;
  }
  const showInvite = !alreadyClickedStar() && recordCopy() % 5 === 0;
  if (!parent.open || !button.isConnected || source.textContent !== text) return;
  button.textContent = "Copied";
  setTimeout(() => {
    if (button.textContent === "Copied") button.textContent = label;
  }, 2000);
  if (showInvite && !invite.open) invite.showModal();
}

function clearHash(prefix) {
  if (location.hash.startsWith(prefix)) {
    history.replaceState(null, "", $("compare").hidden ? location.pathname + location.search : "#compare");
  }
}
drawer.onclose = () => {
  state.activeDrawerSlug = null;
  clearHash("#specs=");
};
$("drawerClose").onclick = () => drawer.close();
drawer.onclick = e => {
  const launch = e.target.closest("[data-launch]");
  if (!launch) return;
  drawer.close();
  location.hash = "demo=" + encodeURIComponent(launch.dataset.launch);
};
about.querySelector("button").onclick = () => about.close();
about.onclose = () => clearHash("#methodology");

const canvas = document.querySelector(".ocean canvas");
function webGLAvailable() {
  return !!canvas.getContext("webgl2", {antialias: true, powerPreference: "low-power"});
}

function openStage(d) {
  activeDemo = d;
  $("stageTitle").textContent = d.title;
  $("stageSpecs").textContent = d.model.name;
  const fallback = ["pelagic", "pelagic-gemini-helium"].includes(d.slug) && !webGLAvailable();
  $("stageOpenDirect").href = demoEntryUrl(d);
  $("stageReloadBtn").hidden = frame.hidden = fallback;
  $("stageFullscreenBtn").hidden = fallback || !document.fullscreenEnabled;
  $("noWebGL").hidden = !fallback;
  if (fallback) {
    frame.removeAttribute("src");
    $("noWebGL").querySelector("img").src = demoPreviewUrl(d);
  } else {
    frame.src = demoEntryUrl(d);
  }
  frame.title = d.title;
  stage.showModal();
}
$("stageBackBtn").onclick = () => stage.close();
stage.onclose = () => {
  frame.removeAttribute("src");
  activeDemo = null;
  clearHash("#demo=");
};
$("stageInspectBtn").onclick = () => openDrawer(activeDemo.slug);
$("stageReloadBtn").onclick = () => { frame.src = frame.src; };
$("stageFullscreenBtn").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else frame.requestFullscreen();
};

function syncFromHash() {
  if (invite.open) invite.close();
  const hash = location.hash;
  const demo = state.demos.find(d => hash === "#demo=" + encodeURIComponent(d.slug));
  const specs = state.demos.find(d => hash === "#specs=" + encodeURIComponent(d.slug));
  if (!specs && drawer.open) drawer.close();
  if (!demo && stage.open) stage.close();
  if (hash !== "#methodology" && about.open) about.close();
  if (["#top", "#featured", "#catalog", "#compare", ""].includes(hash)) {
    const compare = hash === "#compare";
    $("catalog").hidden = compare;
    $("featured").hidden = compare;
    $("compare").hidden = !compare;
    document.body.classList.toggle("comparing", compare);
    $("compareNav").removeAttribute("aria-current");
    $("galleryNav").removeAttribute("aria-current");
    $(compare ? "compareNav" : "galleryNav").setAttribute("aria-current","page");
    if (compare || hash === "#top") window.scrollTo(0,0);
    if (hash === "#catalog") $("catalog").scrollIntoView();
  }
  syncComparison(hash);
  if (hash === "#methodology") about.showModal();
  if (demo && demo !== activeDemo) openStage(demo);
  if (specs && state.activeDrawerSlug !== specs.slug) openDrawer(specs.slug);
}

const refreshButton = $("refreshGallery");
const refreshStatus = $("refreshStatus");
let hideStatus;
let initialized = false;

async function loadGallery(manual = false) {
  if (refreshButton.disabled) return;
  refreshButton.disabled = true;
  clearTimeout(hideStatus);
  refreshStatus.textContent = manual ? "Checking for new demos…" : "";
  try {
    // Pages and intermediate caches can keep the old index after a release.
    // Only the small JSON index needs a unique URL on each visit.
    const revision = Date.now();
    const response = await fetch(`./demos/manifest.json?v=${revision}`, {cache: "no-store"});
    if (!response.ok) throw new Error("Missing demo index");
    const manifest = await response.json();
    if (!Array.isArray(manifest.demos) || !manifest.stats ||
        !Object.values(facets).every(([key]) => Array.isArray(manifest.facets?.[key]))) {
      throw new Error("Incomplete demo index");
    }
    const order = [...picks.keys()];
    const rank = d => picks.has(d.slug) ? order.indexOf(d.slug) : order.length;
    state.demos = [...manifest.demos].sort((a,b) => rank(a) - rank(b));
    state.promptCache.clear();
    if (manual) assetRevision = `?refresh=${revision}`;
    if (!initialized) {
      setupGallery();
      window.addEventListener("hashchange",syncFromHash);
    }
    updateGallery(manifest);
    initComparisons(manifest, {esc, demoEntryUrl, demoPreviewUrl, demoPromptUrl, fmtInt, fmtDuration, pager, copyPrompt});
    if (!initialized) {
      initialized = true;
      syncFromHash();
      preparePreview();
    } else if (!document.querySelector("dialog[open]") && /^#(demo|specs)=/.test(location.hash)) {
      syncFromHash();
    }
    if (manual) refreshStatus.textContent = `Gallery refreshed · ${state.demos.length} demos`;
  } catch {
    if (!initialized) grid.textContent = "Could not load the gallery. Use Refresh to try again.";
    else refreshStatus.textContent = "Refresh failed. Showing the previous gallery.";
  } finally {
    refreshButton.disabled = false;
    hideStatus = setTimeout(() => { refreshStatus.textContent = ""; }, 4500);
  }
}

refreshButton.onclick = () => loadGallery(true);
window.addEventListener("pageshow", event => {
  if (event.persisted && !$("catalog").hidden && !document.querySelector("dialog[open]")) loadGallery();
});
loadGallery();

// Load the 3D scene separately from the searchable index. The poster stays
// visible on browsers without WebGL2 and when data saving is enabled.
function preparePreview() {
  if (navigator.connection?.saveData) return;
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || document.querySelector("dialog[open]")) return;
    observer.disconnect();
    dialogs.disconnect();
    if (!webGLAvailable()) return;
    import("./pelagic.js").then(({mount}) => mount(canvas,motion))
      .catch(error => console.warn("Using Pelagic poster",error));
  });
  function observePreview() {
    if (document.querySelector("dialog[open]")) observer.unobserve(canvas);
    else observer.observe(canvas);
  }
  const dialogs = new MutationObserver(observePreview);
  dialogs.observe(document.body, {subtree:true, attributeFilter:["open"]});
  observePreview();
}
