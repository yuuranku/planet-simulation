  // 星球推演 · 城市生成器源码/src/lab.js
interface Window {
    __lab: any;
}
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
  var grid = document.getElementById("grid") as HTMLElement;
  var realInput: any = null;
  var realLoad = q.get("real") ? fetch("../" + q.get("real")).then((r) => r.json()).then((D) => {
    const raw = D.out.find((o: { __idx?: unknown }) => String(o.__idx) === q.get("city")) || D.out[0];
    const TA: any = { elevation: Float32Array, land: Float32Array, waterKind: Uint8Array, freshLake: Uint8Array, wetland: Float32Array };
    for (const k in raw) if (TA[k] && Array.isArray(raw[k])) raw[k] = TA[k].from(raw[k]);
    for (const k of ["rivers", "roads"]) if (raw[k]) raw[k] = raw[k].map((r: any) => ({ ...r, pts: Float32Array.from(r.pts) }));
    if (q.get("pop")) raw.city = { ...raw.city, population: +(q.get("pop") as string), type: q.get("ctype") || raw.city.type, tier: q.get("ctype") ? "site" : raw.city.tier, capital: q.get("ctype") ? false : raw.city.capital, seat: q.get("ctype") ? false : raw.city.seat };
    if (q.get("names") && !raw.city.naming) raw.city = { ...raw.city, naming: { streets: ["\u957F\u5B89\u8857", "\u5341\u738B\u5E9C\u8857", "\u6B63\u9633\u95E8\u5927\u8857", "\u4E1C\u56DB\u724C\u697C\u5927\u8857", "\u897F\u5355\u724C\u697C\u8857", "\u9F13\u697C\u4E1C\u5927\u8857", "\u9F13\u697C\u897F\u5927\u8857", "\u5357\u9523\u9F13\u5DF7", "\u7409\u7483\u5382\u4E1C\u8857", "\u56FD\u5B50\u76D1\u8857", "\u725B\u8857", "\u5C71\u5858\u8857", "\u6CB3\u574A\u8857", "\u5E73\u6C5F\u8DEF", "\u89C2\u524D\u8857", "\u6731\u96C0\u5927\u8857", "\u5B89\u5B9A\u95E8\u8857", "\u5FB7\u80DC\u95E8\u8857"], roots: ["\u6C49", "\u6D1B", "\u5C9A", "\u695A", "\u5434", "\u8D8A"], suffixes: ["\u5B89", "\u5B81", "\u5E73", "\u9633"], faith: { name: "\u89C9\u609F\u6CD5\u95E8", lib: "rel-awakening", type: "dharmic", holy: "\u7075\u9E6B\u5C71", holyList: ["\u83E9\u63D0\u6797", "\u7075\u9E6B\u5C71", "\u9E7F\u91CE\u82D1"] } } };
    realInput = raw;
  }) : Promise.resolve();
  var out: any[] = [];
  realLoad.then(() => {
    (document.getElementById("title") as HTMLElement).textContent = `\u4E09\u8F74\u5BF9\u7167 \xB7 \u6837\u672C\uFF1A${(AXIS_LABEL.terrain as any)[terrain]} \xB7 \u7F29\u653E ${zoom} px/m`;
    for (const cu of cultures) for (const ma of materials) {
      const cell = document.createElement("figure");
      cell.innerHTML = `<canvas></canvas><figcaption>${AXIS_LABEL.culture[cu]} \xB7 ${AXIS_LABEL.material[ma]}</figcaption>`;
      grid.appendChild(cell);
      const cv = cell.querySelector("canvas") as HTMLCanvasElement;
      const w = +(q.get("w") || 560), h = +(q.get("h") || 420);
      cv.width = w;
      cv.height = h;
      cv.style.width = w + "px";
      cv.style.height = h + "px";
      const t0 = performance.now();
      const inputCopy = realInput ? structuredClone(realInput) : fixture(terrain);
      const st = buildSkeleton(inputCopy, { culture: cu, material: ma, terrain: tsel, kind: kindSel, plan: planSel, grade: +(q.get("grade") || 0) }, 0);
      const overview = prepareOverview(st);
      const t1 = performance.now();
      const r = new TownRenderer(cv);
      r.setSkeleton(st.skeleton);
      const details = st.skeleton.blocks.map((b: { id: number }) => overview.get(b.id) || blockDetail(st, b));
      for (const d of details) if (!r.hasDetail(d.id)) r.addDetail(d);
      const t2 = performance.now();
      const mb = st.skeleton.blocks.find((b: { kind: number }) => b.kind === 1);
      if (q.get("fit") === "city") {
        const bounds = cityBounds(st.skeleton);
        zoom = cityFitScale(bounds, w, h);
        if (q.has("m") && Number(q.get("m")) > 0) zoom *= 1.7 / Number(q.get("m"));
        fx = bounds.cx;
        fy = bounds.cy;
      }
      if (q.get("focus")) {
        const want = q.get("focus"), lb = st.skeleton.labels.find((l: any) => l.kind === want || l.text.includes(want));
        if (lb) {
          fx = lb.x;
          fy = lb.y;
        }
      }
      const cx = isFinite(fx) ? fx : mb ? (mb.bbox[0] + mb.bbox[2]) / 2 : 0, cy = isFinite(fy) ? fy : mb ? (mb.bbox[1] + mb.bbox[3]) / 2 : 0;
      r.draw({ cx, cy, s: zoom, w, h, dpr: 1 });
      const rep = audit(st, details);
      out.push({ culture: cu, material: ma, terrain: st.skeleton.axes.terrain, skeletonMs: +(t1 - t0).toFixed(1), detailMs: +(t2 - t1).toFixed(1), drawMs: +r.lastFrame.toFixed(1), buildings: rep.buildings.count, ok: rep.ok, hash: rep.hash });
      (cell.querySelector("figcaption") as HTMLElement).textContent += ` \xB7 ${rep.buildings.count} \u680B \xB7 ${rep.ok ? "\u5408\u6CD5" : "\u6709\u95EE\u9898"} \xB7 ${rep.hash.slice(0, 8)}`;
    }
    window.__lab = out;
    document.body.dataset['done'] = "1";
  });
