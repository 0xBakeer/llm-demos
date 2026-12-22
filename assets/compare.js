// The catalog builder groups runs by prompt contents, independent of title or model.
const groups = new Map();
const dialog = document.getElementById("comparison");
const panes = document.getElementById("pairPanes");
const promptDialog = document.getElementById("sharedPrompt");
const promptText = document.getElementById("pairText");
const copy = document.getElementById("pairCopy");
let pair = [];
let ui;
let showFirstPage;

function url(a, b) {
  return `#compare=${encodeURIComponent(a.slug)},${encodeURIComponent(b.slug)}`;
}

export function compareLink(demo, style = "btn btn-secondary") {
  const other = groups.get(demo.slug)?.find(d => d !== demo);
  return other ? `<a class="${style}" href="${url(demo, other)}">Compare</a>` : "";
}

function label(d) {
  const effort = d.runtime?.reasoning_effort;
  return [d.model.name, effort === "max" ? "Max" : effort].filter(Boolean).join(" · ");
}

export function initComparisons(manifest, helpers) {
  ui = helpers;
  const { esc, demoPreviewUrl } = ui;
  const bySlug = new Map(manifest.demos.map(d => [d.slug, d]));
  const sets = (manifest.comparisons || [])
    .map(slugs => slugs.map(slug => bySlug.get(slug)).filter(Boolean))
    .filter(set => set.length >= 2);
  if (!sets.length) {
    document.getElementById("compareNav").hidden = true;
    return;
  }
  for (const set of sets) {
    for (const d of set) groups.set(d.slug, set);
  }
  function showPage(page) {
    const start = (page - 1) * 4;
    document.getElementById("compareList").innerHTML = sets.slice(start, start + 4).map(set => {
      const [a, b] = set;
      return `<a class="pair-link" href="${url(a, b)}">
        <div class="pair-images">${[a, b].map(d =>
          `<img loading="lazy" src="${esc(demoPreviewUrl(d))}" alt="" width="1280" height="720">`
        ).join("")}</div>
        <div class="pair-caption">
          <strong>${esc(a.title)} <span aria-hidden="true">→</span></strong>
          <span>${esc(a.model.name)} <i>vs</i> ${esc(b.model.name)}${set.length > 2 ? ` +${set.length - 2}` : ""}</span>
        </div>
      </a>`;
    }).join("");
    ui.pager(document.getElementById("comparePages"), page, Math.ceil(sets.length / 4), n => {
      showPage(n);
      window.scrollTo(0, 0);
      document.querySelector("#compareList a").focus({preventScroll: true});
    });
  }
  showFirstPage = () => showPage(1);

  document.getElementById("pairClose").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (location.hash.startsWith("#compare=")) {
      history.replaceState(null, "", document.getElementById("compare").hidden ? location.pathname + location.search : "#compare");
    }
    sizes.disconnect();
    panes.replaceChildren();
    pair = [];
  };
  document.getElementById("pairRestart").onclick = () => {
    panes.querySelectorAll("iframe").forEach(frame => { frame.src = frame.src; });
  };
  document.getElementById("pairPrompt").onclick = showPrompt;
  document.getElementById("promptClose").onclick = () => promptDialog.close();
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(promptText.textContent);
      copy.textContent = "Copied";
    } catch {
      window.getSelection().selectAllChildren(promptText);
      copy.textContent = "Text selected";
    }
  };
  panes.onchange = event => {
    const next = [...pair];
    next[Number(event.target.dataset.side)] = bySlug.get(event.target.value);
    location.hash = url(...next);
  };
}

async function showPrompt() {
  const source = pair[0];
  promptText.textContent = "Loading…";
  copy.disabled = true;
  copy.textContent = "Copy";
  promptDialog.showModal();
  try {
    const response = await fetch(ui.demoPromptUrl(source));
    if (!response.ok) throw new Error();
    const text = await response.text();
    if (pair[0] !== source) return;
    promptText.textContent = text;
    promptText.scrollTop = 0;
    copy.disabled = false;
  } catch {
    if (pair[0] === source) promptText.textContent = "Could not load the prompt. Close and reopen to retry.";
  }
}

// Fit a desktop layout into each pane without changing the demos or their pointer coordinates.
const sizes = new ResizeObserver(entries => {
  for (const { target, contentRect: { width, height } } of entries) {
    if (!width || !height) continue;
    const scale = Math.min(1, width / 1000, height / 660);
    const frame = target.querySelector("iframe");
    frame.style.width = `${width / scale}px`;
    frame.style.height = `${height / scale}px`;
    frame.style.transform = `scale(${scale})`;
  }
});

function paneHtml(d, side, set) {
  const { esc, demoEntryUrl, fmtInt, fmtDuration } = ui;
  const other = pair[1 - side];
  const metrics = [
    d.runtime?.harness?.split(" (")[0], fmtInt(d.code.total_lines) + " LOC",
    d.generation.tokens_generated != null && fmtInt(d.generation.tokens_generated) + " tokens",
    d.generation.wall_time_s != null && fmtDuration(d.generation.wall_time_s),
    d.generation.passes_count + (d.generation.passes_count === 1 ? " pass" : " passes")
  ].filter(Boolean);
  const name = set.length === 2 ? `<strong>${esc(label(d))}</strong>` :
    `<select data-side="${side}" aria-label="Model ${side + 1}">${set.map(run =>
      `<option value="${esc(run.slug)}" ${run === other ? "disabled" : ""} ${run === d ? "selected" : ""}>${esc(label(run))}</option>`
    ).join("")}</select>`;
  return `<section class="pair-pane" aria-label="${esc(label(d))}">
    <header>
      <div>${name}<small>${esc(metrics.join(" · "))}</small></div>
      <a class="btn btn-secondary" href="${esc(demoEntryUrl(d))}" target="_blank" rel="noopener"
        aria-label="Open ${esc(label(d))} in a new tab">Open ↗</a>
    </header>
    <div class="pair-viewport"><iframe title="${esc(d.title)} — ${esc(label(d))}"
      src="${esc(demoEntryUrl(d))}" allow="fullscreen"></iframe></div>
    ${d.comparison_note ? `<p>${esc(d.comparison_note)}</p>` : ""}
  </section>`;
}

export function syncComparison(hash) {
  if (hash === "#compare" && showFirstPage) {
    showFirstPage();
    showFirstPage = null;
  }
  const [left, right, extra] = hash.startsWith("#compare=") ? hash.slice(9).split(",") : [];
  const set = groups.get(left);
  if (promptDialog.open) promptDialog.close();
  if (!set || extra !== undefined || left === right || groups.get(right) !== set) {
    if (dialog.open) dialog.close();
    return;
  }
  pair = [left, right].map(slug => set.find(d => d.slug === slug));
  document.getElementById("pairTitle").textContent = set[0].title;
  sizes.disconnect();
  panes.innerHTML = pair.map((d, side) => paneHtml(d, side, set)).join("");
  if (!dialog.open) dialog.showModal();
  panes.querySelectorAll(".pair-viewport").forEach(el => sizes.observe(el));
}
