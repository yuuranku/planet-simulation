"use strict";
var q = new URLSearchParams(location.search);
var terrain = q.get("terrain") || "river";
var cultures = (q.get("cultures") || "east,west,mideast").split(",");
var materials = (q.get("materials") || "wood,stone").split(",");
var zoom = +(q.get("s") || "0.9");
var fx = +(q.get("x") || "NaN");
var fy = +(q.get("y") || "NaN");
var tsel = q.get("force") || "auto";
var kindSel = q.get("kind") || "auto";
var planSel = q.get("plan") || "auto";
var grid = document.getElementById("grid");
var realInput = null;
var realLoad = q.get("real") ? fetch("../" + q.get("real")).then((r) => r.json()).then((D) => {
  const raw = D.out.find((o) => String(o.__idx) === q.get("city")) || D.out[0];
  const TA = { elevation: Float32Array, land: Float32Array, waterKind: Uint8Array, freshLake: Uint8Array, wetland: Float32Array };
  for (const k in raw) if (TA[k] && Array.isArray(raw[k])) raw[k] = TA[k].from(raw[k]);
  for (const k of ["rivers", "roads"]) if (raw[k]) raw[k] = raw[k].map((r) => ({ ...r, pts: Float32Array.from(r.pts) }));
  if (q.get("pop")) raw.city = { ...raw.city, population: +q.get("pop"), type: q.get("ctype") || raw.city.type, tier: q.get("ctype") ? "site" : raw.city.tier, capital: q.get("ctype") ? false : raw.city.capital, seat: q.get("ctype") ? false : raw.city.seat };
  if (q.get("names") && !raw.city.naming) raw.city = { ...raw.city, naming: { streets: ["长安街", "十王府街", "正阳门大街", "东四牌楼大街", "西单牌楼街", "鼓楼东大街", "鼓楼西大街", "南锣鼓巷", "琉璃厂东街", "国子监街", "牛街", "山塘街", "河坊街", "平江路", "观前街", "朱雀大街", "安定门街", "德胜门街"], roots: ["汉", "洛", "岚", "楚", "吴", "越"], suffixes: ["安", "宁", "平", "阳"], faith: { name: "觉悟法门", lib: "rel-awakening", type: "dharmic", holy: "灵鹫山", holyList: ["菩提林", "灵鹫山", "鹿野苑"] } } };
  realInput = raw;
}) : Promise.resolve();
var out = [];
realLoad.then(() => {
  document.getElementById("title").textContent = `三轴对照 · 样本：${AXIS_LABEL.terrain[terrain]} · 缩放 ${zoom} px/m`;
  for (const cu of cultures) for (const ma of materials) {
    const cell = document.createElement("figure");
    cell.innerHTML = `<canvas></canvas><figcaption>${AXIS_LABEL.culture[cu]} · ${AXIS_LABEL.material[ma]}</figcaption>`;
    grid.appendChild(cell);
    const cv = cell.querySelector("canvas");
    const w = +(q.get("w") || 560), h = +(q.get("h") || 420);
    cv.width = w;
    cv.height = h;
    cv.style.width = w + "px";
    cv.style.height = h + "px";
    const t0 = performance.now();
    const st = buildSkeleton(realInput ? JSON.parse(JSON.stringify({})) && realInput : fixture(terrain), { culture: cu, material: ma, terrain: tsel, kind: kindSel, plan: planSel, grade: +(q.get("grade") || 0) }, 0);
    const overview = prepareOverview(st);
    const t1 = performance.now();
    const r = new TownRenderer(cv);
    r.setSkeleton(st.skeleton);
    const details = st.skeleton.blocks.map((b) => overview.get(b.id) || blockDetail(st, b));
    for (const d of details) if (!r.hasDetail(d.id)) r.addDetail(d);
    const t2 = performance.now();
    const mb = st.skeleton.blocks.find((b) => b.kind === 1);
    if (q.get("fit") === "city") {
      const bounds = cityBounds(st.skeleton);
      zoom = cityFitScale(bounds, w, h);
      if (q.has("m") && Number(q.get("m")) > 0) zoom *= 1.7 / Number(q.get("m"));
      fx = bounds.cx;
      fy = bounds.cy;
    }
    if (q.get("focus")) {
      const want = q.get("focus"), lb = st.skeleton.labels.find((l) => l.kind === want || l.text.includes(want));
      if (lb) {
        fx = lb.x;
        fy = lb.y;
      }
    }
    const cx = isFinite(fx) ? fx : mb ? (mb.bbox[0] + mb.bbox[2]) / 2 : 0, cy = isFinite(fy) ? fy : mb ? (mb.bbox[1] + mb.bbox[3]) / 2 : 0;
    r.draw({ cx, cy, s: zoom, w, h, dpr: 1 });
    const rep = audit(st, details);
    out.push({ culture: cu, material: ma, terrain: st.skeleton.axes.terrain, skeletonMs: +(t1 - t0).toFixed(1), detailMs: +(t2 - t1).toFixed(1), drawMs: +r.lastFrame.toFixed(1), buildings: rep.buildings.count, ok: rep.ok, hash: rep.hash });
    cell.querySelector("figcaption").textContent += ` · ${rep.buildings.count} 栋 · ${rep.ok ? "合法" : "有问题"} · ${rep.hash.slice(0, 8)}`;
  }
  window.__lab = out;
  document.body.dataset.done = "1";
});
