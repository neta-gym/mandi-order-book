/* Mandi Order Book — Azadpur terminal (Greenbar design language). Data: ./data/book/*.json */
(function () {
  "use strict";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NOW_M = new Date().getMonth();
  const S = { board: null, books: {}, sel: null };
  const app = document.getElementById("app");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inr = (x, d = 0) => (x == null || isNaN(x) ? "–" : Number(x).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const kg = (q) => (q == null ? null : q / 100);
  const sgn = (x, d = 0) => (x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d) + "%");
  const fmtDate = (iso) => { if (!iso) return "–"; const d = new Date(iso.slice(0, 10) + "T00:00:00"); return String(d.getDate()).padStart(2, "0") + " " + MON[d.getMonth()].toUpperCase() + " " + d.getFullYear(); };
  const mName = (t) => MON[+t.slice(5, 7) - 1] + " " + t.slice(0, 4);
  const SYM = (n) => n.replace(/\s*\(.*\)/, "").toUpperCase();
  async function j(p) { const r = await fetch(p, { cache: "no-cache" }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); }
  async function book(slug) { return S.books[slug] || (S.books[slug] = await j(`data/book/${slug}.json`)); }

  const nextChg = (r) => (r.now.arr_med && r.next.arr_med ? Math.round((r.next.arr_med / r.now.arr_med - 1) * 100) : null);
  const stClass = (label) => (/thinning|Lean/.test(label) ? "st-warn" : /Off season|No Azadpur/.test(label) ? "st-mute" : "");
  const band = (n) => (n && n.price_p25 ? `${inr(kg(n.price_p25))}–${inr(kg(n.price_p75))}` : "–");

  // ---------- ticker + clock ----------
  function chrome(r) {
    document.querySelectorAll(".nav a[data-r]").forEach((a) => a.toggleAttribute("aria-current", a.dataset.r === r || (r !== "flows" && r !== "method" && a.dataset.r === "board")));
    document.getElementById("tick").innerHTML = S.board.rows.map((x) => {
      const c = nextChg(x);
      return `<a href="#${x.slug}"><b>${esc(SYM(x.name))}</b><span class="num">${x.price_level && x.price_level.azadpur_now_rs_qtl ? (x.price_level.basis === "official" ? "₹" : "~₹") + inr(kg(x.price_level.azadpur_now_rs_qtl), 1) : "—"}</span><span class="num ${c != null && c < -10 ? "w" : "m"}">${c != null ? "inflow " + sgn(c) : "off season"}</span></a>`;
    }).join("");
    document.getElementById("clock").textContent = `${MON[NOW_M].toUpperCase()} SESSION · BUILT ${fmtDate(S.board.built)}`;
  }

  // ---------- order ladder ----------
  function ladder(b, withLock) {
    const z = b.supply_zones, lvl = b.price_level.azadpur_now_rs_qtl;
    if (!z) return `<p class="note">Not enough price and arrival history to build depth.</p>`;
    const bins = z.bins.slice();
    const mx = Math.max(...bins.map((x) => x.vol));
    const tot = bins.reduce((s, x) => s + x.vol, 0);
    const li = lvl ? bins.findIndex((x) => lvl >= x.lo && lvl < x.hi) : -1;
    const levelIdx = li >= 0 ? li : lvl > bins[bins.length - 1].hi ? bins.length - 1 : 0;
    // cumulative outward from the level row
    const cum = bins.map(() => 0);
    let acc = 0; for (let i = levelIdx; i < bins.length; i++) { acc += bins[i].vol; cum[i] = acc; }
    acc = 0; for (let i = levelIdx; i >= 0; i--) { acc += i === levelIdx ? 0 : bins[i].vol; cum[i] = i === levelIdx ? cum[i] : acc; }
    const rows = bins.map((x, i) => {
      const isL = i === levelIdx, side = i > levelIdx ? "ask" : i < levelIdx ? "bid" : "lvl";
      const tags = [z.poc >= x.lo && z.poc < x.hi ? "POC" : "", Math.abs(x.lo - z.val) < 1 ? "VAL" : "", Math.abs(x.hi - z.vah) < 1 ? "VAH" : ""].filter(Boolean).join(" ");
      return `<tr class="${side} ${isL && withLock ? "lockrow" : ""}" ${isL && !withLock ? 'style="background:var(--ink)"' : ""}>
        <td class="num" style="white-space:nowrap">${inr(kg(x.lo), kg(x.lo) < 20 ? 1 : 0)}–${inr(kg(x.hi), kg(x.hi) < 20 ? 1 : 0)}</td>
        <td class="depth"><div class="bx" style="width:${(x.vol / mx * 100).toFixed(1)}%"></div></td>
        <td class="r num">${inr(x.vol / 1000)}k</td>
        <td class="r num">${(cum[i] / tot * 100).toFixed(0)}%</td>
        <td class="tag">${isL ? "LEVEL " : ""}${tags}</td></tr>`;
    }).reverse().join("");
    return `<div class="tw"><table class="ladder"><thead><tr><th>₹/kg</th><th>Supply depth</th><th class="r">Vol t</th><th class="r">Cum</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="note" style="margin-top:6px">Depth = tonnes that historically cleared at each price level (restated to today). Above the level: supply that cleared only at higher prices; below: where most supply settles. POC = heaviest level, VAL–VAH = 70% of volume.</p>`;
  }

  function depthChart(b) {
    const z = b.supply_zones, lvl = b.price_level.azadpur_now_rs_qtl;
    if (!z || !lvl) return "";
    const W = 600, H = 200, P = 34;
    const xs = (p) => P + (p - z.bins[0].lo) / (z.bins[z.bins.length - 1].hi - z.bins[0].lo) * (W - 2 * P);
    let ask = [], bid = [], a = 0, c = 0;
    z.bins.forEach((x) => { if (x.lo >= lvl) { a += x.vol; ask.push([x.hi, a]); } });
    z.bins.slice().reverse().forEach((x) => { if (x.hi <= lvl) { c += x.vol; bid.push([x.lo, c]); } });
    const mx = Math.max(a, c, 1);
    const ys = (v) => H - 22 - v / mx * (H - 40);
    const path = (pts, start) => { let d = `M${xs(start)} ${ys(0)}`; let prev = 0; pts.forEach(([p, v]) => { d += ` L${xs(p)} ${ys(prev)} L${xs(p)} ${ys(v)}`; prev = v; }); return d; };
    const area = (pts, start) => path(pts, start) + ` L${xs(pts.length ? pts[pts.length - 1][0] : start)} ${ys(0)} Z`;
    const ticks = [z.bins[0].lo, z.val, z.poc, z.vah, z.bins[z.bins.length - 1].hi];
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Depth chart">
      ${bid.length ? `<path d="${area(bid, lvl)}" fill="#5d665a" fill-opacity=".55"/><path d="${path(bid, lvl)}" fill="none" stroke="#8f978b" stroke-width="1.5"/>` : ""}
      ${ask.length ? `<path d="${area(ask, lvl)}" fill="#d9d2c4" fill-opacity=".35"/><path d="${path(ask, lvl)}" fill="none" stroke="#d9d2c4" stroke-width="1.5"/>` : ""}
      <line x1="${xs(lvl)}" x2="${xs(lvl)}" y1="10" y2="${H - 22}" stroke="#f8f1e4" stroke-dasharray="3 3"/>
      <text x="${xs(lvl) + 4}" y="18" fill="#f8f1e4" font-size="11">level ₹${inr(kg(lvl), 1)}</text>
      ${ticks.map((t) => `<text x="${xs(t)}" y="${H - 6}" fill="#8f978b" font-size="10" text-anchor="middle">${inr(kg(t))}</text>`).join("")}
      <text x="${P}" y="${H - 28}" fill="#8f978b" font-size="10">bid depth</text><text x="${W - P}" y="${H - 28}" fill="#8f978b" font-size="10" text-anchor="end">ask depth</text>
    </svg>`;
  }

  function historyChart(b) {
    const s = b.series; if (!s.length) return "";
    const W = 1000, H = 260, L = 46, R = 56, T = 12, B = 26;
    const n = s.length, bw = (W - L - R) / n;
    const amax = Math.max(...s.map((r) => r.arr || 0), 1), pmax = Math.max(...s.map((r) => kg(r.wp) || 0), 1) * 1.1;
    const x = (i) => L + i * bw, ya = (v) => H - B - v / amax * (H - T - B), yp = (v) => H - B - v / pmax * (H - T - B);
    let d = "", pen = false;
    s.forEach((r, i) => { if (r.wp) { d += `${pen ? "L" : "M"}${(x(i) + bw / 2).toFixed(1)} ${yp(kg(r.wp)).toFixed(1)} `; pen = true; } else pen = false; });
    const yrs = s.map((r, i) => [r.t, i]).filter(([t]) => t.endsWith("-01") && +t.slice(0, 4) % 2 === 0);
    const pt = [0, .25, .5, .75, 1].map((f) => pmax * f);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Azadpur arrivals and wholesale price history">
      ${s.map((r, i) => r.arr ? `<rect x="${x(i).toFixed(1)}" y="${ya(r.arr).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${(H - B - ya(r.arr)).toFixed(1)}" fill="#5d665a"><title>${mName(r.t)}: ${inr(r.arr)} t, ₹${inr(kg(r.wp), 1)}/kg</title></rect>` : "").join("")}
      <path d="${d}" fill="none" stroke="#f8f1e4" stroke-width="1.6"/>
      ${pt.map((v) => `<text x="${L - 6}" y="${yp(v) + 4}" fill="#8f978b" font-size="11" text-anchor="end">₹${inr(v)}</text>`).join("")}
      ${[0, .5, 1].map((f) => `<text x="${W - R + 6}" y="${ya(amax * f) + 4}" fill="#8f978b" font-size="11">${inr(amax * f / 1000)}k t</text>`).join("")}
      ${yrs.map(([t, i]) => `<text x="${x(i)}" y="${H - 6}" fill="#8f978b" font-size="11">${t.slice(0, 4)}</text>`).join("")}
    </svg>`;
  }

  // where the produce is coming from: observed split if we have one, else the estimated calendar
  function originsBlock(b, compact) {
    const L = b.live;
    let rows, tag;
    if (L && L.in_by_origin && Object.keys(L.in_by_origin).length) {
      const tot = Object.values(L.in_by_origin).reduce((s, v) => s + v, 0) || 1;
      rows = Object.entries(L.in_by_origin).sort((a, b2) => b2[1] - a[1]).map(([s, q]) => ({ state: s, areas: "", share: Math.round(q / tot * 100), t: q / 10, km: null }));
      tag = `<span class="est" style="color:var(--text)">OBSERVED ${fmtDate(L.date)}</span>`;
    } else {
      rows = b.origins_now.map((o) => ({ state: o.state, areas: o.areas, share: o.share, t: o.est_tonnes_per_day, km: o.km }));
      tag = `<span class="est">EST · ${MON[NOW_M].toUpperCase()}</span>`;
    }
    if (!rows.length) return `<p class="note">No supply expected this month (off season).</p>`;
    return `<div class="from">${tag}${rows.map((r) => `<div class="flow">
        <span>${esc(r.state)}${r.km != null ? `<span class="loc">${inr(r.km)} km</span>` : r.state === "Imported" ? '<span class="loc">import</span>' : ""}</span>
        <div><div class="bx" style="width:${r.share}%"></div>${!compact && r.areas ? `<span class="loc">${esc(r.areas)}</span>` : ""}</div>
        <span class="r num">${r.share}%${r.t != null ? `<span class="loc">${inr(r.t)} t/d</span>` : ""}</span></div>`).join("")}</div>`;
  }

  function matrixCell(v, max) { const a = v ? Math.min(.85, .08 + v / max * .75) : 0; return `background:${v ? `rgba(248,241,228,${a.toFixed(2)})` : "transparent"};color:${a > .45 ? "#0a0b09" : "#f8f1e4"}`; }

  // ================= BOARD =================
  async function viewBoard() {
    const B = S.board;
    const cands = B.rows.filter((r) => nextChg(r) != null);
    const lockRow = cands.sort((a, b) => Math.abs(b.next.arr_per_day - b.now.arr_per_day) - Math.abs(a.next.arr_per_day - a.now.arr_per_day))[0];
    if (!S.sel) S.sel = lockRow ? lockRow.slug : B.rows[0].slug;
    await Promise.all(B.rows.map((r) => book(r.slug)));
    const watch = B.rows.map((r) => {
      const c = nextChg(r), isLock = lockRow && r.slug === lockRow.slug;
      return `<tr class="pick ${r.slug === S.sel ? "sel" : ""}" data-s="${r.slug}">
        <td><span class="sym">${esc(SYM(r.name))}</span><span class="loc">${esc(r.local)}</span></td>
        <td class="r num">${r.price_level && r.price_level.azadpur_now_rs_qtl ? (r.price_level.basis === "official" ? "" : "~") + inr(kg(r.price_level.azadpur_now_rs_qtl), 1) : "—"}</td>
        <td class="r num" style="white-space:nowrap">${band(r.now)}</td>
        <td class="r num">${r.now.arr_per_day != null ? inr(r.now.arr_per_day) : "—"}</td>
        <td class="r num ${isLock ? "st-lock" : c != null && c <= -10 ? "st-warn" : ""}">${c != null ? sgn(c) : "—"}</td>
        <td class="${stClass(r.seasonal.label)}" style="white-space:nowrap">${esc(r.seasonal.label.replace("Inflow ", "").replace("No Azadpur history yet", "no history").toLowerCase())}</td></tr>`;
    }).join("");
    const sel = S.books[S.sel];
    const tape = [];
    Object.values(S.books).forEach((b) => b.origins_now.forEach((o) => { if (o.est_tonnes_per_day) tape.push({ o, b }); }));
    tape.sort((a, b) => b.o.est_tonnes_per_day - a.o.est_tonnes_per_day);
    const mmax = Math.max(...B.rows.map((r) => Math.max(...S.books[r.slug].norms.map((n) => n.inflow_index || 0))), 1);
    const lc = lockRow ? nextChg(lockRow) : null;
    app.innerHTML = `
      <section>
        <p class="asof">AS OF · Azadpur arrivals and prices to ${fmtDate(B.azadpur_daily_to || B.history_to)} (Agmarknet) · official wholesale ${fmtDate(B.doca_date)} · origins estimated</p>
        <div class="lockline">${lockRow ? `<span class="cap">LOCK · ${esc(SYM(lockRow.name))} · INFLOW ${sgn(lc)} INTO ${MON[(NOW_M + 1) % 12].toUpperCase()} · ${inr(lockRow.now.arr_per_day)}→${inr(lockRow.next.arr_per_day)} T/D</span>` : ""}
          <span class="note">Largest expected change in Azadpur supply over the next month.</span></div>
        <div class="term">
          <div class="pane">
            <h3>Watchlist</h3><p class="sub">Select a row to see where it comes from and its order ladder. Level ₹/kg: official today for onion, tomato, potato; ~ = indicative. Band and inflow: ${MON[NOW_M]} norms.</p>
            <div class="tw ${lockRow ? "" : ""}"><table><thead><tr><th>Sym</th><th class="r">Level</th><th class="r">Band</th><th class="r">Inflow</th><th class="r">Next</th><th>State</th></tr></thead><tbody>${watch}</tbody></table></div>
          </div>
          <div class="pane" id="ladderpane">
            <div class="selhead"><h3>${esc(SYM(sel.name))}</h3><a class="go" href="#${sel.slug}">Open ${esc(SYM(sel.name))} book</a></div>
            <h4 class="mini">Coming from</h4>
            ${originsBlock(sel, true)}
            <h4 class="mini" style="margin-top:18px">Order ladder</h4><p class="sub">Supply depth at price · level ₹${inr(kg(sel.price_level.azadpur_now_rs_qtl), 1)} <span class="est">${sel.price_level.basis === "official" ? "OFFICIAL" : "INDICATIVE"}</span></p>
            ${ladder(sel, false)}
            ${depthChart(sel)}
          </div>
          <div class="pane tape">
            <h3>Inflow tape</h3><p class="sub">Corridors into Azadpur · ${MON[NOW_M]} · t/day <span class="est">EST</span></p>
            <div class="tw"><table><thead><tr><th>Origin</th><th>Item</th><th class="r">t/d</th><th class="r">km</th></tr></thead>
            <tbody>${tape.slice(0, 30).map(({ o, b }) => `<tr><td>${esc(o.state)}</td><td>${esc(SYM(b.name))}</td><td class="r num">${inr(o.est_tonnes_per_day)}</td><td class="r num">${o.km != null ? inr(o.km) : "imp"}</td></tr>`).join("")}</tbody></table></div>
          </div>
        </div>
      </section>
      <section class="sec">
        <div class="sec-h"><h2>Season matrix</h2><span class="note">Inflow index by month, 100 = the item's yearly average at Azadpur. Brighter = more supply.</span></div>
        <div class="tw"><table><thead><tr><th>Sym</th>${MON.map((m, i) => `<th class="r" style="${i === NOW_M ? "color:var(--text);text-decoration:underline" : ""}">${m}</th>`).join("")}</tr></thead>
        <tbody>${B.rows.map((r) => `<tr><td><a href="#${r.slug}" class="sym" style="text-decoration:none">${esc(SYM(r.name))}</a></td>${S.books[r.slug].norms.map((n) => `<td class="r num" style="${matrixCell(n.inflow_index, mmax)}">${n.inflow_index ?? ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      </section>
      <section class="plate">
        <p class="lbl">Reading the book</p><h2>Supply is the order flow of a mandi</h2>
        <p style="margin-top:10px">A mandi has no order book, but it has the next best thing: arrivals. Trucks arriving are supply hitting the market; the price at which past arrivals cleared marks where supply sits. Level is today's estimated wholesale price; band is the typical range for the month; depth shows where volume has cleared; the tape shows which corridors are feeding Azadpur now.</p>
      </section>`;
    app.querySelectorAll("tr.pick").forEach((tr) => {
      tr.tabIndex = 0;
      const pick = () => { S.sel = tr.dataset.s; viewBoard().then(() => { if (window.innerWidth < 1180) { const p = document.getElementById("ladderpane"); if (p) p.scrollIntoView({ behavior: "smooth", block: "start" }); } }); };
      tr.addEventListener("click", pick);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  // ================= DETAIL =================
  async function viewDetail(slug) {
    const b = await book(slug);
    const n = b.now, z = b.supply_zones, pl = b.price_level, L = b.live;
    const c = b.next.arr_med && n.arr_med ? Math.round((b.next.arr_med / n.arr_med - 1) * 100) : null;
    const states = [...new Set(Object.values(b.origin_matrix).flatMap((m) => Object.keys(m)))];
    const imp = b.price_impact && Math.abs(b.price_impact.corr) >= 0.15 ? sgn(b.price_impact.pct_price_per_10pct_more_arrivals, 1) : "no clear effect";
    app.innerHTML = `
      <section class="head"><h1>${esc(SYM(b.name))}</h1><span class="local">${esc(b.local)} · ${esc(b.group)}</span></section>
      <div class="figs">
        <div class="fig"><div class="lbl">Level · ${pl.basis === "official" ? "official " + fmtDate(pl.as_of) : "indicative"}</div><div class="v num">${pl.azadpur_now_rs_qtl ? (pl.basis === "official" ? "₹" : "~₹") + inr(kg(pl.azadpur_now_rs_qtl), 1) : "—"}</div><div class="d">${esc(pl.how || "")}</div></div>
        <div class="fig"><div class="lbl">Last Azadpur price</div><div class="v num">${pl.last_azadpur ? "₹" + inr(kg(pl.last_azadpur.rs_qtl), 1) : "—"}</div><div class="d">${pl.last_azadpur ? "modal, " + mName(pl.last_azadpur.t) + " (Agmarknet)" : ""}</div></div>
        <div class="fig"><div class="lbl">Band · ${n.month}</div><div class="v num">${band(n)}</div><div class="d">p25–p75, ₹/kg</div></div>
        <div class="fig"><div class="lbl">POC</div><div class="v num">${z ? "₹" + inr(kg(z.poc), 1) : "—"}</div><div class="d">${z ? `value ₹${inr(kg(z.val), 1)}–${inr(kg(z.vah), 1)}` : ""}</div></div>
        <div class="fig"><div class="lbl">Inflow · ${n.month}</div><div class="v num">${n.arr_per_day != null ? inr(n.arr_per_day) + " t/d" : "—"}</div><div class="d">index ${n.inflow_index ?? "—"}</div></div>
        <div class="fig"><div class="lbl">Next month</div><div class="v num ${c != null && c <= -10 ? "st-warn" : ""}">${c != null ? sgn(c) : "—"}</div><div class="d">inflow into ${b.next.month}</div></div>
        <div class="fig"><div class="lbl">State</div><div class="v ${stClass(b.seasonal.label)}" style="font-size:24px">${esc(b.seasonal.label.toUpperCase())}</div><div class="d">seasonal</div></div>
        <div class="fig"><div class="lbl">+10% arrivals</div><div class="v num" style="font-size:24px">${imp}</div><div class="d">price response (monthly)</div></div>
        <div class="fig"><div class="lbl">Retail markup</div><div class="v num">${b.retail_markup ? b.retail_markup + "×" : "—"}</div><div class="d">Delhi retail ÷ wholesale</div></div>
      </div>
      <section class="sec" id="from"><div class="sec-h"><h2>Coming from</h2><span class="note">Where ${esc(b.name.toLowerCase())} reaching Azadpur in ${MON[NOW_M]} originates, by state, with distance and tonnes per day.</span></div>
        <div style="max-width:900px">${originsBlock(b, false)}</div>
        <p class="note" style="margin-top:8px"><a href="#corridors" data-jump="corridors">See every month ↓</a></p></section>
      <section class="sec term" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
        <div class="pane"><h3>Order ladder</h3><div class="lockline"><span class="cap">LOCK · LEVEL ₹${inr(kg(pl.azadpur_now_rs_qtl), 1)}/KG · ${pl.basis === "official" ? "OFFICIAL " + fmtDate(pl.as_of) : "INDICATIVE"}</span></div>
          ${ladder(b, true)}</div>
        <div class="pane"><h3>Depth</h3><p class="sub">Cumulative volume outward from the level</p>${depthChart(b)}
          <h3 style="margin-top:22px">Month book</h3>
          <div class="tw"><table><thead><tr><th>Month</th><th class="r">Inflow t/d</th><th class="r">Index</th><th class="r">Band ₹/kg</th><th class="r">Median</th></tr></thead>
          <tbody>${b.norms.map((x, i) => `<tr style="${i === NOW_M ? "color:var(--bone);font-weight:600" : ""}"><td>${x.month}${i === NOW_M ? " ◂" : ""}</td><td class="r num">${x.arr_per_day != null ? inr(x.arr_per_day) : "—"}</td><td class="r num">${x.inflow_index ?? "—"}</td><td class="r num">${band(x)}</td><td class="r num">${x.price_med ? inr(kg(x.price_med), 1) : "—"}</td></tr>`).join("")}</tbody></table></div></div>
      </section>
      <section class="sec"><div class="sec-h"><h2>Tape history</h2><span class="note">Monthly arrivals (bars) and wholesale price (line) at Azadpur, ${b.history_from ? mName(b.history_from) : ""}–${b.history_to ? mName(b.history_to) : ""}. Nominal rupees.</span></div>
        <div class="chart" style="height:auto">${historyChart(b)}</div></section>
      <section class="sec" id="corridors"><div class="sec-h"><h2>Corridors by month</h2><span class="note">Estimated origin share of Azadpur arrivals, % by month.</span></div>
        <div class="tw"><table><thead><tr><th>Origin</th>${MON.map((m, i) => `<th class="r" style="${i === NOW_M ? "color:var(--text);text-decoration:underline" : ""}">${m}</th>`).join("")}</tr></thead>
        <tbody>${states.map((s) => `<tr><td>${esc(s)}</td>${MON.map((m) => { const v = b.origin_matrix[m][s] || 0; return `<td class="r num" style="${matrixCell(v, 100)}">${v || ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
</section>
      <section class="sec"><div class="sec-h"><h2>Observed</h2><span class="note">${L ? "Prints for " + fmtDate(L.date) : "No observed prints for this session."}</span></div>
        ${L ? `<div class="figs"><div class="fig"><div class="lbl">In</div><div class="v num">${inr(L.in_qtl / 10, 1)} t</div><div class="d">${L.inflow_vs_normal ?? "—"}% of norm</div></div><div class="fig"><div class="lbl">Out</div><div class="v num">${inr(L.out_qtl / 10, 1)} t</div></div><div class="fig"><div class="lbl">Net</div><div class="v num">${inr(L.net_qtl / 10, 1)} t</div></div><div class="fig"><div class="lbl">Unsold</div><div class="v num">${L.closing_unsold_qtl != null ? inr(L.closing_unsold_qtl / 10, 1) + " t" : "—"}</div></div><div class="fig"><div class="lbl">Signal</div><div class="v" style="font-size:22px">${esc((L.signal || "—").toUpperCase())}</div></div></div>` : ""}
      </section>
      <p class="note" style="margin-top:28px"><a href="#board">Back to board</a> · Full commodity dossier: <a href="https://neta-gym.github.io/mandi-atlas/#${b.slug}" target="_blank" rel="noopener">Mandi Atlas · ${esc(b.name)}</a></p>`;
  }

  // ================= FLOWS =================
  async function viewFlows() {
    await Promise.all(S.board.rows.map((r) => book(r.slug)));
    const by = {};
    Object.values(S.books).forEach((b) => b.origins_now.forEach((o) => { if (!o.est_tonnes_per_day) return; const s = (by[o.state] = by[o.state] || { t: 0, km: o.km, items: [] }); s.t += o.est_tonnes_per_day; s.items.push([SYM(b.name), o.est_tonnes_per_day]); }));
    const rows = Object.entries(by).sort((a, b) => b[1].t - a[1].t);
    const mx = Math.max(...rows.map((r) => r[1].t), 1);
    const tot = rows.reduce((s, r) => s + r[1].t, 0);
    const near = rows.filter((r) => r[1].km != null && r[1].km <= 400).reduce((s, r) => s + r[1].t, 0);
    app.innerHTML = `
      <section><div class="sec-h"><h2>Flows · ${MON[NOW_M]}</h2><span class="note">Estimated tonnes per day entering Azadpur, by origin state, all tracked items.</span></div>
        <div class="figs"><div class="fig"><div class="lbl">Inflow <span class="est">EST</span></div><div class="v num">${inr(tot)} t/d</div><div class="d">20 items</div></div>
        <div class="fig"><div class="lbl">Within 400 km</div><div class="v num">${Math.round(near / tot * 100)}%</div><div class="d">Haryana, UP, Rajasthan, Punjab, HP, Uttarakhand</div></div>
        <div class="fig"><div class="lbl">Origins</div><div class="v num">${rows.length}</div><div class="d">states and imports</div></div></div>
        <div class="sec" style="margin-top:28px">${rows.map(([s, v]) => `<div class="flow"><span>${esc(s)}<span class="loc">${v.km != null ? inr(v.km) + " km" : "import"}</span></span><div><div class="bx" style="width:${(v.t / mx * 100).toFixed(1)}%"></div><span class="loc">${v.items.sort((a, b) => b[1] - a[1]).slice(0, 6).map((i) => `${esc(i[0])} ${inr(i[1])}`).join(" · ")}</span></div><span class="r num">${inr(v.t)} t/d</span></div>`).join("")}</div>
      </section>`;
  }

  // ================= METHOD =================
  function viewMethod() {
    app.innerHTML = `<section><div class="sec-h"><h2>Method</h2></div>
      <div class="tw"><table><thead><tr><th>Field</th><th>Definition</th></tr></thead><tbody>
        <tr><td>Inflow</td><td>Median monthly arrivals at Azadpur for the calendar month over the last 8 years of data, per day. Sources: NHB market information (Delhi), Agmarknet via CEDA and the India Data Portal (Azadpur APMC).</td></tr>
        <tr><td>Index</td><td>Month's inflow ÷ the item's average month × 100.</td></tr>
        <tr><td>Level</td><td>Onion, tomato, potato: today's official all-India average wholesale price (Department of Consumer Affairs). Other items: the last Azadpur modal price, carried forward to this month by its seasonal pattern and trend; marked ~ as indicative.</td></tr>
        <tr><td>Band</td><td>25th–75th percentile of Azadpur wholesale prices for the month, each expressed relative to its rolling 12-month average and scaled to this year's level.</td></tr>
        <tr><td>Depth, POC, VAL–VAH</td><td>Volume at price: monthly arrivals summed into 12 price levels. POC is the heaviest level; VAL–VAH is the smallest range around it holding 70% of volume.</td></tr>
        <tr><td>Next</td><td>Change in inflow norm from this month to next.</td></tr>
        <tr><td>State</td><td>Building / thinning: next-month inflow ±10% vs this month. Peak / lean: index above 115 / below 85.</td></tr>
        <tr><td>+10% arrivals</td><td>Slope of price deviation on arrivals deviation from monthly norms; shown only where the relationship is clear.</td></tr>
        <tr><td>Corridors and tape</td><td>Estimated origin calendar per item × inflow norm.</td></tr>
        <tr><td>Lock</td><td>On the board: the item with the largest expected change in supply next month. On an item page: the current price level on the ladder.</td></tr>
      </tbody></table></div>
      <p class="note" style="margin-top:14px">Design language: Greenbar (katagami.ai). Sister site: <a href="https://neta-gym.github.io/mandi-atlas/" target="_blank" rel="noopener">Mandi Atlas</a>.</p></section>`;
  }

  async function render() {
    const r = (location.hash || "#board").slice(1) || "board";
    chrome(r);
    try {
      if (r === "flows") await viewFlows();
      else if (r === "method") viewMethod();
      else if (S.board.rows.some((x) => x.slug === r)) await viewDetail(r);
      else await viewBoard();
    } catch (e) { console.error(e); app.innerHTML = `<p class="st-fail">Could not load: ${esc(e.message)}</p>`; }
    window.scrollTo(0, 0);
    app.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const t = document.getElementById(a.dataset.jump); if (t) t.scrollIntoView({ behavior: "smooth" }); }));
    const row = S.board.rows.find((x) => x.slug === r);
    document.title = row ? `${SYM(row.name)} · Mandi Order Book` : "Mandi Order Book";
  }
  (async function init() {
    try { S.board = await j("data/book/_board.json"); } catch (e) { app.innerHTML = '<p class="st-fail">Could not load the book.</p>'; return; }
    document.getElementById("fresh").textContent = `Azadpur data to ${fmtDate(S.board.azadpur_daily_to || S.board.history_to)} · official wholesale ${fmtDate(S.board.doca_date)} · built ${fmtDate(S.board.built)}`;
    window.addEventListener("hashchange", render);
    render();
  })();
})();
