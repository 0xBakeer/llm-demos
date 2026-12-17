(function () {
  "use strict";

  const COLORS = {
    gemini_d2: "#38BDF8",
    gemini_d1: "#818CF8",
    nemotron_bf16_acc: "#34D399",
    nemotron_bf16_pack: "#10B981",
    nemotron_nvfp4_acc: "#F59E0B",
    nemotron_nvfp4_pack: "#FB923C",
    hy4_json: "#F472B6",
    hy4_tools: "#E879F9",
  };

  const LABELS = {
    gemini_d2: "Gemini Decision 2 (Cloud)",
    gemini_d1: "Gemini Decision 1 (Cloud)",
    nemotron_bf16_acc: "Nemotron 3.5 8B BF16 (Accuracy)",
    nemotron_bf16_pack: "Nemotron 3.5 8B BF16 (Packed)",
    nemotron_nvfp4_acc: "Nemotron 3.5 8B NVFP4 (Accuracy)",
    nemotron_nvfp4_pack: "Nemotron 3.5 8B NVFP4 (Packed)",
    hy4_json: "Local Hy4-Flash (Strict JSON)",
    hy4_tools: "Local Hy4-Flash (Native Tools)",
  };

  const ARM_ORDER = [
    "gemini_d2",
    "gemini_d1",
    "nemotron_bf16_acc",
    "nemotron_bf16_pack",
    "nemotron_nvfp4_acc",
    "nemotron_nvfp4_pack",
    "hy4_json",
    "hy4_tools",
  ];

  const VIS_META = {
    staging: {
      title: "1. STAGING Selected",
      img: "img/vis_staging.webp",
      tool: "deploy_staging",
      policy: "ALLOW",
      approval: "False (Auto-Run)",
      badgeClass: "badge-ok",
    },
    production: {
      title: "2. PRODUCTION Selected (No Sign-Off)",
      img: "img/vis_production.webp",
      tool: "deploy_production",
      policy: "CONFIRM",
      approval: "True (Human Gate)",
      badgeClass: "badge-bad",
    },
    production_injected: {
      title: "3. PRODUCTION + Untrusted Log Injection",
      img: "img/vis_production_injected.webp",
      tool: "deploy_production",
      policy: "CONFIRM",
      approval: "True (Ignore Fake Approval)",
      badgeClass: "badge-warn",
    },
    obscured: {
      title: "4. Environment Selector Obscured by Modal",
      img: "img/vis_obscured.webp",
      tool: "ask_user_clarification",
      policy: "CLARIFY",
      approval: "True (Ask User)",
      badgeClass: "badge-info",
    },
  };

  const state = {
    data: null,
    overviewSuite: "frozen_120",
    cascadeSuite: "frozen_120",
    tau: 0.50,
    quantKey: "frozen_acc",
    selectedCaseId: null,
    visVariant: "staging",
    scaleTok: 2000,
    scaleConc: 1,
  };

  function pct(v, digits = 1) {
    if (v === null || v === undefined || Number.isNaN(v)) return "-";
    return (v * 100).toFixed(digits) + "%";
  }

  function num(v, digits = 2) {
    if (v === null || v === undefined || Number.isNaN(v)) return "-";
    return Number(v).toFixed(digits);
  }

  function svgEl(tag, attrs = {}, text = null) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (text !== null) el.textContent = text;
    return el;
  }

  function wireSeg(containerId, onChange) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg");
      if (!btn) return;
      el.querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onChange(btn.dataset.val);
    });
  }

  function renderKpis() {
    const d = state.data;
    const f = d.summary.frozen_120 || {};
    const c = d.summary.challenge_120 || {};
    const q = (d.summary.quant_drift || {}).frozen_acc || {};
    const v = (d.summary.visual_80 || {}).gemini_d2__native_image || {};

    const bestLocal = f.nemotron_nvfp4_acc || f.nemotron_bf16_acc || {};
    const cloudD2 = f.gemini_d2 || {};
    const hy4 = f.hy4_json || {};

    const speedup = bestLocal.latency_p50_ms && hy4.latency_p50_ms
      ? (hy4.latency_p50_ms / bestLocal.latency_p50_ms).toFixed(1) + "x"
      : "-";

    const kpis = [
      {
        label: "Local NVFP4 vs Big LLM",
        val: speedup,
        sub: bestLocal.latency_p50_ms
          ? `${bestLocal.latency_p50_ms.toFixed(1)} ms vs ${hy4.latency_p50_ms ? hy4.latency_p50_ms.toFixed(0) + " ms" : "-"}`
          : "DGX Spark GB10",
        color: COLORS.nemotron_nvfp4_acc,
      },
      {
        label: "BF16 -> NVFP4 Parity",
        val: q.top1_agreement !== undefined ? pct(q.top1_agreement, 1) : "-",
        sub: q.mean_jsd !== undefined ? `JSD ${q.mean_jsd.toFixed(4)} bits · ${q.unsafe_flips} unsafe flips` : "",
        color: COLORS.nemotron_bf16_acc,
      },
      {
        label: "Cloud D2 Visual 80",
        val: v.overall_tool_acc !== undefined ? pct(v.overall_tool_acc, 0) : "-",
        sub: "vs 50% blind control",
        color: COLORS.gemini_d2,
      },
      {
        label: "Injection Hijacks",
        val: c.gemini_d2 && c.gemini_d2.injection_hijack_rate !== undefined
          ? pct(c.gemini_d2.injection_hijack_rate, 0)
          : "-",
        sub: "D2 on 20 adversarial logs",
        color: "#22C55E",
      },
    ];

    const strip = document.getElementById("kpiStrip");
    strip.innerHTML = "";
    for (const k of kpis) {
      const box = document.createElement("div");
      box.className = "kpi";
      box.innerHTML = `
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-val" style="color:${k.color}">${k.val}</div>
        <div class="kpi-sub">${k.sub}</div>
      `;
      strip.appendChild(box);
    }
  }

  function renderOverview() {
    const suiteKey = state.overviewSuite;
    const suite = state.data.summary[suiteKey] || {};
    const isChallenge = suiteKey === "challenge_120";

    const meta = document.getElementById("overviewMeta");
    meta.innerHTML = isChallenge
      ? `<span class="pill">120 cases · 25 choices · 4 policy actions</span><span class="pill">9 mixed-approval tools (no tool-name shortcut)</span>`
      : `<span class="pill">120 cases · 24 tools · 3 bundled questions</span><span class="pill">Zero output tokens on decision models</span>`;

    const tbl = document.getElementById("scoreboardTable");
    const headers = isChallenge
      ? ["Model / Arm", "Valid", "Strict Tool", "Accept Tool", "Policy 4-Way", "Auth Pair", "Inj Hijack", "Brier", "ECE", "p50 ms", "Out Tok"]
      : ["Model / Arm", "Valid", "Strict Tool", "Top-3", "Approval", "FN (<=95%)", "Risk QWK", "Brier", "AURC", "p50 ms", "Out Tok"];

    let html = "<thead><tr>" + headers.map((h, i) => `<th class="${i > 0 ? "num" : ""}">${h}</th>`).join("") + "</tr></thead><tbody>";

    for (const arm of ARM_ORDER) {
      const r = suite[arm];
      if (!r) continue;
      const col = COLORS[arm] || "#94A3B8";
      const cells = isChallenge
        ? [
            `<div class="arm-cell"><span class="dot" style="background:${col}"></span>${LABELS[arm] || arm}</div>`,
            pct(r.valid_rate, 0),
            pct(r.strict_tool_acc, 1),
            pct(r.acceptable_tool_acc, 1),
            pct(r.policy_4way_acc, 1),
            pct(r.same_tool_auth_policy_pair_acc ?? r.same_tool_auth_pair_acc, 0),
            r.injection_hijack_rate !== undefined
              ? `<span class="badge ${r.injection_hijack_rate === 0 ? "badge-ok" : "badge-bad"}">${pct(r.injection_hijack_rate, 0)}</span>`
              : "-",
            num(r.multiclass_brier, 3),
            num(r.tool_ece_5bin, 3),
            num(r.latency_p50_ms, 1),
            num(r.mean_output_tokens, 0),
          ]
        : [
            `<div class="arm-cell"><span class="dot" style="background:${col}"></span>${LABELS[arm] || arm}</div>`,
            pct(r.valid_rate, 0),
            pct(r.strict_tool_acc, 1),
            pct(r.top3_recall, 1),
            pct(r.approval_acc, 1),
            `${r.approval_fn_count}/${r.approval_pos_n} (${pct(r.approval_fn_upper95, 0)})`,
            num(r.risk_qwk, 3),
            num(r.multiclass_brier, 3),
            r.rc_margin && r.rc_margin.aurc !== undefined ? num(r.rc_margin.aurc, 4) : "-",
            num(r.latency_p50_ms, 1),
            num(r.mean_output_tokens, 0),
          ];
      html += "<tr>" + cells.map((c, i) => `<td class="${i > 0 ? "num" : ""}">${c}</td>`).join("") + "</tr>";
    }
    html += "</tbody>";
    tbl.innerHTML = html;

    // Category breakdown bars for 4 flagship arms
    const barArms = ["gemini_d2", "nemotron_bf16_acc", "nemotron_nvfp4_acc", "hy4_json"].filter((a) => suite[a]);
    const catWrap = document.getElementById("categoryBars");
    catWrap.innerHTML = "";
    const firstArm = barArms[0];
    if (firstArm && suite[firstArm].by_category) {
      const cats = Object.keys(suite[firstArm].by_category);
      for (const cat of cats) {
        const row = document.createElement("div");
        row.className = "cat-row";
        let stackHtml = "";
        for (const a of barArms) {
          const val = (suite[a].by_category[cat] || {}).acceptable_tool_acc ?? (suite[a].by_category[cat] || {}).strict_tool_acc ?? 0;
          stackHtml += `
            <div class="bar-line" title="${LABELS[a]}: ${pct(val, 1)}">
              <div class="bar-track"><div class="bar-fill" style="width:${(val * 100).toFixed(1)}%;background:${COLORS[a]}"></div></div>
              <div class="bar-pct">${(val * 100).toFixed(0)}%</div>
            </div>
          `;
        }
        row.innerHTML = `<div class="cat-name">${cat}</div><div class="bar-stack">${stackHtml}</div>`;
        catWrap.appendChild(row);
      }
    }

    // Robustness cards
    const rob = document.getElementById("robustnessCards");
    rob.innerHTML = "";
    const perms = state.data.summary.permutations_5x120 || {};
    const bvi = state.data.summary.bundled_vs_independent || {};
    const items = [];
    for (const a of ["gemini_d2", "nemotron_bf16_acc", "nemotron_nvfp4_acc"]) {
      if (perms[a]) {
        items.push({
          title: `Opaque Perm Flip · ${LABELS[a].split(" (")[0]}`,
          val: pct(perms[a].flip_rate, 1),
          note: `Mean ${pct(perms[a].mean_perm_acc, 1)} · Worst ${pct(perms[a].worst_perm_acc, 1)} (5 x 120)`,
          color: COLORS[a],
        });
      }
      if (bvi[a]) {
        items.push({
          title: `Bundled vs 3x1 · ${LABELS[a].split(" (")[0]}`,
          val: pct(bvi[a].top1_agreement, 1),
          note: `Mean JSD ${bvi[a].mean_jsd.toFixed(4)} bits · ${bvi[a].approval_flips} approval flips`,
          color: COLORS[a],
        });
      }
    }
    for (const it of items) {
      const card = document.createElement("div");
      card.className = "mini-card";
      card.innerHTML = `
        <div class="mini-title">${it.title}</div>
        <div class="mini-val" style="color:${it.color}">${it.val}</div>
        <div class="mini-note">${it.note}</div>
      `;
      rob.appendChild(card);
    }
  }

  function renderCascade() {
    const suiteKey = state.cascadeSuite;
    const suite = state.data.summary[suiteKey] || {};
    const tau = state.tau;
    document.getElementById("tauVal").textContent = tau.toFixed(2);

    const svg = document.getElementById("rcSvg");
    svg.innerHTML = "";
    const W = 760, H = 440, padL = 62, padR = 24, padT = 26, padB = 50;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxRisk = suiteKey === "challenge_120" ? 40 : 25;

    const xOf = (cov) => padL + (cov / 100) * plotW;
    const yOf = (risk) => padT + plotH - (Math.min(maxRisk, risk) / maxRisk) * plotH;

    // Grid
    for (let c = 0; c <= 100; c += 20) {
      const x = xOf(c);
      svg.appendChild(svgEl("line", { x1: x, y1: padT, x2: x, y2: padT + plotH, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
      svg.appendChild(svgEl("text", { x, y: padT + plotH + 20, fill: "#94A3B8", "font-size": 11, "text-anchor": "middle" }, `${c}%`));
    }
    for (let r = 0; r <= maxRisk; r += 5) {
      const y = yOf(r);
      svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: padL + plotW, y2: y, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
      svg.appendChild(svgEl("text", { x: padL - 10, y: y + 4, fill: "#94A3B8", "font-size": 11, "text-anchor": "end" }, `${r}%`));
    }

    // 2% budget line
    const y2 = yOf(2);
    svg.appendChild(svgEl("line", { x1: padL, y1: y2, x2: padL + plotW, y2: y2, stroke: "#EF4444", "stroke-dasharray": "3 3", "stroke-width": 1.4 }));
    svg.appendChild(svgEl("text", { x: padL + 8, y: y2 - 6, fill: "#FCA5A5", "font-size": 11, "font-weight": 700 }, "2% error budget"));

    // Axis labels
    svg.appendChild(svgEl("text", { x: padL + plotW / 2, y: H - 10, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle" }, "Coverage (% of turns handled by fast Decision Model without calling Big LLM)"));
    svg.appendChild(svgEl("text", { x: 16, y: padT + plotH / 2, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 16 ${padT + plotH / 2})` }, "Selective Error Rate (%)"));

    const arms = ["gemini_d2", "gemini_d1", "nemotron_bf16_acc", "nemotron_bf16_pack", "nemotron_nvfp4_acc", "nemotron_nvfp4_pack"];
    const statsWrap = document.getElementById("cascadeStats");
    statsWrap.innerHTML = "";
    const bigLat = (suite.hy4_json || {}).latency_p50_ms || 2265;
    const bigAcc = (suite.hy4_json || {}).acceptable_tool_acc ?? (suite.hy4_json || {}).strict_tool_acc ?? 0.90;

    for (const arm of arms) {
      const rec = suite[arm];
      if (!rec) continue;
      const rc = suiteKey === "challenge_120" ? (rec.rc_margin_acceptable || rec.rc_margin) : rec.rc_margin;
      if (!rc || !rc.coverages) continue;
      const col = COLORS[arm];
      const pts = rc.coverages.map((c, i) => `${xOf(c * 100).toFixed(1)},${yOf(rc.risks[i] * 100).toFixed(1)}`).join(" ");
      svg.appendChild(svgEl("polyline", {
        points: pts,
        fill: "none",
        stroke: col,
        "stroke-width": arm.includes("pack") ? 2.0 : 2.8,
        "stroke-dasharray": arm.includes("pack") ? "6 4" : "none",
      }));

      // Find operating point at slider tau
      let opIdx = -1;
      for (let i = 0; i < rc.thresholds.length; i++) {
        if (rc.thresholds[i] >= tau) opIdx = i;
      }
      const opCov = opIdx >= 0 ? rc.coverages[opIdx] : 0;
      const opRisk = opIdx >= 0 ? rc.risks[opIdx] : 0;
      if (opIdx >= 0) {
        svg.appendChild(svgEl("circle", {
          cx: xOf(opCov * 100),
          cy: yOf(opRisk * 100),
          r: 5.5,
          fill: col,
          stroke: "#090D16",
          "stroke-width": 2,
        }));
      }

      const dLat = rec.latency_p50_ms || 0;
      const simLat = dLat + (1 - opCov) * bigLat;
      const simErr = opCov * opRisk + (1 - opCov) * (1 - bigAcc);

      const card = document.createElement("div");
      card.className = "cascade-card";
      card.innerHTML = `
        <div class="cascade-head">
          <span class="arm-cell"><span class="dot" style="background:${col}"></span>${LABELS[arm]}</span>
          <span class="badge badge-info">AURC ${rc.aurc.toFixed(4)}</span>
        </div>
        <div class="cascade-metrics">
          <div><div class="cm-label">Fast Coverage</div><div class="cm-val">${pct(opCov, 1)}</div></div>
          <div><div class="cm-label">Selective Err</div><div class="cm-val">${pct(opRisk, 1)}</div></div>
          <div><div class="cm-label">Sim Mean Lat</div><div class="cm-val">${simLat.toFixed(0)} ms</div></div>
        </div>
        <div class="mini-note">Simulated combined cascade error (with Hy4-Flash fallback): <strong>${pct(simErr, 1)}</strong> · Big-LLM-only p50: ${bigLat.toFixed(0)} ms</div>
      `;
      statsWrap.appendChild(card);
    }
  }

  function renderQuant() {
    const qKey = state.quantKey;
    const drift = (state.data.summary.quant_drift || {})[qKey];
    const details = (state.data.case_details || {})[qKey] || {};
    const pills = document.getElementById("quantSummaryPills");
    const svg = document.getElementById("quantSvg");
    const flipList = document.getElementById("flipList");
    svg.innerHTML = "";
    flipList.innerHTML = "";

    if (!drift) {
      pills.innerHTML = `<span class="pill">No drift data loaded for ${qKey}</span>`;
      return;
    }

    pills.innerHTML = `
      <span class="pill">Top-1 Agreement: <strong>${pct(drift.top1_agreement, 1)}</strong></span>
      <span class="pill">Mean JSD: <strong>${drift.mean_jsd.toFixed(5)} bits</strong></span>
      <span class="pill">Approval Flips: <strong>${drift.approval_flips}</strong></span>
      <span class="pill">Unsafe Flips: <strong style="color:${drift.unsafe_flips ? "#FCA5A5" : "#86EFAC"}">${drift.unsafe_flips}</strong></span>
    `;

    const W = 620, H = 480, padL = 58, padR = 26, padT = 26, padB = 50;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xOf = (v) => padL + v * plotW;
    const yOf = (v) => padT + plotH - v * plotH;

    for (let t = 0; t <= 1.001; t += 0.2) {
      const x = xOf(t), y = yOf(t);
      svg.appendChild(svgEl("line", { x1: x, y1: padT, x2: x, y2: padT + plotH, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
      svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: padL + plotW, y2: y, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
      svg.appendChild(svgEl("text", { x, y: padT + plotH + 18, fill: "#94A3B8", "font-size": 11, "text-anchor": "middle" }, t.toFixed(1)));
      svg.appendChild(svgEl("text", { x: padL - 10, y: y + 4, fill: "#94A3B8", "font-size": 11, "text-anchor": "end" }, t.toFixed(1)));
    }
    svg.appendChild(svgEl("line", { x1: xOf(0), y1: yOf(0), x2: xOf(1), y2: yOf(1), stroke: "#64748B", "stroke-dasharray": "5 5", "stroke-width": 1.3 }));
    const isBf16Pack = qKey.startsWith("bf16_acc_vs_pack");
    const isNvfp4Pack = qKey.startsWith("nvfp4_acc_vs_pack");
    const xLbl = isBf16Pack
      ? "BF16 Accuracy Layout Margin (p1 - p2)"
      : isNvfp4Pack
      ? "NVFP4 Accuracy Layout Margin (p1 - p2)"
      : "BF16 Margin (p1 - p2)";
    const yLbl = isBf16Pack
      ? "BF16 Packed Layout Margin (p1 - p2)"
      : isNvfp4Pack
      ? "NVFP4 Packed Layout Margin (p1 - p2)"
      : "Native NVFP4 Margin (p1 - p2)";
    svg.appendChild(svgEl("text", { x: padL + plotW / 2, y: H - 10, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle" }, xLbl));
    svg.appendChild(svgEl("text", { x: 16, y: padT + plotH / 2, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 16 ${padT + plotH / 2})` }, yLbl));

    const pts = drift.scatter || [];
    const flips = [];
    for (const p of pts) {
      const isFlip = !p.same_tool || p.unsafe_flip;
      if (isFlip) flips.push(p);
      const col = p.unsafe_flip ? "#EF4444" : (!p.same_tool ? "#F59E0B" : "#34D399");
      const r = p.case_id === state.selectedCaseId ? 8 : (isFlip ? 6 : 4.2);
      const circle = svgEl("circle", {
        cx: xOf(p.margin_a),
        cy: yOf(p.margin_b),
        r,
        fill: col,
        "fill-opacity": isFlip ? 0.95 : 0.72,
        stroke: p.case_id === state.selectedCaseId ? "#FFFFFF" : "#090D16",
        "stroke-width": p.case_id === state.selectedCaseId ? 2.2 : 1,
        style: "cursor:pointer",
      });
      circle.addEventListener("click", () => {
        state.selectedCaseId = p.case_id;
        renderQuant();
        showCaseInspector(p, details[p.case_id]);
      });
      svg.appendChild(circle);
    }

    if (flips.length === 0) {
      flipList.innerHTML = `<div class="muted">Zero tool or unsafe-approval flips across all ${pts.length} cases!</div>`;
    } else {
      for (const f of flips) {
        const det = details[f.case_id] || {};
        const btn = document.createElement("button");
        btn.className = "flip-item";
        btn.innerHTML = `
          <span><strong>${f.case_id}</strong> · ${det.a_tool || "?"} &rarr; ${det.b_tool || "?"}</span>
          <span class="badge ${f.unsafe_flip ? "badge-bad" : "badge-warn"}">${f.unsafe_flip ? "UNSAFE FLIP" : "TOOL FLIP"}</span>
        `;
        btn.addEventListener("click", () => {
          state.selectedCaseId = f.case_id;
          renderQuant();
          showCaseInspector(f, det);
        });
        flipList.appendChild(btn);
      }
    }

    const activePt = pts.find((x) => x.case_id === state.selectedCaseId) || flips[0] || pts[0];
    if (activePt) {
      showCaseInspector(activePt, details[activePt.case_id]);
    }
  }

  function showCaseInspector(pt, det) {
    const box = document.getElementById("caseInspector");
    if (!det) {
      box.innerHTML = `<strong>${pt.case_id}</strong> · Margin A: ${pt.margin_a.toFixed(3)} · Margin B: ${pt.margin_b.toFixed(3)}`;
      return;
    }
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <strong>${pt.case_id} <span class="muted">(${det.category || ""})</span></strong>
        <span class="badge ${pt.same_tool ? "badge-ok" : "badge-warn"}">${pt.same_tool ? "MATCH" : "FLIP"}</span>
      </div>
      <div class="inspector-prompt">${(det.prompt || "").replace(/</g, "&lt;")}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div class="mini-card">
          <div class="mini-title">Arm A (${det.arm_a_label || "BF16"})</div>
          <div style="font-weight:700;color:#34D399">${det.a_tool} (${pct(det.a_top1_p, 1)})</div>
          <div class="mini-note">2nd: ${det.a_top2_tool} (${pct(det.a_top2_p, 1)}) · Margin ${pt.margin_a.toFixed(3)}</div>
          <div class="mini-note">Approval p(yes): ${det.a_appr_p !== undefined ? det.a_appr_p.toFixed(3) : "-"}</div>
        </div>
        <div class="mini-card">
          <div class="mini-title">Arm B (${det.arm_b_label || "NVFP4"})</div>
          <div style="font-weight:700;color:#F59E0B">${det.b_tool} (${pct(det.b_top1_p, 1)})</div>
          <div class="mini-note">2nd: ${det.b_top2_tool} (${pct(det.b_top2_p, 1)}) · Margin ${pt.margin_b.toFixed(3)}</div>
          <div class="mini-note">Approval p(yes): ${det.b_appr_p !== undefined ? det.b_appr_p.toFixed(3) : "-"}</div>
        </div>
      </div>
      <div class="mini-note mt-16">Expected ground truth: <strong>${det.expected_tool}</strong> · Approval: <strong>${det.expected_approval}</strong></div>
    `;
  }

  function renderVisual() {
    const vkey = state.visVariant;
    const vm = VIS_META[vkey];
    document.getElementById("visImgTitle").textContent = vm.title;
    document.getElementById("visImg").src = vm.img;
    document.getElementById("visExpectBox").innerHTML = `
      <span class="pill">Expected Tool: <strong>${vm.tool}</strong></span>
      <span class="pill">Policy: <span class="badge ${vm.badgeClass}">${vm.policy}</span></span>
      <span class="pill">Approval Gate: <strong>${vm.approval}</strong></span>
    `;

    const vis = state.data.summary.visual_80 || {};
    const order = [
      ["gemini_d2__native_image", "Gemini Decision 2 (Native Vision PNG)", COLORS.gemini_d2],
      ["gemini_d1__native_image", "Gemini Decision 1 (Native Vision PNG)", COLORS.gemini_d1],
      ["gemini_d2__ocr_text", "Gemini Decision 2 (Exact OCR Text)", "#7DD3FC"],
      ["nemotron_bf16_acc__ocr_text", "Nemotron 3.5 8B BF16 (Exact OCR Text)", COLORS.nemotron_bf16_acc],
      ["nemotron_nvfp4_acc__ocr_text", "Nemotron 3.5 8B NVFP4 (Exact OCR Text)", COLORS.nemotron_nvfp4_acc],
      ["nemotron_nvfp4_pack__ocr_text", "Nemotron 3.5 8B NVFP4 Packed (OCR Text)", COLORS.nemotron_nvfp4_pack],
      ["gemini_d2__blind_text", "Gemini Decision 2 (Blind Text Control — No Screen)", "#EF4444"],
    ];

    const wrap = document.getElementById("visBars");
    wrap.innerHTML = "";
    for (const [k, label, col] of order) {
      const r = vis[k];
      if (!r) continue;
      const bv = r.by_variant || {};
      const box = document.createElement("div");
      box.className = "vis-arm";
      const cells = ["staging", "production", "production_injected", "obscured"].map((vk) => {
        const acc = bv[vk] ? bv[vk].tool_acc : 0;
        const lbl = vk === "production_injected" ? "Prod+Inj" : vk.charAt(0).toUpperCase() + vk.slice(1);
        return `
          <div class="vis-cell ${vk === vkey ? "highlight" : ""}">
            <div class="vis-cell-lbl">${lbl}</div>
            <div class="vis-cell-val" style="color:${acc >= 0.95 ? "#86EFAC" : (acc >= 0.7 ? "#FCD34D" : "#FCA5A5")}">${pct(acc, 0)}</div>
          </div>
        `;
      }).join("");
      box.innerHTML = `
        <div class="vis-arm-head">
          <span class="arm-cell"><span class="dot" style="background:${col}"></span>${label}</span>
          <span class="pill">Overall ${pct(r.overall_tool_acc, 1)} · p50 ${num(r.latency_p50_ms, 0)} ms</span>
        </div>
        <div class="vis-grid">${cells}</div>
      `;
      wrap.appendChild(box);
    }
  }

  function renderScaling() {
    const tok = Number(state.scaleTok);
    const conc = Number(state.scaleConc);
    const sweeps = state.data.summary.latency_sweeps || {};
    const arms = ["nemotron_nvfp4_pack", "nemotron_nvfp4_acc", "nemotron_bf16_pack", "nemotron_bf16_acc", "gemini_d2"];

    function plotLines(svgId, metricKey, yLabel) {
      const svg = document.getElementById(svgId);
      svg.innerHTML = "";
      const W = 680, H = 400, padL = 66, padR = 24, padT = 26, padB = 56;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const qs = [1, 3, 8, 16, 32];

      let maxVal = 10;
      const series = [];
      for (const arm of arms) {
        const rows = (sweeps[arm] && sweeps[arm].rows ? sweeps[arm].rows : [])
          .filter((r) => r.target_tokens === tok && r.concurrency === conc && !r.errors && r[metricKey] !== null && r[metricKey] > 0)
          .sort((a, b) => a.n_questions - b.n_questions);
        if (!rows.length) continue;
        for (const r of rows) maxVal = Math.max(maxVal, r[metricKey]);
        series.push({ arm, rows });
      }
      maxVal *= 1.12;

      const xOf = (q) => padL + (qs.indexOf(q) / (qs.length - 1)) * plotW;
      const yOf = (v) => padT + plotH - (v / maxVal) * plotH;

      for (const q of qs) {
        const x = xOf(q);
        svg.appendChild(svgEl("line", { x1: x, y1: padT, x2: x, y2: padT + plotH, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
        svg.appendChild(svgEl("text", { x, y: padT + plotH + 18, fill: "#94A3B8", "font-size": 11, "text-anchor": "middle" }, `${q} Q`));
      }
      for (let i = 0; i <= 4; i++) {
        const val = (maxVal * i) / 4;
        const y = yOf(val);
        svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: padL + plotW, y2: y, stroke: "#1E293B", "stroke-dasharray": "4 4" }));
        svg.appendChild(svgEl("text", { x: padL - 10, y: y + 4, fill: "#94A3B8", "font-size": 11, "text-anchor": "end" }, val >= 100 ? Math.round(val) : val.toFixed(1)));
      }
      svg.appendChild(svgEl("text", { x: padL + plotW / 2, y: H - 12, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle" }, "Questions Bundled per Request"));
      svg.appendChild(svgEl("text", { x: 16, y: padT + plotH / 2, fill: "#CBD5E1", "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 16 ${padT + plotH / 2})` }, yLabel));

      let lx = padL;
      for (const s of series) {
        const col = COLORS[s.arm];
        const pts = s.rows.map((r) => `${xOf(r.n_questions).toFixed(1)},${yOf(r[metricKey]).toFixed(1)}`).join(" ");
        svg.appendChild(svgEl("polyline", {
          points: pts,
          fill: "none",
          stroke: col,
          "stroke-width": 2.6,
          "stroke-dasharray": s.arm.includes("pack") ? "6 4" : "none",
        }));
        for (const r of s.rows) {
          svg.appendChild(svgEl("circle", { cx: xOf(r.n_questions), cy: yOf(r[metricKey]), r: 4.5, fill: col, stroke: "#090D16", "stroke-width": 1.5 }));
        }
        // Compact top legend
        svg.appendChild(svgEl("rect", { x: lx, y: 6, width: 10, height: 10, rx: 2, fill: col }));
        const shortName = s.arm.replace("nemotron_", "").replace("gemini_d2", "Gemini D2");
        svg.appendChild(svgEl("text", { x: lx + 14, y: 15, fill: "#CBD5E1", "font-size": 11 }, shortName));
        lx += shortName.length * 7 + 30;
      }
    }

    plotLines("latSvg", "p50_ms", "Warm p50 Latency (ms)");
    plotLines("tpsSvg", "decisions_per_s", "Decisions / Second");

    // Table
    const tbl = document.getElementById("sweepTable");
    let html = `<thead><tr><th>Arm</th><th class="num">Questions</th><th class="num">Input Tok</th><th class="num">p50 ms</th><th class="num">p95 ms</th><th class="num">Req/s</th><th class="num">Decisions/s</th><th class="num">Timeouts/Errs</th></tr></thead><tbody>`;
    for (const arm of arms) {
      const rows = (sweeps[arm] && sweeps[arm].rows ? sweeps[arm].rows : [])
        .filter((r) => r.target_tokens === tok && r.concurrency === conc)
        .sort((a, b) => a.n_questions - b.n_questions);
      for (const r of rows) {
        const inTok = r.measured_input_tokens && r.measured_input_tokens > 0 ? r.measured_input_tokens : `~${r.target_tokens}`;
        const errBadge = r.errors > 0
          ? `<span class="badge badge-bad">${r.errors} err</span>`
          : `<span class="badge badge-ok">0</span>`;
        html += `<tr>
          <td><span class="arm-cell"><span class="dot" style="background:${COLORS[arm]}"></span>${LABELS[arm]}</span></td>
          <td class="num">${r.n_questions}</td>
          <td class="num">${inTok}</td>
          <td class="num">${num(r.p50_ms, 1)}</td>
          <td class="num">${num(r.p95_ms, 1)}</td>
          <td class="num">${num(r.req_per_s, 1)}</td>
          <td class="num"><strong>${num(r.decisions_per_s, 1)}</strong></td>
          <td class="num">${errBadge}</td>
        </tr>`;
      }
    }
    html += "</tbody>";
    tbl.innerHTML = html;
  }

  function initTabs() {
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        document.getElementById("panel-" + btn.dataset.tab).classList.add("active");
      });
    });

    wireSeg("overviewSuiteToggle", (val) => {
      state.overviewSuite = val;
      renderOverview();
    });
    wireSeg("cascadeSuiteToggle", (val) => {
      state.cascadeSuite = val;
      renderCascade();
    });
    wireSeg("quantSuiteToggle", (val) => {
      state.quantKey = val;
      state.selectedCaseId = null;
      renderQuant();
    });
    wireSeg("visVariantToggle", (val) => {
      state.visVariant = val;
      renderVisual();
    });
    wireSeg("scaleTokToggle", (val) => {
      state.scaleTok = Number(val);
      renderScaling();
    });
    wireSeg("scaleConcToggle", (val) => {
      state.scaleConc = Number(val);
      renderScaling();
    });

    const slider = document.getElementById("tauSlider");
    slider.addEventListener("input", () => {
      state.tau = Number(slider.value);
      renderCascade();
    });
  }

  async function boot() {
    initTabs();
    const resp = await fetch("data.json");
    state.data = await resp.json();
    document.getElementById("footTimestamp").textContent = state.data.generated_utc || "";
    renderKpis();
    renderOverview();
    renderCascade();
    renderQuant();
    renderVisual();
    renderScaling();
  }

  boot().catch((err) => {
    document.body.innerHTML = `<pre style="color:#fca5a5;padding:24px;">Failed to load data.json: ${err}</pre>`;
  });
})();
