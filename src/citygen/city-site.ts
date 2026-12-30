// 由 city-site-libs.js 提供
declare const Flatbush: any;
declare const setPrecision: any;
declare const union: any;
declare const import_polygon_clipping: any;
interface Window {
    WorldAtlasCityCharacter?: any;
    WorldAtlasCities?: any;
    WorldAtlasCitySite?: any;
}
  (() => {
    "use strict";
    const M = Math;
    setPrecision(1e-30);
    const clamp = (value: any, low: any, high: any) => M.max(low, M.min(high, value));
    const round = (value: any) => M.round(value * 1e7) / 1e7;
    function polygonBounds(points: any, tolerance = 0) {
      const columns = points.map((p: any) => p.column), rows = points.map((p: any) => p.row), west = M.min(...columns), east = M.max(...columns), north = M.min(...rows), south = M.max(...rows), xMargin = (east - west) * tolerance + 1e-12, yMargin = (south - north) * tolerance + 1e-12;
      return { west: west - xMargin, east: east + xMargin, north: north - yMargin, south: south + yMargin };
    }
    function boundsCandidates(boxes: any) {
      if (!boxes.length) return () => [];
      const index = new Flatbush(boxes.length);
      for (const box of boxes) index.add(box.west, box.north, box.east, box.south);
      index.finish();
      return (box: any) => index.search(box.west, box.north, box.east, box.south).sort((a: any, b: any) => a - b);
    }
    function unionPolygons(paths: any) {
      if (!paths.length) return [];
      let merged = [];
      for (let start = 0; start < paths.length; start += 512) {
        const batch = paths.slice(start, start + 512).map((points: any) => {
          const ring = [...points, [...points[0]]];
          return [ring];
        });
        merged.push(import_polygon_clipping.default.union(...batch));
      }
      while (merged.length > 1) {
        const next = [];
        for (let i = 0; i < merged.length; i += 2) next.push(i + 1 < merged.length ? import_polygon_clipping.default.union(merged[i], merged[i + 1]) : merged[i]);
        merged = next;
      }
      return merged[0];
    }
    function unionWallBuffers(paths: any) {
      if (!paths.length) return [];
      return union(...paths.map((points: any) => [[...points, points[0]]]));
    }
    function dryGroundPath(paths: any) {
      return unionPolygons(paths).map((polygon: any) => polygon.map((ring: any) => "M" + ring.slice(0, -1).map((p: any) => p.join(" ")).join("L") + "Z").join("")).join("");
    }
    const random = (seed: any, salt: any) => {
      let value = (seed ^ M.imul(salt + 1, 2654435769)) >>> 0;
      value = M.imul(value ^ value >>> 16, 569420461);
      value = M.imul(value ^ value >>> 15, 1935289751);
      return ((value ^ value >>> 15) >>> 0) / 4294967296;
    };
    const geographicEndings = /(?:低地河谷|低地谷地|内海|海峡|山脉|群岛|平原|高原|盆地|沙漠|湿地|河谷|深谷|山麓|陡坡|雪山|半岛|地峡|旱岭|丘陵|谷地|山|岭|峰|河|江|溪|湖|海|湾|岛|林|岬)$/;
    function nameFromPool(pools: any, category: any, { seed = 0, salt = 0, used = /* @__PURE__ */ new Set(), suffix = "", libraryId = "\u672A\u6807\u660E" } = {}) {
      const supplied = pools?.[category];
      if (!Array.isArray(supplied) || !supplied.length || supplied.some((name) => typeof name !== "string" || !name.trim()))
        throw new RangeError("\u6587\u5316\u5E93 " + libraryId + " \u540D\u79F0\u6C60\u4E3A\u7A7A: category=" + category + ", capacity=0");
      const names = Array.from(new Set(supplied.map((name) => {
        if (!suffix) return name;
        return geographicEndings.test(name) ? name : name + suffix;
      }))), start = M.floor(random(seed, salt) * names.length);
      for (let i = 0; i < names.length; i++) {
        const candidate = names[(start + i) % names.length];
        if (!used.has(candidate)) {
          used.add(candidate);
          return candidate;
        }
      }
      throw new RangeError("\u6587\u5316\u5E93 " + libraryId + " \u5B8C\u6574\u540D\u79F0\u4E0D\u8DB3\uFF0C\u8BF7\u8865\u5145\u5BF9\u5E94\u5206\u7C7B\u540D\u5355: category=" + category + ", capacity=" + names.length);
    }
    const worldAdminEndings = ["\u7279\u522B\u884C\u653F\u533A", "\u81EA\u6CBB\u533A", "\u81EA\u6CBB\u5DDE", "\u81EA\u6CBB\u53BF", "\u81EA\u6CBB\u65D7", "\u6C11\u65CF\u4E61", "\u5E02\u8F96\u533A", "\u884C\u653F\u533A", "\u5F00\u53D1\u533A", "\u7ECF\u6D4E\u7279\u533A", "\u9AD8\u65B0\u533A", "\u65B0\u533A", "\u8857\u9053\u529E\u4E8B\u5904", "\u8857\u9053", "\u81EA\u7136\u6751", "\u884C\u653F\u6751", "\u6751\u5E84", "\u5730\u533A", "\u4E13\u533A", "\u884C\u7701", "\u5927\u533A", "\u7701", "\u5E02", "\u53BF", "\u533A", "\u6751", "\u9547", "\u4E61"].sort((a, b) => b.length - a.length), worldForbiddenTerms = ["\u81EA\u6CBB", "\u5F00\u53D1\u533A", "\u7ECF\u6D4E\u7279\u533A", "\u5E02\u8F96", "\u7279\u522B\u884C\u653F", "\u8857\u9053\u529E\u4E8B\u5904"], stateEndings = ["\u57CE\u90A6\u5171\u548C\u56FD", "\u5171\u548C\u56FD", "\u5E1D\u56FD", "\u738B\u56FD", "\u738B\u671D", "\u82CF\u4E39\u56FD", "\u6C57\u56FD", "\u5927\u6C57\u56FD", "\u57C3\u7C73\u5C14\u56FD", "\u516C\u56FD", "\u90E8\u65CF\u8054\u76DF", "\u90A6\u8054", "\u56FD", "\u603B\u7763\u5E9C", "\u6B96\u6C11\u5730"].sort((a, b) => b.length - a.length), provinceEndings = ["\u5DDE", "\u90E1", "\u5E9C", "\u9886", "\u9053", "\u7701", "\u884C\u7701", "\u5927\u533A", "\u8DEF"], geographicClassifiers = ["\u5C71\u8109", "\u5C71", "\u5CAD", "\u5CF0", "\u6CB3", "\u6C5F", "\u6E56", "\u5185\u6D77", "\u6D77", "\u6E7E", "\u6D77\u5CE1", "\u7FA4\u5C9B", "\u5C9B", "\u5E73\u539F", "\u9AD8\u539F", "\u76C6\u5730", "\u6C99\u6F20", "\u8352\u6F20", "\u6E7F\u5730", "\u6CB3\u8C37", "\u6DF1\u8C37", "\u5C71\u9E93", "\u9661\u5761", "\u96EA\u5C71", "\u5CAC", "\u534A\u5C9B", "\u5730\u5CE1", "\u65F1\u5CAD", "\u4E18\u9675", "\u8C37\u5730", "\u706B\u5C71", "\u6D2A\u6CDB\u5E73\u539F", "\u4E09\u89D2\u6D32", "\u6D77\u5CB8", "\u6CBF\u5CB8", "\u9AD8\u5730", "\u4F4E\u5730", "\u5C71\u5730", "\u706B\u5C71\u5730", "\u9698\u5730", "\u5CE1\u5730", "\u53F0\u5730", "\u8349\u539F", "\u8352\u539F", "\u51BB\u539F", "\u82D4\u539F", "\u51B0\u539F", "\u96EA\u539F", "\u6797\u5730", "\u6797\u539F", "\u6D41\u57DF", "\u6C34\u7F51", "\u6CFD\u56FD", "\u6C99\u539F", "\u5E73\u91CE", "\u65F7\u91CE", "\u8352\u91CE", "\u65F7\u539F", "\u6E7F\u539F", "\u6C34\u4E61", "\u7530\u539F", "\u6CBC\u5730", "\u53F0\u539F", "\u7267\u91CE", "\u65F1\u539F", "\u7EFF\u6D32", "\u6208\u58C1", "\u76D0\u539F", "\u5C9B\u539F", "\u73AF\u7901", "\u5CE1\u8C37", "\u4E18\u539F", "\u5CAC\u5730", "\u6D77\u9685", "\u77F3\u539F", "\u6E56\u533A", "\u5729\u533A", "\u6CFD\u533A", "\u6B21\u5927\u9646", "\u6D77\u6E7E", "\u5CE1\u6E7E", "\u7FA4\u5CF0", "\u7FA4\u5C71", "\u5C71\u7CFB", "\u5C71\u7FA4", "\u6797", "\u6EAA"], geographicPoolEndings = { rivers: ["\u6C34", "\u5DDD", "\u6EAA", "\u6DA7", "\u6C9F", "\u6CFE", "\u6E20"], lakes: ["\u6C60", "\u6DD6", "\u9519", "\u6F6D", "\u6CFD", "\u6CCA", "\u6DC0", "\u9642", "\u6CBC", "\u6C34\u5E93"], mountains: ["\u5CB3"], seas: ["\u6D0B", "\u6E2F", "\u6FB3", "\u6D66", "\u6EE9", "\u6C34\u9053", "\u6FD1\u6237"] }, geographicSameType: any = { \u6CB3: ["\u6CB3", "\u6C5F", "\u6C34", "\u5DDD", "\u6EAA", "\u6DA7", "\u6C9F", "\u6CFE"], \u6E56: ["\u6E56", "\u6D77", "\u6C60", "\u6DD6", "\u9519", "\u6F6D", "\u6CFD", "\u6CCA", "\u6DC0", "\u9642", "\u6CBC"], \u5C71: ["\u5C71", "\u5CF0", "\u5CB3"], \u5C71\u8109: ["\u5C71\u8109", "\u5C71\u7CFB", "\u7FA4\u5C71", "\u7FA4\u5CF0", "\u5C71\u7FA4", "\u5CAD"], \u6D77: ["\u6D77", "\u6D0B"], \u6E7E: ["\u6E7E", "\u6D77\u6E7E", "\u5CE1\u6E7E"], \u6D77\u5CE1: ["\u6D77\u5CE1", "\u6C34\u9053", "\u6FD1\u6237"] }, geographicCategories = ["mountains", "rivers", "lakes", "seas", "regions"];
    function removeNameEnding(name: any, endings: any) {
      const ending = [...endings].sort((a, b) => b.length - a.length).find((ending2) => name.length > ending2.length && name.endsWith(ending2));
      return ending ? name.slice(0, -ending.length) : name;
    }
    function namingCore(name: any, category: any, classifier = "") {
      if (["cities", "provinces", "states"].includes(category)) name = normalizeWorldToponym(name, category) || "";
      if (!name) return "";
      if (classifier && name.length > classifier.length && name.endsWith(classifier)) return name.slice(0, -classifier.length);
      if (geographicCategories.includes(category)) return removeNameEnding(name, [...geographicClassifiers, ...Object.values(geographicPoolEndings).flat()]);
      return removeNameEnding(name, ["cities", "provinces", "states"].includes(category) ? ["\u57CE", ...provinceEndings, ...stateEndings] : []);
    }
    function geographicName(name: any, category: any, suffix: any) {
      const core = namingCore(name, category), ending = name.slice(core.length);
      if ((geographicSameType[suffix] || [suffix]).includes(ending)) return name;
      if (core.endsWith(suffix)) return core;
      return core.at(-1) === suffix[0] ? null : core + suffix;
    }
    function normalizeWorldToponym(value: any, category: any) {
      let name = value.trim(), title = "";
      if (name.includes("\u81EA\u6CBB") && name.includes("\u65CF")) return null;
      if (category === "states") {
        title = stateEndings.find((ending) => name.length > ending.length && name.endsWith(ending)) || "";
        if (title) name = name.slice(0, -title.length);
      }
      while (!(category === "provinces" && (name.endsWith("\u7701") || name.endsWith("\u5927\u533A")))) {
        const ending = worldAdminEndings.find((ending2) => name.length > ending2.length && name.endsWith(ending2));
        if (!ending) break;
        name = name.slice(0, -ending.length);
      }
      return !name || worldAdminEndings.includes(name) || worldForbiddenTerms.some((term) => name.includes(term)) ? null : name + title;
    }
    function nameFromComposition(pools: any, category: any, { composition, seed = 0, salt = 0, used = /* @__PURE__ */ new Set(), suffix = "", libraryId = "\u672A\u6807\u660E" }: any = {}) {
      const supplied = pools?.[category];
      if (!["states", "provinces", "cities", ...geographicCategories].includes(category) || !Array.isArray(supplied) || !supplied.length || supplied.some((name) => typeof name !== "string" || !name.trim()))
        throw new RangeError("\u6587\u5316\u5E93 " + libraryId + " \u5730\u540D\u5206\u7C7B\u65E0\u6548: category=" + category);
      if (!composition || !["roots", "prefixes", "suffixes"].every((key) => Array.isArray(composition[key]) && composition[key].every((value: any) => typeof value === "string" && value.trim())) || !composition.roots.length)
        throw new RangeError("\u6587\u5316\u5E93 " + libraryId + " \u7EC4\u5408\u5730\u540D\u9700\u8981\u6838\u5FC3\u524D\u8BCD");
      const composed = Array.from(/* @__PURE__ */ new Set([
        ...composition.roots,
        ...composition.prefixes.flatMap((prefix: any) => composition.roots.filter((root: any) => root !== prefix && prefix.at(-1) !== root[0]).map((root: any) => prefix + root)),
        ...composition.roots.flatMap((root: any) => composition.suffixes.filter((ending: any) => ending !== root && root.at(-1) !== ending[0]).map((ending: any) => root + ending))
      ])), geographic = geographicCategories.includes(category), candidates = geographic ? [
        ...supplied.map((name) => {
          const complete = suffix ? geographicName(name, category, suffix) : name;
          return complete ? { name: complete, core: namingCore(complete, category, suffix) } : null;
        }).filter(Boolean),
        ...composed.filter((core) => !suffix || !core.endsWith(suffix) && core.at(-1) !== suffix[0]).map((core) => ({ name: core + suffix, core }))
      ] : [...supplied, ...composed].map((name) => normalizeWorldToponym(name, category)).filter(Boolean).map((name) => ({ name, core: namingCore(name, category) })), names: any = Array.from(new Map(candidates.map((item: any) => [item.name, item])).values()), start = M.floor(random(seed, salt) * names.length);
      for (let i = 0; i < names.length; i++) {
        const { name: base, core } = names[(start + i) % names.length], candidate = geographic ? base : base + suffix;
        if (!used.has(core) && !used.has(base) && !used.has(candidate)) {
          used.add(core);
          used.add(base);
          used.add(candidate);
          return candidate;
        }
      }
      throw new RangeError("\u6587\u5316\u5E93 " + libraryId + " \u5730\u540D\u4E0D\u8DB3\uFF0C\u8BF7\u8865\u5145\u5B8C\u6574\u540D\u6216\u7EC4\u5408\u8BCD: category=" + category + ", capacity=" + names.length);
    }
    function sample(values: any, rows: any, columns: any, bounds: any, row: any, column: any) {
      const x = clamp((column - bounds.west) / (bounds.east - bounds.west) * (columns - 1), 0, columns - 1);
      const y = clamp((row - bounds.north) / (bounds.south - bounds.north) * (rows - 1), 0, rows - 1);
      const x0 = M.floor(x), y0 = M.floor(y), x1 = M.min(columns - 1, x0 + 1), y1 = M.min(rows - 1, y0 + 1);
      const fx = x - x0, fy = y - y0;
      return (values[y0 * columns + x0] * (1 - fx) + values[y0 * columns + x1] * fx) * (1 - fy) + (values[y1 * columns + x0] * (1 - fx) + values[y1 * columns + x1] * fx) * fy;
    }
    const lineCache = /* @__PURE__ */ new WeakMap();
    function distanceToLine(point: any, points: any, metric: any) {
      let cached = lineCache.get(points);
      if (!cached || cached.rowMetric !== metric.row || cached.columnMetric !== metric.column) {
        const lines2 = points.slice(1).map((b: any, i: any) => {
          const a = points[i], dx = (b.column - a.column) * metric.column, dy = (b.row - a.row) * metric.row;
          return { a, b, dx, dy, length: dx * dx + dy * dy || 1, minDx: M.min(0, dx), maxDx: M.max(0, dx), minDy: M.min(0, dy), maxDy: M.max(0, dy) };
        });
        const origin2 = points[0];
        let index2 = null;
        if (lines2.length >= 64) {
          index2 = new Flatbush(lines2.length);
          for (const { a, b } of lines2) {
            const x0 = (a.column - origin2.column) * metric.column, x1 = (b.column - origin2.column) * metric.column, y0 = (a.row - origin2.row) * metric.row, y1 = (b.row - origin2.row) * metric.row;
            index2.add(M.min(x0, x1), M.min(y0, y1), M.max(x0, x1), M.max(y0, y1));
          }
          index2.finish();
        }
        cached = { lines: lines2, index: index2, origin: origin2, last: 0, rowMetric: metric.row, columnMetric: metric.column };
        lineCache.set(points, cached);
      }
      const { lines, index, origin } = cached;
      if (!lines.length) return { distance: Infinity, elevation: 0, widthMetres: 0 };
      const first = lines[cached.last], firstX = (point.column - first.a.column) * metric.column, firstY = (point.row - first.a.row) * metric.row, firstT = clamp((firstX * first.dx + firstY * first.dy) / first.length, 0, 1), firstDx = firstX - first.dx * firstT, firstDy = firstY - first.dy * firstT;
      let best = firstDx * firstDx + firstDy * firstDy, height = 0, widthMetres = 0, bestIndex = cached.last, bestT = firstT, candidates = null;
      if (index) {
        const x = (point.column - origin.column) * metric.column, y = (point.row - origin.row) * metric.row, radius = M.hypot(firstDx, firstDy) + 1e-9;
        candidates = index.search(x - radius, y - radius, x + radius, y + radius);
      }
      for (let i = 0; i < (candidates ? candidates.length : lines.length); i++) {
        const sourceIndex = candidates ? candidates[i] : i, { a, dx, dy, length: length2, minDx, maxDx, minDy, maxDy } = lines[sourceIndex];
        const px = (point.column - a.column) * metric.column, py = (point.row - a.row) * metric.row;
        const bx = px < minDx ? minDx - px : px > maxDx ? px - maxDx : 0, by = py < minDy ? minDy - py : py > maxDy ? py - maxDy : 0;
        const bound = bx * bx + by * by;
        if (bound > best || bound === best && sourceIndex > bestIndex) continue;
        const t = clamp((px * dx + py * dy) / length2, 0, 1), x = px - dx * t, y = py - dy * t, d = x * x + y * y;
        if (d < best || d === best && sourceIndex < bestIndex) {
          best = d;
          bestIndex = sourceIndex;
          bestT = t;
        }
      }
      if (Number.isFinite(bestIndex)) {
        const { a, b } = lines[bestIndex], t = bestT;
        height = (a.elevationMetres || 0) * (1 - t) + (b.elevationMetres || 0) * t;
        widthMetres = (a.widthMetres || 0) * (1 - t) + (b.widthMetres || 0) * t;
        cached.last = bestIndex;
      }
      return { distance: M.sqrt(best), elevation: height, widthMetres };
    }
    function elevationAt(surface: any, point: any, values = surface.elevationMetres) {
      if (surface.lakeTerrain && (values === surface.elevationMetres || values === surface.lakeDepths)) {
        let depth = -1e3;
        for (const field of surface.lakeTerrain) {
          const b2 = field.bounds;
          if (point.column < b2.west || point.column > b2.east || point.row < b2.north || point.row > b2.south) continue;
          if (values === surface.elevationMetres) return elevationAt(field, point);
          depth = M.max(depth, elevationAt(field, point, field.lakeDepths));
        }
        if (values === surface.lakeDepths) return depth;
      }
      const b = surface.bounds, n = surface.columns, m = surface.rows, x = clamp((point.column - b.west) / (b.east - b.west) * (n - 1), 0, n - 1), y = clamp((point.row - b.north) / (b.south - b.north) * (m - 1), 0, m - 1), i = M.min(n - 2, M.floor(x)), j = M.min(m - 2, M.floor(y)), u = x - i, v = y - j, k = j * n + i, z = values;
      return u >= v ? z[k] * (1 - u) + z[k + 1] * (u - v) + z[k + n + 1] * v : z[k] * (1 - v) + z[k + n] * (v - u) + z[k + n + 1] * u;
    }
    const waterDomainCache = /* @__PURE__ */ new WeakMap();
    function waterBodyAt(domain: any, point: any) {
      let polygons = waterDomainCache.get(domain);
      if (!polygons) {
        polygons = domain.waterBodies.flatMap((body: any) => (body.geometry.type === "Polygon" ? [body.geometry.coordinates] : body.geometry.coordinates).map((rings: any) => ({
          body,
          rings,
          west: M.min(...rings[0].map((p: any) => p[0])),
          east: M.max(...rings[0].map((p: any) => p[0])),
          north: M.min(...rings[0].map((p: any) => p[1])),
          south: M.max(...rings[0].map((p: any) => p[1]))
        })));
        waterDomainCache.set(domain, polygons);
      }
      const inside = (ring: any) => {
        let yes = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[j], b = ring[i], x = point.column, y = point.row;
          if ((x - a[0]) * (b[1] - a[1]) === (y - a[1]) * (b[0] - a[0]) && x >= M.min(a[0], b[0]) && x <= M.max(a[0], b[0]) && y >= M.min(a[1], b[1]) && y <= M.max(a[1], b[1])) {
            const frame = a[0] === b[0] && (x === domain.bounds.west || x === domain.bounds.east) || a[1] === b[1] && (y === domain.bounds.north || y === domain.bounds.south);
            return frame && sample(domain.shorelineClearanceNativeCells, domain.rows, domain.columns, domain.bounds, y, x) < 0;
          }
          if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) yes = !yes;
        }
        return yes;
      };
      return polygons.find((p: any) => point.column >= p.west && point.column <= p.east && point.row >= p.north && point.row <= p.south && inside(p.rings[0]) && !p.rings.slice(1).some(inside))?.body || null;
    }
    function baseDry(surface: any, point: any) {
      return !waterBodyAt(surface.waterDomain, point);
    }
    function waterOverlaps(surface: any, points: any) {
      const domain = surface.waterDomain;
      if (!domain.waterBodies.length) return false;
      if (!waterDomainCache.has(domain)) waterBodyAt(domain, points[0]);
      const box = polygonBounds(points), ring = points.map((p: any) => [p.column, p.row]);
      ring.push(ring[0]);
      return waterDomainCache.get(domain).some((p: any) => box.east > p.west && box.west < p.east && box.south > p.north && box.north < p.south && waterPolygonOverlap(p, box, ring));
    }
    // Exact shortcut: when no water edge comes near the footprint, the
    // footprint lies wholly inside or wholly outside that water polygon.
    function waterPolygonOverlap(p: any, box: any, ring: any) {
      if (!p.edgeIndex) {
        const size = M.max(p.east - p.west, p.south - p.north) / 64 || 1, bins = new Map();
        for (const r of p.rings) for (let i = 1; i < r.length; i++) {
          const a = r[i - 1], b = r[i], e = { west: M.min(a[0], b[0]), east: M.max(a[0], b[0]), north: M.min(a[1], b[1]), south: M.max(a[1], b[1]) };
          for (let y = M.floor((e.north - p.north) / size); y <= M.floor((e.south - p.north) / size); y++) for (let x = M.floor((e.west - p.west) / size); x <= M.floor((e.east - p.west) / size); x++) {
            const key = x + "," + y;
            if (!bins.has(key)) bins.set(key, []);
            bins.get(key).push(e);
          }
        }
        p.edgeIndex = { size, bins };
      }
      const { size, bins } = p.edgeIndex, pad = (box.east - box.west + box.south - box.north) * 0.01 + 1e-9;
      let near = false;
      for (let y = M.floor((box.north - pad - p.north) / size); y <= M.floor((box.south + pad - p.north) / size) && !near; y++) for (let x = M.floor((box.west - pad - p.west) / size); x <= M.floor((box.east + pad - p.west) / size) && !near; x++) {
        for (const e of bins.get(x + "," + y) || []) if (e.east >= box.west - pad && e.west <= box.east + pad && e.south >= box.north - pad && e.north <= box.south + pad) { near = true; break; }
      }
      if (near) return import_polygon_clipping.default.intersection([ring], p.rings).length > 0;
      const cx = (box.west + box.east) / 2, cy = (box.north + box.south) / 2, inside = (r: any) => {
        let hit = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const [xi, yi] = r[i], [xj, yj] = r[j];
          if (yi > cy !== yj > cy && cx < (xj - xi) * (cy - yi) / (yj - yi) + xi) hit = !hit;
        }
        return hit;
      };
      return inside(p.rings[0]) && !p.rings.slice(1).some(inside);
    }
    function shorelineClearanceAt(surface: any, point: any) {
      const d = surface.waterDomain, v = sample(d.shorelineClearanceNativeCells, d.rows, d.columns, d.bounds, point.row, point.column);
      return baseDry(surface, point) ? M.abs(v) : -M.abs(v);
    }
    function isDry(surface: any, point: any) {
      return baseDry(surface, point) && (!surface.lakeDepths || elevationAt(surface, point, surface.lakeDepths) < 0);
    }
    const meshShoreClearance = /* @__PURE__ */ new WeakMap();
    function* surfaceTriangles(surface: any, box = surface.bounds) {
      const b = surface.bounds, n = surface.columns, m = surface.rows, dx = (b.east - b.west) / (n - 1), dy = (b.south - b.north) / (m - 1), x0 = clamp(M.floor((box.west - b.west) / dx), 0, n - 2), x1 = clamp(M.floor((box.east - b.west) / dx), 0, n - 2), y0 = clamp(M.floor((box.north - b.north) / dy), 0, m - 2), y1 = clamp(M.floor((box.south - b.north) / dy), 0, m - 2);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const field = surface.lakeTerrain?.find((f: any) => x >= f.nativeBounds.west && x < f.nativeBounds.east && y >= f.nativeBounds.north && y < f.nativeBounds.south), grid = field || surface, s = field ? field.subdivisions : 1, firstX = field ? (x - field.nativeBounds.west) * s : x, firstY = field ? (y - field.nativeBounds.north) * s : y, gx = (grid.bounds.east - grid.bounds.west) / (grid.columns - 1), gy = (grid.bounds.south - grid.bounds.north) / (grid.rows - 1), at = (i: any) => {
          const point = { column: grid.bounds.west + i % grid.columns * gx, row: grid.bounds.north + M.floor(i / grid.columns) * gy };
          let cached = meshShoreClearance.get(grid);
          if (!cached) {
            cached = new Float64Array(grid.rows * grid.columns).fill(NaN);
            meshShoreClearance.set(grid, cached);
          }
          if (Number.isNaN(cached[i])) cached[i] = shorelineClearanceAt(surface, point);
          return { ...point, height: grid.elevationMetres[i], clearance: cached[i], depth: field ? elevationAt(surface, point, surface.lakeDepths) : surface.lakeDepths?.[i] ?? -1e3 };
        };
        const startX = M.max(firstX, M.floor((box.west - grid.bounds.west) / gx)), endX = M.min(firstX + s - 1, M.floor((box.east - grid.bounds.west) / gx)), startY = M.max(firstY, M.floor((box.north - grid.bounds.north) / gy)), endY = M.min(firstY + s - 1, M.floor((box.south - grid.bounds.north) / gy));
        for (let row = startY; row <= endY; row++) for (let column = startX; column <= endX; column++) {
          const i = row * grid.columns + column;
          yield [i, i + 1, i + grid.columns + 1].map(at);
          yield [i, i + grid.columns + 1, i + grid.columns].map(at);
        }
      }
    }
    function generate(recipe: any, context: any, { seed }: any = {}) {
      if (!context || context.schema !== "city-site-context-v2" || !Number.isSafeInteger(seed)) {
        throw new TypeError("City terrain needs its saved metre context and a generation seed");
      }
      const count = context.rows * context.columns;
      if (!Array.isArray(context.elevationMetres) || context.elevationMetres.length !== count || !context.elevationMetres.every(Number.isFinite) || !Array.isArray(context.water) || context.water.length !== count || !Array.isArray(context.shorelineClearanceNativeCells) || context.shorelineClearanceNativeCells.length !== count || !context.shorelineClearanceNativeCells.every(Number.isFinite) || !Array.isArray(context.waterBodies)) {
        throw new TypeError("Invalid saved city terrain samples");
      }
      seed >>>= 0;
      const character = window.WorldAtlasCityCharacter.profile(recipe);
      if (character.settlementRadiusKm) {
        const ratio = character.settlementRadiusKm / recipe.urban.radiusKm;
        recipe = { ...recipe, urban: {
          ...recipe.urban,
          radiusKm: character.settlementRadiusKm,
          radiusRows: recipe.urban.radiusRows * ratio,
          radiusColumns: recipe.urban.radiusColumns * ratio,
          coreZones: (recipe.urban.coreZones || []).map((zone: any) => ({
            ...zone,
            row: recipe.location.row + (zone.row - recipe.location.row) * ratio,
            column: recipe.location.column + (zone.column - recipe.location.column) * ratio,
            radiusKm: zone.radiusKm * ratio
          })),
          streetWidthsMetres: character.small ? {
            arterial: M.min(4.5, recipe.urban.streetWidthsMetres?.arterial || 4.5),
            collector: M.min(3, recipe.urban.streetWidthsMetres?.collector || 3),
            local: M.min(1.8, recipe.urban.streetWidthsMetres?.local || 1.8)
          } : recipe.urban.streetWidthsMetres
        } };
      }
      recipe = { ...recipe, seed };
      const SIZE = recipe.harbor || context.source.kind === "river" && context.source.referenceWidthMetres >= 18 || context.radiusKm / M.max(0.15, recipe.urban.radiusKm) > 10 ? 129 : 65;
      const bounds = { ...context.bounds }, metric = context.gridCellKilometres;
      const waterDomain = {
        bounds,
        rows: context.rows,
        columns: context.columns,
        shorelineClearanceNativeCells: context.shorelineClearanceNativeCells,
        waterBodies: context.waterBodies
      };
      const center = recipe.location, radiusKm = context.radiusKm;
      let cityRadius = recipe.urban.radiusKm;
      let form = landform(recipe, context);
      const widthKm = (bounds.east - bounds.west) * metric.column;
      const heightKm = (bounds.south - bounds.north) * metric.row;
      const stepKm = M.max(widthKm, heightKm) / (SIZE - 1);
      const elevation = [], parent = [], land = [], coordinates: any = [];
      const phase = random(seed, 17) * M.PI * 2;
      const parentRange = M.max(...context.elevationMetres) - M.min(...context.elevationMetres);
      const amplitude = clamp(8 + parentRange * 0.12, 8, 90);
      for (let row = 0; row < SIZE; row++) for (let column = 0; column < SIZE; column++) {
        const u = column / (SIZE - 1), v = row / (SIZE - 1);
        const point = { row: bounds.north + v * (bounds.south - bounds.north), column: bounds.west + u * (bounds.east - bounds.west) };
        const original = sample(context.elevationMetres, context.rows, context.columns, bounds, point.row, point.column);
        const dry = baseDry({ waterDomain }, point);
        const envelope = M.sin(M.PI * u) ** 2 * M.sin(M.PI * v) ** 2;
        let detail = amplitude * envelope * (M.sin(u * 7.2 + phase) * M.cos(v * 5.4 - phase) * 0.65 + M.sin(u * 13.1 + v * 9.5 + phase * 2) * 0.22 + M.sin(u * 26.3 - phase) * M.cos(v * 22.7 + phase) * 0.09 + M.sin(u * 42.4 + v * 33.5 - phase) * 0.04);
        const x = (point.column - center.column) * metric.column, y = (point.row - center.row) * metric.row, across = -M.sin(form.axisRadians) * x + M.cos(form.axisRadians) * y;
        if (form.kind === "valley") detail += envelope * M.min(90, parentRange * 0.22) * (1 - M.exp(-((across / M.max(0.25, cityRadius * 0.38)) ** 2)));
        if (form.kind === "ridge") detail += envelope * M.min(60, parentRange * 0.12) * M.exp(-((across / M.max(0.3, cityRadius * 0.42)) ** 2));
        const clearance = sample(context.shorelineClearanceNativeCells, context.rows, context.columns, bounds, point.row, point.column) * M.min(metric.row, metric.column) * 1e3;
        elevation.push(dry ? original + detail * M.min(1, M.abs(clearance) / 35) : original);
        parent.push(original);
        land.push(dry);
        coordinates.push(point);
      }
      if (!land.some(Boolean)) throw new RangeError("\u5DF2\u4FDD\u5B58\u7684\u57CE\u5E02\u8303\u56F4\u6CA1\u6709\u53EF\u7528\u9646\u5730\uFF0C\u8BF7\u6838\u5BF9\u771F\u5B9E\u57CE\u5E02\u951A\u70B9\u4E0E\u6C34\u57DF\u8303\u56F4");
      const coastal = { refined: false, setting: recipe.harbor?.setting || "open-coast", islands: [] };
      const source = context.source;
      const groundwater = source.kind === "groundwater";
      const riverMode = !groundwater && recipe.siteType === "river-city" && recipe.population?.estimate >= 3e3 && ["plain", "hills", "valley"].includes(form.kind) && random(seed, 403) > 0.32 ? "through" : "edge";
      const channels = [], confluences = [];
      let lakes: any = [], lakeTerrain = [], waterMask = new Array(SIZE * SIZE).fill(0), lakeDepths = new Array(SIZE * SIZE).fill(-1e3);
      // 星球推演：周边输入带有世界真实河道时，直接用它们（位置、走向、按流量的宽度、河口），不再合成单条细河
      const worldRivers = Array.isArray(context.rivers) ? context.rivers.filter((r: any) => r.points && r.points.length >= 2) : [];
      if (worldRivers.length) {
        const terrainW = { rows: SIZE, columns: SIZE, bounds, elevationMetres: elevation, waterDomain };
        for (const r of worldRivers) {
          const pts = r.points.map((p: any) => ({ column: p.column, row: p.row, widthMetres: p.widthMetres }));
          let previous = Infinity;
          for (const p of pts) { const z = elevationAt(terrainW, p); p.elevationMetres = M.min(z - M.min(4, M.abs(z) * 0.12), previous); previous = p.elevationMetres; }
          if (r.mouth) pts[pts.length - 1].mouthHeadMetres = M.min(0, pts[pts.length - 1].elevationMetres);
          channels.push({ points: pts, widthMetres: M.max(...pts.map((p: any) => p.widthMetres)), kind: r.maxWidthMetres > 25 ? "river" : "stream", widthModel: "world-discharge", mouth: !!r.mouth });
        }
      }
      if (!groundwater && !worldRivers.length) {
        let dx = (source.location.column - center.column) * metric.column;
        let dy = (source.location.row - center.row) * metric.row;
        if (M.hypot(dx, dy) < 1e-3) {
          dx = sample(elevation, SIZE, SIZE, bounds, center.row, bounds.west) - sample(elevation, SIZE, SIZE, bounds, center.row, bounds.east);
          dy = sample(elevation, SIZE, SIZE, bounds, bounds.north, center.column) - sample(elevation, SIZE, SIZE, bounds, bounds.south, center.column);
        }
        const length2 = M.hypot(dx, dy) || 1;
        if (M.hypot(dx, dy) < 1e-3) {
          dx = M.cos(phase);
          dy = M.sin(phase);
        } else {
          dx /= length2;
          dy /= length2;
        }
        if (form.kind === "valley") {
          dx = M.cos(form.axisRadians);
          dy = M.sin(form.axisRadians);
        }
        const extent = M.hypot(widthKm, heightKm);
        const roadSide = (recipe.transport.corridors || []).filter((route: any) => route.kind === "road").reduce((sum: any, route: any) => sum + route.points.reduce((total: any, p: any) => total + (p.column - center.column) * metric.column * dy - (p.row - center.row) * metric.row * dx, 0), 0);
        const bank = roadSide > 0 ? -1 : 1;
        const terrain = { rows: SIZE, columns: SIZE, bounds, elevationMetres: elevation, waterDomain };
        const points = riverCourse(terrain, metric, center, {
          dx,
          dy,
          extent,
          stepKm,
          cityRadius,
          form,
          riverMode,
          bank,
          harbor: recipe.harbor,
          referenceWidthMetres: source.referenceWidthMetres || 0.5 * M.sqrt(radiusKm * radiusKm * 0.6),
          phase
        });
        const runs = landRuns(points, terrain, metric, stepKm);
        for (let run of runs) {
          if (Number.isFinite(run[0].mouthHeadMetres) && Number.isFinite(run.at(-1).mouthHeadMetres)) {
            const summit = run.reduce((best: any, p: any, i: any) => p.elevationMetres > run[best].elevationMetres ? i : best, 0);
            const left = run.slice(0, summit + 1).reverse(), right = run.slice(summit);
            run = distanceToLine(center, left, metric).distance < distanceToLine(center, right, metric).distance ? left : right;
          } else if (run[0].elevationMetres < run.at(-1).elevationMetres) run.reverse();
          if (run.length < 2) continue;
          let previous = Infinity;
          const reference = M.max(2, source.referenceWidthMetres || 0.5 * M.sqrt(radiusKm * radiusKm * 0.6));
          for (let i = 0; i < run.length; i++) {
            const p = run[i], t = i / (run.length - 1), z = elevationAt(terrain, p), ahead = run[M.min(run.length - 1, i + 1)], behind = run[M.max(0, i - 1)], reach = M.hypot((ahead.column - behind.column) * metric.column, (ahead.row - behind.row) * metric.row), grade = M.abs(ahead.elevationMetres - behind.elevationMetres) / M.max(1, reach * 1e3), confinement = clamp(1 - grade * 2.5, 0.55, 1.12), mouth = Number.isFinite(run.at(-1).mouthHeadMetres) ? 1 + M.exp(-(((1 - t) / 0.1) ** 2)) * 0.6 : 1;
            p.widthMetres = reference * (0.8 + 0.24 * t) * confinement * mouth * (1 + 0.1 * M.sin(t * 12 + phase) + 0.035 * M.sin(t * 29 - phase));
            p.elevationMetres = Number.isFinite(p.mouthHeadMetres) ? p.mouthHeadMetres : M.min(z - M.min(4, M.abs(z) * 0.12), previous);
            previous = p.elevationMetres;
          }
          channels.push({
            points: run,
            widthMetres: M.max(...run.map((p: any) => p.widthMetres)),
            kind: source.kind === "river" ? "river" : "stream",
            widthModel: "catchment-reference-with-local-confinement",
            mouth: Number.isFinite(run.at(-1).mouthHeadMetres)
          });
        }
        if (source.kind === "river" && recipe.population?.estimate >= 3e3 && random(seed, 2318) > 0.42) {
          const junction = tributary(channels, elevation, SIZE, bounds, metric, center, cityRadius, seed, waterDomain);
          if (junction) confluences.push(junction);
        }
        const reservoirs = basinLakes(elevation, SIZE, bounds, metric, channels, center, cityRadius, waterDomain), reservoirSurface = { rows: SIZE, columns: SIZE, bounds, elevationMetres: elevation, waterDomain, lakeDepths: reservoirs.lakeDepths, lakeTerrain: reservoirs.lakeTerrain };
        for (const channel of channels) {
          for (const lake of reservoirs.lakes) for (const p of channel.points) if (elevationAt(reservoirSurface, p, reservoirs.lakeDepths) > 0 && M.hypot((p.column - lake.anchor.column) * metric.column, (p.row - lake.anchor.row) * metric.row) < M.sqrt(lake.areaKm2) * 2)
            p.elevationMetres = M.max(p.elevationMetres, lake.spillElevationMetres);
          for (let i = channel.points.length - 2; i >= 0; i--) channel.points[i].elevationMetres = M.max(channel.points[i].elevationMetres, channel.points[i + 1].elevationMetres);
        }
        const drainage = channels.flatMap((ch) => ch.points);
        const valleyWidthKm = M.max(0.09, cityRadius * 0.18);
        for (let index = 0; index < elevation.length; index++) {
          if (!land[index] || waterMask[index] || !drainage.length) continue;
          const point = coordinates[index], near = channels.map((ch) => distanceToLine(point, ch.points, metric)).reduce((a, b) => a.distance < b.distance ? a : b);
          const u = (point.column - bounds.west) / (bounds.east - bounds.west), v = (point.row - bounds.north) / (bounds.south - bounds.north);
          const envelope = M.sin(M.PI * u) ** 2 * M.sin(M.PI * v) ** 2;
          const valley = M.exp(-((near.distance / valleyWidthKm) ** 2)) * M.min(1, envelope * 4);
          elevation[index] = elevation[index] - M.max(0, elevation[index] - near.elevation) * valley;
        }
        terrain.elevationMetres = elevation.map((z) => M.round(z * 100) / 100);
        const clipped = channels.flatMap((ch, sourceIndex) => landRuns(ch.points, terrain, metric, stepKm).map((run: any) => ({ sourceIndex, channel: { ...ch, points: run, mouth: Number.isFinite(run.at(-1).mouthHeadMetres) } }))), bindings = [];
        for (const junction of confluences) {
          const tributaryChannel = clipped.findIndex((part) => part.sourceIndex === junction.tributaryChannel && M.hypot(
            (part.channel.points.at(-1).column - junction.anchor.column) * metric.column,
            (part.channel.points.at(-1).row - junction.anchor.row) * metric.row
          ) < 1e-6);
          if (tributaryChannel < 0) continue;
          const anchor = clipped[tributaryChannel].channel.points.at(-1), mainChannel = clipped.findIndex((part) => part.sourceIndex === junction.mainChannel && distanceToLine(anchor, part.channel.points, metric).distance < 1e-6);
          if (mainChannel >= 0) bindings.push({ anchor: { ...anchor }, mainChannel, tributaryChannel });
        }
        channels.splice(0, channels.length, ...clipped.map((part) => part.channel));
        confluences.splice(0, confluences.length, ...bindings);
        ({ lakes, waterMask, lakeDepths, lakeTerrain } = basinLakes(terrain.elevationMetres, SIZE, bounds, metric, channels, center, cityRadius, waterDomain));
      }
      const buildable = [], slopes = [], roadBuildable = [];
      for (let row = 0; row < SIZE; row++) for (let column = 0; column < SIZE; column++) {
        const index = row * SIZE + column;
        const gradientX = (elevation[row * SIZE + M.min(SIZE - 1, column + 1)] - elevation[row * SIZE + M.max(0, column - 1)]) / (widthKm / (SIZE - 1) * 2e3);
        const gradientY = (elevation[M.min(SIZE - 1, row + 1) * SIZE + column] - elevation[M.max(0, row - 1) * SIZE + column]) / (heightKm / (SIZE - 1) * 2e3);
        const slope = M.hypot(gradientX, gradientY);
        const floodplain = channels.some((channel) => {
          const near: any = distanceToLine(coordinates[index], channel.points, metric);
          return near.distance < M.max(near.widthMetres / 1e3 * 1.5, stepKm * 0.72);
        });
        land[index] = land[index] && !waterMask[index];
        slopes.push(slope);
        buildable.push(Number(land[index] && slope < 0.2 && !floodplain));
        roadBuildable.push(Number(land[index] && slope < 0.65));
      }
      const surface = { rows: SIZE, columns: SIZE, bounds, waterDomain, elevationMetres: elevation.map((value) => M.round(value * 100) / 100), slopes, buildable, roadBuildable, waterMask, lakeDepths, lakeTerrain };
      form = settlementLandform(form, surface, recipe, metric);
      if (channels.length && ["hillside", "valley", "ridge"].includes(form.kind)) {
        const ch = channels.reduce((a2, b) => a2.points.length > b.points.length ? a2 : b), a = ch.points[0], z = ch.points.at(-1);
        form.kind = "valley";
        form.axisRadians = M.atan2((z.row - a.row) * metric.row, (z.column - a.column) * metric.column);
        form.crossScale = 0.27;
        form.alongScale = 1.75;
        form.label = "\u6CBF\u6CB3\u8C37\u4E0E\u6CB3\u5CB8\u53F0\u5730";
      } else if (channels.length && !recipe.harbor && !["fortress", "pass", "oasis"].includes(recipe.siteType)) {
        const ch = channels.reduce((a2, b) => a2.points.length > b.points.length ? a2 : b), a = ch.points[0], z = ch.points.at(-1);
        form.axisRadians = M.atan2((z.row - a.row) * metric.row, (z.column - a.column) * metric.column);
        form.label = "\u6CB3\u5CB8" + (form.kind === "plain" ? "\u5E73\u539F" : "\u7F13\u5761\u53F0\u5730");
      }
      let settlementCapacity = null;
      if (!character.mobile && recipe.citySettings?.streetPattern !== "grid" && character.settlementRadiusKm) {
        settlementCapacity = inhabitedExtent(recipe, surface, channels, form, metric, character);
        if (settlementCapacity.radiusKm !== cityRadius) {
          const ratio = settlementCapacity.radiusKm / cityRadius;
          recipe = { ...recipe, urban: {
            ...recipe.urban,
            radiusKm: settlementCapacity.radiusKm,
            radiusRows: recipe.urban.radiusRows * ratio,
            radiusColumns: recipe.urban.radiusColumns * ratio,
            coreZones: (recipe.urban.coreZones || []).map((zone: any) => ({
              ...zone,
              row: center.row + (zone.row - center.row) * ratio,
              column: center.column + (zone.column - center.column) * ratio,
              radiusKm: zone.radiusKm * ratio
            }))
          } };
          cityRadius = settlementCapacity.radiusKm;
        }
      }
      if (recipe.harbor) {
        const saved = recipe.harbor, n = saved.outward, at = (d: any) => ({ column: saved.shore.column + n.x * d / metric.column, row: saved.shore.row + n.y * d / metric.row }), z = (d: any) => isDry(surface, at(d));
        let low = -M.max(0.6, stepKm * 2, saved.distanceKm * 0.8), high = M.max(0.6, stepKm * 2);
        if (z(low) && !z(high)) {
          for (let k = 0; k < 24; k++) {
            const mid = (low + high) / 2;
            if (z(mid)) low = mid;
            else high = mid;
          }
          const shift = (low + high) / 2, shore = at(shift);
          let outward = n, closest = Infinity;
          if (saved.kind === "sea") for (const body of surface.waterDomain.waterBodies) {
            if (body.kind !== "sea") continue;
            const polygons = body.geometry.type === "Polygon" ? [body.geometry.coordinates] : body.geometry.coordinates;
            for (const rings of polygons) for (const ring of rings) for (let i = 1; i < ring.length; i++) {
              const a = ring[i - 1], b = ring[i], dx = (b[0] - a[0]) * metric.column, dy = (b[1] - a[1]) * metric.row, length2 = M.hypot(dx, dy);
              if (length2 < 1e-10) continue;
              const x = (shore.column - a[0]) * metric.column, y = (shore.row - a[1]) * metric.row, u = clamp((x * dx + y * dy) / (length2 * length2), 0, 1), distance = M.hypot(x - dx * u, y - dy * u);
              if (distance >= closest) continue;
              const probe = {
                column: a[0] + dx * u / metric.column - dy / length2 * 1e-3 / metric.column,
                row: a[1] + dy * u / metric.row + dx / length2 * 1e-3 / metric.row
              };
              closest = distance;
              const sign = baseDry(surface, probe) ? -1 : 1;
              outward = { x: -dy / length2 * sign, y: dx / length2 * sign };
            }
          }
          const fromShore = (d: any) => ({ column: shore.column + outward.x * d / metric.column, row: shore.row + outward.y * d / metric.row }), landPoint = fromShore(-0.07), seaPoint = fromShore(0.12), harbor = {
            ...saved,
            shore,
            outward,
            landPoint,
            seaPoint,
            setting: coastal.setting,
            access: [center, landPoint]
          };
          if (saved.sailing?.length) {
            const a = seaPoint, z2 = saved.sailing[0], wet = Array.from({ length: 33 }, (_, i) => interpolate(a, z2, i / 32)).every((p) => !isDry(surface, p));
            harbor.sailing = wet ? [seaPoint, ...saved.sailing] : [];
          }
          recipe = { ...recipe, harbor, transport: { ...recipe.transport, corridors: recipe.transport.corridors.map((route: any) => route.id === recipe.id + "-harbor-access" ? { ...route, points: harbor.access } : route) } };
        }
      }
      if (!recipe.harbor && source.kind === "river" && recipe.population?.estimate >= 3e3) {
        const harbor = inlandHarbor(recipe, surface, channels, confluences, metric);
        if (harbor) recipe = { ...recipe, harbor, transport: { ...recipe.transport, corridors: [
          ...recipe.transport.corridors,
          { id: recipe.id + "-harbor-access", kind: "road", points: harbor.access }
        ] } };
      }
      if (recipe.harbor) {
        const h = recipe.harbor, n = h.outward, t = { x: -n.y, y: n.x }, factor = clamp(M.sqrt(recipe.population.estimate / 22e3), 0.34, 1.8), capacity = M.max(1, M.min(7, M.round(M.sqrt(recipe.population.estimate / 1600)))), span = recipe.population.estimate < 1800 ? 0.1 : 0.22 + capacity * 0.016, at = (x: any, y: any) => ({ column: h.shore.column + (t.x * x + n.x * y) * factor / metric.column, row: h.shore.row + (t.y * x + n.y * y) * factor / metric.row });
        const half = span + 0.05;
        let landward = -0.08, seaward = 0.012;
        if (h.kind === "sea") for (let i = 0; i <= 16; i++) {
          const x = (i / 8 - 1) * half, reach = M.max(0.3, half * 2);
          let low = -reach, high = reach;
          if (!isDry(surface, at(x, low)) || isDry(surface, at(x, high))) continue;
          for (let k = 0; k < 22; k++) {
            const y = (low + high) / 2;
            if (isDry(surface, at(x, y))) low = y;
            else high = y;
          }
          landward = M.min(landward, low - 0.08);
          seaward = M.max(seaward, high + 0.012);
        }
        recipe = { ...recipe, harbor: {
          ...h,
          berthLayout: { scale: factor, capacity, span },
          reservedLand: [[-half, landward], [-half, seaward], [half, seaward], [half, landward]].map(([x, y]) => at(x, y))
        } };
      }
      const relief = contourPaths(elevation, land, surface);
      const waterSource = groundwater ? { kind: "groundwater", label: recipe.siteType === "oasis" ? "\u7EFF\u6D32\u4E95\u6CC9" : "\u5C71\u6CC9\u4E0E\u4E95\u6C34", location: { ...center } } : {
        kind: source.kind === "lake" ? "lake" : source.kind === "river" ? "tributary" : "spring-fed-stream",
        label: source.kind === "lake" ? "\u6E56\u6CCA\u4E0E\u6EAA\u6D41\u4F9B\u6C34" : source.kind === "river" ? "\u6CB3\u8C37\u652F\u6D41\u4F9B\u6C34" : "\u5C71\u6CC9\u6EAA\u6D41\u4F9B\u6C34",
        location: channels.length ? channels[0].points[M.floor(channels[0].points.length / 2)] : { ...center }
      };
      if (riverMode === "through" && channels.length) {
        const line = channels[0].points, a = line[0], b = line.at(-1), dx = (b.column - a.column) * metric.column, dy = (b.row - a.row) * metric.row, len = M.hypot(dx, dy);
        if (len > 1e-8) {
          const across = { x: -dy / len, y: dx / len };
          const points = [-1, 1].map((sign) => ({
            column: center.column + across.x * cityRadius * 1.4 * sign / metric.column,
            row: center.row + across.y * cityRadius * 1.4 * sign / metric.row
          }));
          recipe = { ...recipe, transport: { ...recipe.transport, corridors: [...recipe.transport.corridors, { id: "urban-river-spine", kind: "road", points }] } };
        }
      }
      const bridges = crossings(recipe, surface, context, channels);
      let streetPlan = window.WorldAtlasCities.streetNetwork({
        ...recipe,
        localSite: { schema: "city-local-site-v1", form, riverMode, surface, channels, bridges, settlementCapacity }
      });
      if (settlementCapacity) {
        type PlanPoint = { column: number; row: number };
        const cross = (a: PlanPoint, b: PlanPoint): number =>
          (a.column - center.column) * metric.column * (b.row - center.row) * metric.row -
          (b.column - center.column) * metric.column * (a.row - center.row) * metric.row;
        const area = (plan: { wallSpans: [PlanPoint, PlanPoint][]; districts: PlanPoint[][] }): number =>
          plan.wallSpans.length
            ? M.abs(plan.wallSpans.reduce((sum, [a, b]) => sum + cross(a, b), 0)) / 2
            : plan.districts.reduce((sum, polygon) => sum + M.abs(polygon.reduce(
              (value, p, i) => value + cross(p, polygon[(i + 1) % polygon.length]), 0
            )) / 2, 0);
        for (let attempt = 0; attempt < 2; attempt++) {
          const usable = area(streetPlan);
          if (usable >= settlementCapacity.requiredAreaKm2 - 1e-9 || cityRadius >= settlementCapacity.maximumRadiusKm) break;
          const fitted = M.min(settlementCapacity.maximumRadiusKm, usable > 0 ? cityRadius * M.sqrt(settlementCapacity.requiredAreaKm2 / usable) : settlementCapacity.maximumRadiusKm), ratio = fitted / cityRadius;
          recipe = { ...recipe, urban: {
            ...recipe.urban,
            radiusKm: fitted,
            radiusRows: recipe.urban.radiusRows * ratio,
            radiusColumns: recipe.urban.radiusColumns * ratio,
            coreZones: (recipe.urban.coreZones || []).map((zone: any) => ({
              ...zone,
              row: center.row + (zone.row - center.row) * ratio,
              column: center.column + (zone.column - center.column) * ratio,
              radiusKm: zone.radiusKm * ratio
            }))
          } };
          cityRadius = fitted;
          streetPlan = window.WorldAtlasCities.streetNetwork({
            ...recipe,
            localSite: { schema: "city-local-site-v1", form, riverMode, surface, channels, bridges, settlementCapacity }
          });
        }
        const usableAreaKm2 = area(streetPlan);
        settlementCapacity = {
          ...settlementCapacity,
          radiusKm: cityRadius,
          estimatedUsableAreaKm2: settlementCapacity.usableAreaKm2,
          usableAreaKm2,
          capacityAtTargetDensity: M.floor(usableAreaKm2 * settlementCapacity.inhabitedDensityPeoplePerKm2 + 1e-6),
          limited: usableAreaKm2 < settlementCapacity.requiredAreaKm2 - 1e-9
        };
      }
      const network = ruralNetwork(recipe, surface, slopes, channels, metric, seed, bridges, streetPlan, form), ruralRoads = network.ruralRoads;
      const approaches = [...network.corridors, ...ruralRoads].filter((route) => route.kind === "road");
      const usedGates = new Set(streetPlan.gates.filter((gate: any) => gate.layer === "inner" || approaches.some((route) => distanceToLine(gate.center, route.points, metric).distance <= gate.widthKm)).map((gate: any) => gate.id));
      streetPlan.gates = streetPlan.gates.filter((gate: any) => usedGates.has(gate.id));
      streetPlan.gateStreets = streetPlan.gateStreets.filter((street: any) => usedGates.has(street.id));
      recipe = { ...recipe, transport: { ...recipe.transport, corridors: network.corridors } };
      if (recipe.harbor) {
        const route = network.corridors.find((r) => (r.sourceId || r.id) === recipe.id + "-harbor-access");
        recipe = { ...recipe, harbor: { ...recipe.harbor, access: route?.points || [] } };
      }
      const roadRecipe = { ...recipe, localSite: {
        form,
        ruralSettlements: network.ruralSettlements,
        railwayStations: network.railwayStations,
        urbanEnclosures: character.small && recipe.citySettings?.streetPattern !== "grid" ? [] : streetPlan.enclosures,
        domesticLanes: streetPlan.streets.filter((street: any) => street.village)
      }, transport: { ...recipe.transport, corridors: [...network.corridors, ...ruralRoads] } };
      const farmland = network.farmland;
      const localSite: any = {
        schema: "city-local-site-v1",
        bounds,
        radiusKm,
        form,
        riverMode,
        ...relief,
        coastal,
        channels,
        lakes,
        confluences,
        waterSource,
        surface,
        ...settlementCapacity ? { settlementCapacity } : {},
        gateStreets: streetPlan.gateStreets,
        gates: streetPlan.gates,
        enclosures: streetPlan.enclosures,
        wallSpans: streetPlan.wallSpans,
        innerEnclosures: streetPlan.innerEnclosures,
        innerWallSpans: streetPlan.innerWallSpans,
        reservedCompounds: streetPlan.reservedCompounds,
        latitudeDegrees: context.latitudeDegrees,
        railwayStations: network.railwayStations,
        railwayStatus: network.railwayStatus,
        farmland,
        ruralRoads,
        ruralSettlements: network.ruralSettlements,
        bridges,
        ...landscape(roadRecipe, surface, slopes, coordinates, land, seed, farmland, channels),
        model: { kind: "generated-local-refinement", parent: "saved-world-metre-terrain", boundaryBlended: true, coastlinePreserved: !coastal.refined }
      };
      localSite.annotations = geographicNames(recipe, context, localSite, metric);
      return { ...recipe, seed, localSite };
    }
    function interpolate(a: any, b: any, t: any): any {
      return {
        row: a.row + (b.row - a.row) * t,
        column: a.column + (b.column - a.column) * t,
        elevationMetres: (a.elevationMetres || 0) + (b.elevationMetres - a.elevationMetres || 0) * t,
        widthMetres: (a.widthMetres || 0) + ((b.widthMetres || 0) - (a.widthMetres || 0)) * t
      };
    }
    function inhabitedExtent(recipe: any, surface: any, channels: any, form: any, metric: any, character: any) {
      const planning = window.WorldAtlasCityCharacter.profile({ ...recipe, localSite: { ...recipe.localSite, form } });
      const c = recipe.location, cos = M.cos(form.axisRadians), sin = M.sin(form.axisRadians), samples: any = [], household = character.small && !character.mobile && recipe.citySettings?.streetPattern !== "grid", rectangular = planning.rectangular, envelope = household || planning.regular ? 1 : 0.78, along = form.alongScale * envelope, across = form.crossScale * envelope, areaScale = (rectangular ? 4 : M.PI) * along * across, xReach = M.abs(cos) * form.alongScale + M.abs(sin) * form.crossScale, yReach = M.abs(sin) * form.alongScale + M.abs(cos) * form.crossScale, maximum = M.min(
        (c.column - surface.bounds.west) * metric.column / xReach,
        (surface.bounds.east - c.column) * metric.column / xReach,
        (c.row - surface.bounds.north) * metric.row / yReach,
        (surface.bounds.south - c.row) * metric.row / yReach
      ), minimum = M.min(recipe.urban.radiusKm, maximum), inhabitedDensityPeoplePerKm2 = household ? 5e3 : character.eraPlan?.industrial ? 17e3 : character.inhabitedDensity || 1e4, required = recipe.population.estimate / inhabitedDensityPeoplePerKm2;
      for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
        const u = (x + 0.5) / 24 - 1, v = (y + 0.5) / 24 - 1;
        if (rectangular || u * u + v * v <= 1) samples.push([u * along, v * across]);
      }
      const available: any = (radius: any) => areaScale * radius * radius * samples.filter(([x, y]: any) => {
        const p = { column: c.column + (cos * x - sin * y) * radius / metric.column, row: c.row + (sin * x + cos * y) * radius / metric.row };
        return isDry(surface, p) && sample(surface.slopes, surface.rows, surface.columns, surface.bounds, p.row, p.column) < 0.2 && !channels.some((channel: any) => {
          const near = distanceToLine(p, channel.points, metric);
          return near.distance < near.widthMetres / 2e3 + 3e-3;
        });
      }).length / samples.length;
      let fitted = minimum;
      if (available(minimum) < required) {
        if (available(maximum) < required) fitted = maximum;
        else {
          let low = minimum, high = maximum;
          for (let i = 0; i < 8; i++) {
            const mid = (low + high) / 2;
            if (available(mid) < required) low = mid;
            else high = mid;
          }
          fitted = high;
        }
      }
      const usableAreaKm2 = available(fitted);
      return {
        radiusKm: fitted,
        requiredAreaKm2: required,
        usableAreaKm2,
        maximumRadiusKm: maximum,
        inhabitedDensityPeoplePerKm2,
        capacityAtTargetDensity: M.floor(usableAreaKm2 * inhabitedDensityPeoplePerKm2 + 1e-6),
        limited: usableAreaKm2 < required
      };
    }
    function inlandHarbor(recipe: any, surface: any, channels: any, confluences: any, metric: any) {
      const distance = (a: any, b: any) => M.hypot((a.column - b.column) * metric.column, (a.row - b.row) * metric.row), target = confluences[0]?.anchor || recipe.location;
      const candidates = channels.flatMap((channel: any) => channel.points.slice(1, -1).map((p: any, i: any) => ({ p, i: i + 1, channel }))).filter((c: any) => c.p.widthMetres >= 25).sort((a: any, b: any) => distance(a.p, target) - distance(b.p, target));
      for (const { p, i, channel } of candidates.slice(0, 24)) {
        if (distance(p, recipe.location) > recipe.urban.radiusKm * 1.7) continue;
        const a = channel.points[i - 1], z = channel.points[i + 1], dx = (z.column - a.column) * metric.column, dy = (z.row - a.row) * metric.row, len = M.hypot(dx, dy), half = p.widthMetres / 2e3;
        if (!len) continue;
        const bankSigns = [-1, 1].sort((first, last) => {
          const score = (sign: any) => distance({ column: p.column - dy / len * sign * (half + 0.035) / metric.column, row: p.row + dx / len * sign * (half + 0.035) / metric.row }, recipe.location);
          return score(first) - score(last);
        });
        for (const sign of bankSigns) {
          const outward = { x: dy / len * sign, y: -dx / len * sign }, at = (d: any) => ({ column: p.column - outward.x * d / metric.column, row: p.row - outward.y * d / metric.row }), shore = at(half), landPoint = at(half + 0.035), seaPoint = at(half * 0.25);
          if (!isDry(surface, landPoint) || channels.some((ch: any) => {
            const q = distanceToLine(landPoint, ch.points, metric);
            return q.distance < q.widthMetres / 2e3 + 0.015;
          })) continue;
          return {
            kind: "river",
            name: recipe.name.endsWith("\u57E0") ? recipe.name : recipe.name + "\u57E0",
            shore,
            landPoint,
            seaPoint,
            outward,
            setting: confluences.length ? "confluence" : "riverbank",
            shelter: 0.8,
            channelWidthMetres: p.widthMetres,
            distanceKm: distance(shore, recipe.location),
            access: [recipe.location, landPoint],
            sailing: []
          };
        }
      }
      return null;
    }
    function priorityQueue() {
      const heap: any = [];
      return { get length() {
        return heap.length;
      }, put(index: any, cost: any) {
        let i = heap.length;
        heap.push([index, cost]);
        while (i) {
          const p = i - 1 >> 1;
          if (heap[p][1] <= cost) break;
          heap[i] = heap[p];
          i = p;
        }
        heap[i] = [index, cost];
      }, take() {
        const first: any = heap[0], last: any = heap.pop();
        if (heap.length) {
          let i = 0;
          while (i * 2 + 1 < heap.length) {
            let j = i * 2 + 1;
            if (j + 1 < heap.length && heap[j + 1][1] < heap[j][1]) j++;
            if (heap[j][1] >= last[1]) break;
            heap[i] = heap[j];
            i = j;
          }
          heap[i] = last;
        }
        return first;
      } };
    }
    function basinLakes(elevation: any, n: any, bounds: any, metric: any, channels: any, center: any, radius: any, waterDomain: any) {
      const fill = new Float64Array(n * n).fill(Infinity), queue = priorityQueue(), visited = new Uint8Array(n * n), waterMask = new Array(n * n).fill(0), lakeDepths = new Array(n * n).fill(-1e3), lakes: any[] = [];
      const dx = (bounds.east - bounds.west) * metric.column / (n - 1), dy = (bounds.south - bounds.north) * metric.row / (n - 1), at = (i: any) => ({ column: bounds.west + i % n / (n - 1) * (bounds.east - bounds.west), row: bounds.north + M.floor(i / n) / (n - 1) * (bounds.south - bounds.north) });
      const dry = (i: any) => baseDry({ waterDomain }, at(i));
      for (let i = 0; i < n * n; i++) if (i % n === 0 || i % n === n - 1 || i < n || i >= n * (n - 1) || !dry(i)) {
        fill[i] = elevation[i];
        queue.put(i, fill[i]);
      }
      while (queue.length) {
        const [i, h] = queue.take();
        if (h !== fill[i]) continue;
        const x = i % n, y = M.floor(i / n);
        for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          if (x + sx < 0 || x + sx >= n || y + sy < 0 || y + sy >= n) continue;
          const j = i + sy * n + sx, next = M.max(h, elevation[j]);
          if (next < fill[j]) {
            fill[j] = next;
            queue.put(j, next);
          }
        }
      }
      const candidates = Array.from({ length: n * n }, (_, i) => i).filter((i) => fill[i] - elevation[i] > 2.5 && dry(i)).sort((a, b) => fill[b] - elevation[b] - (fill[a] - elevation[a]));
      for (const seed of candidates) {
        if (visited[seed] || lakes.length >= 3) continue;
        const level = fill[seed] - 0.05, component = [seed];
        visited[seed] = 1;
        for (let k = 0; k < component.length; k++) {
          const i = component[k], x = i % n, y = M.floor(i / n);
          for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (x + sx <= 0 || x + sx >= n - 1 || y + sy <= 0 || y + sy >= n - 1) continue;
            const j = i + sy * n + sx;
            if (!visited[j] && dry(j) && elevation[j] < level) {
              visited[j] = 1;
              component.push(j);
            }
          }
        }
        const area = component.length * dx * dy, anchor = at(seed), distance = M.hypot((anchor.column - center.column) * metric.column, (anchor.row - center.row) * metric.row);
        if (area < 0.02 || area > 4 || distance < radius * 0.8 || distance > radius * 4.5 || !channels.some((ch: any) => distanceToLine(anchor, ch.points, metric).distance < M.max(dx, dy) * 2 + ch.widthMetres / 1e3)) continue;
        const cells = new Set(component);
        const spill = component.flatMap((i) => {
          const x = i % n, y = M.floor(i / n);
          return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([sx, sy]) => x + sx >= 0 && x + sx < n && y + sy >= 0 && y + sy < n).map(([sx, sy]) => i + sy * n + sx);
        }).filter((i) => !cells.has(i)).sort((a, b) => elevation[a] - elevation[b])[0];
        lakes.push({
          anchor,
          waterLevelMetres: level,
          spillElevationMetres: fill[seed],
          outlet: at(spill),
          areaKm2: area,
          maximumDepthMetres: level - elevation[seed],
          kind: "basin-lake",
          component,
          seed
        });
      }
      let lakeTerrain = refineLakeTerrain(elevation, n, bounds, lakes, waterDomain);
      const acceptedWater: any = new Map(lakeTerrain.map((field: any) => [field, new Uint8Array(field.rows * field.columns)]));
      for (const lake of lakes) {
        const field = lakeTerrain.find((f: any) => lake.seed % n >= f.nativeBounds.west && lake.seed % n <= f.nativeBounds.east && M.floor(lake.seed / n) >= f.nativeBounds.north && M.floor(lake.seed / n) <= f.nativeBounds.south), { columns, rows } = field, s = field.subdivisions, first = (M.floor(lake.seed / n) - field.nativeBounds.north) * s * columns + (lake.seed % n - field.nativeBounds.west) * s, level = M.min(lake.waterLevelMetres, field.spillHeights[first] - 0.05), wet = new Uint8Array(rows * columns), component = [first];
        wet[first] = 1;
        if (acceptedWater.get(field)[first] || level <= field.elevationMetres[first] + 2.5) {
          delete lake.component;
          delete lake.seed;
          continue;
        }
        for (let k = 0; k < component.length; k++) {
          const i = component[k], x = i % columns, y = M.floor(i / columns);
          for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (x + sx < 0 || x + sx >= columns || y + sy < 0 || y + sy >= rows) continue;
            const j = i + sy * columns + sx, z = field.elevationMetres[j];
            const point = { column: field.bounds.west + j % columns / (columns - 1) * (field.bounds.east - field.bounds.west), row: field.bounds.north + M.floor(j / columns) / (rows - 1) * (field.bounds.south - field.bounds.north) };
            if (!wet[j] && baseDry({ waterDomain }, point) && z < level) {
              wet[j] = 1;
              component.push(j);
            }
          }
        }
        const tiles = new Set(component.flatMap((i) => [i, i - 1, i - columns, i - columns - 1])), patches = [], depths = /* @__PURE__ */ new Map(), atFine = (i: any) => ({
          column: field.bounds.west + i % columns / (columns - 1) * (field.bounds.east - field.bounds.west),
          row: field.bounds.north + M.floor(i / columns) / (rows - 1) * (field.bounds.south - field.bounds.north)
        });
        let areaKm2 = 0, maximumDepthMetres = 0;
        for (const i of tiles) {
          if (i < 0 || i >= columns * (rows - 1) || i % columns === columns - 1) continue;
          for (const tri of [[i, i + 1, i + columns + 1], [i, i + columns + 1, i + columns]]) {
            const vertices = tri.map((j) => ({ ...atFine(j), value: wet[j] ? level - field.elevationMetres[j] : -M.max(1e-9, M.abs(field.elevationMetres[j] - level)) })), poly: any = [];
            for (let k = 0; k < 3; k++) {
              depths.set(tri[k], vertices[k].value);
              maximumDepthMetres = M.max(maximumDepthMetres, vertices[k].value);
              const a = vertices[k], b = vertices[(k + 1) % 3];
              if (a.value > 0) poly.push(a);
              if (a.value > 0 !== b.value > 0) poly.push(interpolate(a, b, a.value / (a.value - b.value)));
            }
            if (poly.length >= 3) {
              patches.push(poly);
              const p = poly[0];
              areaKm2 += M.abs(poly.reduce((sum: any, a: any, k: any) => {
                const b: any = poly[(k + 1) % poly.length];
                return sum + (a.column - p.column) * (b.row - p.row) - (b.column - p.column) * (a.row - p.row);
              }, 0)) * metric.column * metric.row / 2;
            }
          }
        }
        delete lake.component;
        delete lake.seed;
        if (areaKm2 < 0.02 || areaKm2 > 4) continue;
        for (const [i, depth] of depths) field.lakeDepths[i] = M.max(field.lakeDepths[i], depth);
        const covered = acceptedWater.get(field);
        for (const i of component) covered[i] = 1;
        lake.patches = patches;
        lake.areaKm2 = areaKm2;
        lake.maximumDepthMetres = maximumDepthMetres;
        lake.waterLevelMetres = level;
        lake.spillElevationMetres = level + 0.05;
      }
      lakeTerrain = lakeTerrain.filter((field: any) => field.lakeDepths.some((depth: any) => depth > 0));
      for (const field of lakeTerrain) {
        delete field.spillHeights;
        const b = field.nativeBounds, s = field.subdivisions;
        for (let y = b.north; y <= b.south; y++) for (let x = b.west; x <= b.east; x++) {
          const i = y * n + x, j = (y - b.north) * s * field.columns + (x - b.west) * s;
          lakeDepths[i] = M.max(lakeDepths[i], field.lakeDepths[j]);
          waterMask[i] = Number(lakeDepths[i] > 0);
        }
      }
      return { lakes: lakes.filter((lake) => lake.patches), waterMask, lakeDepths, lakeTerrain };
    }
    function refineLakeTerrain(elevation: any, n: any, bounds: any, lakes: any, waterDomain: any) {
      const regions = lakes.map((lake: any) => ({
        west: M.max(0, M.min(...lake.component.map((i: any) => i % n)) - 2),
        east: M.min(n - 1, M.max(...lake.component.map((i: any) => i % n)) + 2),
        north: M.max(0, M.min(...lake.component.map((i: any) => M.floor(i / n))) - 2),
        south: M.min(n - 1, M.max(...lake.component.map((i: any) => M.floor(i / n))) + 2)
      }));
      for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) {
        const a = regions[i], b = regions[j];
        if (a.east < b.west || b.east < a.west || a.south < b.north || b.south < a.north) continue;
        regions[i] = { west: M.min(a.west, b.west), east: M.max(a.east, b.east), north: M.min(a.north, b.north), south: M.max(a.south, b.south) };
        regions.splice(j, 1);
        i = -1;
        break;
      }
      const native = { columns: n, rows: n, bounds, elevationMetres: elevation }, at = (x: any, y: any) => ({ column: bounds.west + x / (n - 1) * (bounds.east - bounds.west), row: bounds.north + y / (n - 1) * (bounds.south - bounds.north) }), node = (x: any, y: any) => elevation[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)], cubic: any = (a: any, b: any, c: any, d: any, t: any) => {
        const slope = (u: any, v2: any) => u * v2 <= 0 ? 0 : 2 * u * v2 / (u + v2), v = c - b, m0 = slope(b - a, v), m1 = slope(v, d - c), t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c + (t3 - t2) * m1;
      };
      return regions.map((region: any) => {
        const subdivisions = 8, columns = (region.east - region.west) * subdivisions + 1, rows = (region.south - region.north) * subdivisions + 1, lo = at(region.west, region.north), hi = at(region.east, region.south), field: any = {
          columns,
          rows,
          subdivisions,
          nativeBounds: region,
          bounds: { west: lo.column, east: hi.column, north: lo.row, south: hi.row },
          elevationMetres: [],
          waterDomain,
          lakeDepths: new Array(rows * columns).fill(-1e3)
        };
        for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
          const x = region.west + column / subdivisions, y = region.north + row / subdivisions, i = M.floor(x), j = M.floor(y), u = x - i, v = y - j, z = cubic(...[-1, 0, 1, 2].map((d) => cubic(node(i - 1, j + d), node(i, j + d), node(i + 1, j + d), node(i + 2, j + d), u)), v), nativeHeight = elevationAt(native, at(x, y)), blend = clamp(M.min(x - region.west, region.east - x, y - region.north, region.south - y), 0, 1);
          field.elevationMetres.push(nativeHeight + (z - nativeHeight) * blend);
        }
        const heights = new Float64Array(rows * columns).fill(Infinity), queue = priorityQueue();
        for (let i = 0; i < heights.length; i++) if (i % columns === 0 || i % columns === columns - 1 || i < columns || i >= columns * (rows - 1) || !baseDry(field, { column: field.bounds.west + i % columns / (columns - 1) * (field.bounds.east - field.bounds.west), row: field.bounds.north + M.floor(i / columns) / (rows - 1) * (field.bounds.south - field.bounds.north) })) {
          heights[i] = field.elevationMetres[i];
          queue.put(i, heights[i]);
        }
        while (queue.length) {
          const [i, h] = queue.take();
          if (h !== heights[i]) continue;
          const x = i % columns, y = M.floor(i / columns);
          for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            if (x + sx < 0 || x + sx >= columns || y + sy < 0 || y + sy >= rows) continue;
            const j = i + sy * columns + sx, cost = M.max(h, field.elevationMetres[j]);
            if (cost < heights[j]) {
              heights[j] = cost;
              queue.put(j, cost);
            }
          }
        }
        field.spillHeights = heights;
        return field;
      });
    }
    function riverCourse(surface: any, metric: any, center: any, { dx, dy, extent, stepKm, cityRadius, form, riverMode, bank, harbor, referenceWidthMetres, phase }: any) {
      const widthKm = M.max(2e-3, referenceWidthMetres / 1e3), wavelength = M.max(6.5 * (widthKm * 3280.84) ** 1.1 / 3280.84, stepKm * 8), edge = form.kind === "plain" ? harbor ? 1.42 : 0.8 : M.max(0.36, form.crossScale * 1.35), baseline = bank * cityRadius * (riverMode === "through" ? 0.26 : edge), available = cityRadius * form.crossScale * (({ plain: 0.8, hills: 0.7, valley: 0.6, ridge: 0.25, hillside: 0.2, "coastal-slope": 0.2 } as Record<string, number>)[form.kind] || 0.2), maximum = M.min(widthKm * 2.2, available, cityRadius * (riverMode === "through" ? 0.38 : edge * 0.42)), points = [], at: any = (along: any, side: any) => ({ row: center.row + (dy * along + dx * side) / metric.row, column: center.column + (dx * along - dy * side) / metric.column }), height = (along: any, side: any) => elevationAt(surface, at(along, side)), probe = M.max(widthKm * 2, stepKm * 2);
      // Natural meanders: integrate a Kinoshita heading along arc length.
      // Wavelength and bend angle drift slowly, bends lean downstream, and a
      // weak restoring term keeps the meander belt on its valley baseline.
      const hash = (k: any) => { const v = M.sin(phase * 12.9898 + k * 78.233) * 43758.5453; return v - M.floor(v); };
      const drift = (s: any, k: any, scale: any) => 0.5 + 0.32 * M.sin(s / (wavelength * scale) * M.PI * 2 + hash(k) * 6.283) + 0.18 * M.sin(s / (wavelength * scale * 0.43) * M.PI * 2 + hash(k + 1) * 6.283);
      const baseAngle = 0.82 + hash(9) * 0.42, skew = 0.05 + hash(10) * 0.06, flat = hash(11) * 0.04;
      const ds = M.max(1e-3, M.min(stepKm * 0.5, wavelength / 48));
      let x = -extent, y = 0, s = 0, phaseAcc = hash(12) * M.PI * 2, guard = 0;
      while (x <= extent + ds && guard++ < 200000) {
        const side = baseline + y, z = height(x, side), rise = M.max(0, height(x, side - probe) - z, height(x, side + probe) - z), grade = M.abs(height(x - probe, side) - height(x + probe, side)) / (probe * 2e3), freedom = 1 / (1 + rise / 25 + grade * 20);
        const point = at(x, side);
        point.elevationMetres = elevationAt(surface, point);
        points.push(point);
        // Towns sit on a straighter, regulated reach; meanders resume beyond.
        const reach = M.max(0, M.min(1, (M.abs(x) - cityRadius * 0.9) / M.max(1e-6, cityRadius * 1.3))), town = reach * reach * (3 - 2 * reach);
        const lambda = wavelength * (0.72 + 0.56 * drift(s, 20, 3.3)), amplitude = (0.12 + 0.88 * town) * baseAngle * (0.45 + 0.75 * drift(s, 30, 2.6)) * M.min(1, freedom * 1.15) * M.min(1, maximum / M.max(1e-6, widthKm * 1.2));
        phaseAcc += ds / lambda * M.PI * 2;
        let theta = amplitude * M.sin(phaseAcc) + amplitude ** 3 * (skew * M.cos(3 * phaseAcc) - flat * M.sin(3 * phaseAcc));
        // Valley walls: pull back toward the baseline, harder past the belt.
        theta -= y / M.max(1e-6, lambda) * (0.9 + 2.5 * (1 - town));
        if (M.abs(y) > maximum) theta -= M.sign(y) * M.min(1.1, (M.abs(y) - maximum) / M.max(1e-6, lambda * 0.15));
        theta = M.max(-1.3, M.min(1.3, theta));
        x += M.cos(theta) * ds;
        y += M.sin(theta) * ds;
        s += ds;
      }
      const simplified = simplifyChannel(points, metric, 0.0012);
      points.length = 0;
      points.push(...simplified);
      return points;
    }
    // Douglas-Peucker in kilometres; keeps endpoints and every attribute.
    function simplifyChannel(points: any, metric: any, tolerance: any) {
      if (points.length < 3) return points.slice();
      const keep = new Uint8Array(points.length), stack: any = [[0, points.length - 1]];
      keep[0] = keep[points.length - 1] = 1;
      while (stack.length) {
        const [first, last] = stack.pop(), a = points[first], b = points[last];
        const dx = (b.column - a.column) * metric.column, dy = (b.row - a.row) * metric.row, l2 = dx * dx + dy * dy || 1e-18;
        let worst = -1, index = -1;
        for (let i = first + 1; i < last; i++) {
          const px = (points[i].column - a.column) * metric.column, py = (points[i].row - a.row) * metric.row, t = M.max(0, M.min(1, (px * dx + py * dy) / l2)), d = M.hypot(px - dx * t, py - dy * t);
          if (d > worst) { worst = d; index = i; }
        }
        if (worst > tolerance && index > 0) { keep[index] = 1; stack.push([first, index], [index, last]); }
      }
      return points.filter((_: any, i: any) => keep[i]);
    }
    // Smooth a grid-routed tributary and give it small natural meanders.
    // Every displaced vertex must stay on dry ground away from the main river.
    function naturalizeTributary(points: any, surface: any, metric: any, main: any, join: any, seed: any, center = null, radius = 0) {
      if (points.length < 3) return points;
      const distance = (a: any, b: any) => M.hypot((a.column - b.column) * metric.column, (a.row - b.row) * metric.row);
      const lerp = (a: any, b: any, t: any) => ({ column: a.column + (b.column - a.column) * t, row: a.row + (b.row - a.row) * t, widthMetres: (a.widthMetres || 0) + ((b.widthMetres || 0) - (a.widthMetres || 0)) * t });
      let line = points.map((p: any) => ({ column: p.column, row: p.row, widthMetres: p.widthMetres || join.widthMetres * 0.2 }));
      for (let pass = 0; pass < 4; pass++) {
        const next = [line[0]];
        for (let i = 0; i < line.length - 1; i++) next.push(lerp(line[i], line[i + 1], 0.25), lerp(line[i], line[i + 1], 0.75));
        next.push(line.at(-1));
        line = next;
      }
      const step = 0.012, sampled = [line[0]];
      let carry = 0;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i], length = distance(a, b);
        let t = step - carry;
        while (t < length) { sampled.push(lerp(a, b, t / length)); t += step; }
        carry = length - (t - step);
      }
      if (distance(sampled.at(-1), line.at(-1)) > 1e-9) sampled.push(line.at(-1));
      const total = sampled.reduce((sum, p, i) => sum + (i ? distance(sampled[i - 1], p) : 0), 0), out = [];
      const h = (k: any) => random(seed, 4100 + k), phase0 = h(1) * M.PI * 2;
      let s = 0, phase = phase0;
      for (let i = 0; i < sampled.length; i++) {
        if (i) s += distance(sampled[i - 1], sampled[i]);
        const p = sampled[i], a = sampled[M.max(0, i - 1)], z = sampled[M.min(sampled.length - 1, i + 1)];
        const dx = (z.column - a.column) * metric.column, dy = (z.row - a.row) * metric.row, len = M.hypot(dx, dy) || 1;
        const widthKm = M.max(3, p.widthMetres) / 1e3, lambda = M.max(0.2, widthKm * 30) * (0.7 + 0.3 * M.sin(s / 0.9 + h(2) * 6) + 0.25 * M.sin(s / 0.37 + h(4) * 6)),
          amp = M.min(lambda * 0.3, 0.075) * (0.35 + 0.65 * (0.5 + 0.5 * M.sin(s / 0.7 + h(3) * 6)));
        if (i) phase += distance(sampled[i - 1], p) / lambda * M.PI * 2;
        // Inside the town the brook is a straight, banked mill race.
        const cityReach = center && radius ? M.max(0, M.min(1, (distance(p, center) - radius * 1.1) / M.max(1e-6, radius * 1.2))) : 1;
        const taper = M.min(1, s / 0.15, (total - s) / 0.2) * cityReach * cityReach * (3 - 2 * cityReach), offset = amp * taper * (M.sin(phase) + 0.18 * M.cos(3 * phase));
        const q = { ...p, column: p.column - dy / len * offset / metric.column, row: p.row + dx / len * offset / metric.row };
        const nearMain = distanceToLine(q, main.points, metric).distance, ok = baseDry(surface, q) && (distance(q, join) < 0.2 || nearMain > join.widthMetres / 2e3 + 0.04);
        out.push(ok ? q : { ...p });
      }
      out[out.length - 1] = { ...join, widthMetres: out.at(-1).widthMetres };
      const kept = simplifyChannel(out, metric, 0.0015);
      out.length = 0; out.push(...kept);
      let previous = Infinity;
      for (const p of out) { p.elevationMetres = M.min(previous, elevationAt(surface, p)); previous = p.elevationMetres; }
      out[out.length - 1].elevationMetres = M.min(previous, join.elevationMetres);
      return out;
    }
    function refineTributary(points: any, surface: any, metric: any, main: any, join: any) {
      const distance = (a: any, b2: any) => M.hypot((a.column - b2.column) * metric.column, (a.row - b2.row) * metric.row), stepKm = M.max(
        (surface.bounds.east - surface.bounds.west) * metric.column,
        (surface.bounds.south - surface.bounds.north) * metric.row
      ) / (surface.columns - 1), corridor = points.map((p: any) => ({ ...p, elevationMetres: elevationAt(surface, p) })), terminal = M.max(0.25, join.widthMetres / 1e3 * 1.1), b = surface.bounds;
      let travelled = 0;
      const source = points.map((p: any, i: any) => {
        if (i) travelled += distance(points[i - 1], p);
        return { ...p, alongKm: travelled };
      }), safe = (p: any) => {
        if (p.column < b.west - 1e-10 || p.column > b.east + 1e-10 || p.row < b.north - 1e-10 || p.row > b.south + 1e-10) return false;
        const z = elevationAt(surface, p), near = distanceToLine(p, corridor, metric);
        if (!baseDry(surface, p) || z < join.elevationMetres - 1e-8 || near.distance > stepKm * 0.85 || z > near.elevation + M.max(4, stepKm * 8)) return false;
        return distance(p, join) <= terminal || distanceToLine(p, main.points, metric).distance >= join.widthMetres / 2e3 + 0.05;
      }, safeSegment = (a: any, z: any) => {
        const count = M.max(1, M.ceil(distance(a, z) / (stepKm * 0.25)));
        for (let i = 1; i < count; i++) if (!safe(interpolate(a, z, i / count))) return false;
        return true;
      }, separation = (p: any, a: any, z: any) => {
        const dx = (z.column - a.column) * metric.column, dy = (z.row - a.row) * metric.row, px = (p.column - a.column) * metric.column, py = (p.row - a.row) * metric.row, t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1);
        return M.hypot(px - dx * t, py - dy * t);
      }, knots = [source[0]];
      function simplify(first: any, last: any) {
        if (last - first === 1) {
          knots.push(source[last]);
          return;
        }
        let split = first + 1, deviation = -1;
        for (let i = first + 1; i < last; i++) {
          const d = separation(source[i], source[first], source[last]);
          if (d > deviation) {
            deviation = d;
            split = i;
          }
        }
        if (deviation <= stepKm * 0.6 && safeSegment(source[first], source[last])) knots.push(source[last]);
        else {
          if (deviation < 1e-9) split = M.floor((first + last) / 2);
          simplify(first, split);
          simplify(split, last);
        }
      }
      simplify(0, source.length - 1);
      const out = [knots[0]], lerp = (a: any, z: any, t: any) => ({ ...interpolate(a, z, t), alongKm: a.alongKm + (z.alongKm - a.alongKm) * t });
      for (let i = 1; i < knots.length - 1; i++) {
        const a = knots[i - 1], p = knots[i], z = knots[i + 1], before = distance(a, p), after = distance(p, z);
        let cut = M.min(before * 0.3, after * 0.3, M.max(stepKm * 2, p.widthMetres / 1e3 * 5)), arc = null;
        for (let attempt = 0; attempt < 5 && cut > stepKm * 0.025; attempt++, cut *= 0.5) {
          const entry = lerp(a, p, 1 - cut / before), exit = lerp(p, z, cut / after), samples = M.max(6, M.ceil(cut * 2 / (stepKm * 0.3))), candidate: any = [];
          for (let k = 0; k <= samples; k++) {
            const t = k / samples, q = 1 - t;
            candidate.push({
              ...lerp(entry, exit, t),
              column: q * q * entry.column + 2 * q * t * p.column + t * t * exit.column,
              row: q * q * entry.row + 2 * q * t * p.row + t * t * exit.row
            });
          }
          if (candidate.every(safe) && safeSegment(out.at(-1), entry) && candidate.slice(1).every((q: any, k: any) => safeSegment(candidate[k], q))) {
            arc = candidate;
            break;
          }
        }
        if (arc) out.push(...arc);
        else out.push(p);
      }
      out.push(source.at(-1));
      const refined = [out[0]];
      for (let i = 1; i < out.length; i++) {
        const a = out[i - 1], z = out[i], count = M.max(1, M.ceil(distance(a, z) / (stepKm * 0.4)));
        for (let k = 1; k <= count; k++) refined.push(lerp(a, z, k / count));
      }
      let segment = 1, previous = points[0].elevationMetres;
      return refined.map((p, i) => {
        if (i === 0) return { ...points[0] };
        if (i === refined.length - 1) return { ...points.at(-1) };
        while (segment < source.length - 1 && source[segment].alongKm < p.alongKm) segment++;
        const a = source[segment - 1], z = source[segment], t = clamp((p.alongKm - a.alongKm) / (z.alongKm - a.alongKm || 1), 0, 1), profile = interpolate(a, z, t), height = M.max(join.elevationMetres, M.min(previous, profile.elevationMetres, elevationAt(surface, p)));
        previous = height;
        return { column: p.column, row: p.row, elevationMetres: height, widthMetres: profile.widthMetres };
      });
    }
    function tributary(channels: any, elevation: any, n: any, bounds: any, metric: any, center: any, radius: any, seed: any, waterDomain: any) {
      if (!channels.length) return null;
      const main = channels.reduce((a: any, b: any) => a.points.length > b.points.length ? a : b), distance = (a: any, b: any) => M.hypot((a.column - b.column) * metric.column, (a.row - b.row) * metric.row), join = main.points.slice(2, -2).sort((a: any, b: any) => distance(a, center) - distance(b, center))[0];
      if (!join || join.widthMetres < 18) return null;
      const at = (i: any) => ({ column: bounds.west + i % n / (n - 1) * (bounds.east - bounds.west), row: bounds.north + M.floor(i / n) / (n - 1) * (bounds.south - bounds.north) }), index = (p: any) => clamp(M.round((p.row - bounds.north) / (bounds.south - bounds.north) * (n - 1)), 0, n - 1) * n + clamp(M.round((p.column - bounds.west) / (bounds.east - bounds.west) * (n - 1)), 0, n - 1), start = index(join), cost = new Float64Array(n * n).fill(Infinity), parent = new Int32Array(n * n).fill(-1), queue = priorityQueue(), coordinates = Array.from({ length: n * n }, (_, i) => at(i)), mainDistance = new Float64Array(n * n);
      const dry = (i: any) => baseDry({ waterDomain }, coordinates[i]);
      for (let i = 0; i < n * n; i++) mainDistance[i] = dry(i) ? distanceToLine(coordinates[i], main.points, metric).distance : Infinity;
      cost[start] = 0;
      queue.put(start, 0);
      while (queue.length) {
        const [i, d] = queue.take();
        if (d !== cost[i]) continue;
        const x = i % n, y = M.floor(i / n), p = coordinates[i];
        for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          if (x + sx < 0 || x + sx >= n || y + sy < 0 || y + sy >= n) continue;
          const j = i + sy * n + sx, q = coordinates[j], length2 = distance(p, q);
          if (!dry(j) || elevation[j] < join.elevationMetres || distance(q, join) > 0.25 && mainDistance[j] < join.widthMetres / 2e3 + 0.05) continue;
          const descent = M.max(0, elevation[i] - elevation[j]), next = d + length2 * (1 + descent / 8 + (M.abs(elevation[j] - elevation[i]) / (length2 * 1e3)) ** 2 * 5);
          if (next < cost[j]) {
            cost[j] = next;
            parent[j] = i;
            queue.put(j, next);
          }
        }
      }
      let best = -1, score = -Infinity;
      for (let i = 0; i < n * n; i++) {
        const x = i % n, y = M.floor(i / n);
        if (x !== 0 && x !== n - 1 && y !== 0 && y !== n - 1) continue;
        if (!Number.isFinite(cost[i]) || !dry(i) || elevation[i] < M.max(elevation[start], join.elevationMetres) + 5) continue;
        const value = (elevation[i] - elevation[start]) / (cost[i] + 0.5) * (1 + random(seed, i + 2870) * 0.1);
        if (value > score) {
          score = value;
          best = i;
        }
      }
      if (best < 0) return null;
      const points = [];
      for (let i = best; i >= 0 && i !== start; i = parent[i]) points.push({ ...at(i), elevationMetres: elevation[i] });
      points.push({ ...join });
      if (points.length < 4) return null;
      let previous = Infinity;
      for (let i = 0; i < points.length; i++) {
        points[i].elevationMetres = M.min(previous, points[i].elevationMetres);
        previous = points[i].elevationMetres;
        points[i].widthMetres = M.max(3, join.widthMetres * (0.12 + 0.25 * i / (points.length - 1)));
      }
      const refined = naturalizeTributary(refineTributary(points, { rows: n, columns: n, bounds, elevationMetres: elevation, waterDomain }, metric, main, join),
        { rows: n, columns: n, bounds, elevationMetres: elevation, waterDomain }, metric, main, join, seed, center, radius);
      channels.push({ points: refined, widthMetres: refined.at(-1).widthMetres, kind: "river", widthModel: "tributary-catchment", mouth: false });
      return { anchor: { ...join }, mainChannel: channels.indexOf(main), tributaryChannel: channels.length - 1 };
    }
    function landRuns(points: any, surface: any, metric: any, stepKm: any) {
      const runs: any = [];
      let run: any = [];
      const flush: any = () => {
        if (run.length > 1) runs.push(run);
        run = [];
      };
      for (let i = 1; i < points.length; i++) {
        const edge = clipEdge(points[i - 1], points[i], surface.bounds);
        if (!edge) {
          flush();
          continue;
        }
        const [a, b] = edge, len = M.hypot((b.column - a.column) * metric.column, (b.row - a.row) * metric.row), count = M.max(1, M.ceil(len / (stepKm * 0.4)));
        for (let j = 1; j <= count; j++) {
          const p = interpolate(a, b, (j - 1) / count), q = interpolate(a, b, j / count), zp = baseDry(surface, p), zq = baseDry(surface, q);
          if (!zp && !zq) {
            flush();
            continue;
          }
          if (zp !== zq) {
            let low = 0, high = 1;
            for (let k = 0; k < 22; k++) {
              const t = (low + high) / 2;
              if (baseDry(surface, interpolate(p, q, t)) === zp) low = t;
              else high = t;
            }
            const mouth = interpolate(p, q, (low + high) / 2), body = waterBodyAt(surface.waterDomain, zp ? q : p);
            mouth.mouthHeadMetres = body.headMetres;
            mouth.elevationMetres = body.headMetres;
            if (zp) {
              if (!run.length) run.push(p);
              run.push(mouth);
              flush();
            } else {
              flush();
              run.push(mouth, q);
            }
          } else {
            if (!run.length) run.push(p);
            run.push(q);
          }
        }
      }
      flush();
      return runs;
    }
    function clipEdge(a: any, b: any, bounds: any) {
      let low = 0, high = 1;
      const dx = b.column - a.column, dy = b.row - a.row;
      for (const [p, q] of [[-dx, a.column - bounds.west], [dx, bounds.east - a.column], [-dy, a.row - bounds.north], [dy, bounds.south - a.row]]) {
        if (M.abs(p) < 1e-12) {
          if (q < 0) return null;
          continue;
        }
        const t = q / p;
        if (p < 0) low = M.max(low, t);
        else high = M.min(high, t);
        if (low > high) return null;
      }
      return [interpolate(a, b, low), interpolate(a, b, high)];
    }
    function roadWaterClearance(surface: any, channels: any, metric: any, bridges: any) {
      const origin = { column: surface.bounds.west, row: surface.bounds.north }, local = (p: any) => ({ column: (p.column - origin.column) * metric.column, row: (p.row - origin.row) * metric.row }), coordinate = (p: any) => [(p[0] - origin.column) * metric.column, (p[1] - origin.row) * metric.row], paths = channels.map((channel: any) => {
        const banks: any = [[], []];
        for (let i = 0; i < channel.points.length; i++) {
          const p = channel.points[i], a = channel.points[M.max(0, i - 1)], z = channel.points[M.min(channel.points.length - 1, i + 1)], dx = (z.column - a.column) * metric.column, dy = (z.row - a.row) * metric.row, length2 = M.hypot(dx, dy) || 1, half = p.widthMetres / 2e3, q = local(p);
          for (const [bank, sign] of [[0, -1], [1, 1]]) banks[bank].push([q.column - dy / length2 * half * sign, q.row + dx / length2 * half * sign]);
        }
        return banks[0].concat(banks[1].reverse());
      });
      if (surface.lakeTerrain?.length) for (const triangle of surfaceTriangles(surface)) {
        if (triangle.every((p) => p.depth < 0)) continue;
        const wet = [];
        for (let i = 0; i < triangle.length; i++) {
          const a = triangle[i], z = triangle[(i + 1) % triangle.length];
          if (a.depth >= 0) wet.push(local(a));
          if (a.depth >= 0 !== z.depth >= 0) wet.push(local(interpolate(a, z, a.depth / (a.depth - z.depth))));
        }
        if (wet.length >= 3) paths.push(wet.map((p) => [p.column, p.row]));
      }
      const sources = surface.waterDomain.waterBodies.flatMap((body: any) => (body.geometry.type === "Polygon" ? [body.geometry.coordinates] : body.geometry.coordinates).map((polygon: any) => polygon.map((ring: any) => ring.map(coordinate)))), channelWater = unionPolygons(paths);
      if (channelWater.length) sources.push(channelWater);
      const water = sources.length ? import_polygon_clipping.default.union(...sources) : [], profiles = /* @__PURE__ */ new Map(), decks = bridges.filter((bridge: any) => bridge.kind === "road").flatMap((bridge: any) => {
        const [a, z] = bridge.points.map(local), length2 = M.hypot(z.column - a.column, z.row - a.row);
        if (!(length2 > 1e-8)) return [];
        const half = bridge.widthMetres / 2e3, nx = -(z.row - a.row) / length2 * half, ny = (z.column - a.column) / length2 * half;
        return [{ width: bridge.widthMetres, polygon: [[
          [a.column + nx, a.row + ny],
          [a.column - nx, a.row - ny],
          [z.column - nx, z.row - ny],
          [z.column + nx, z.row + ny]
        ]] }];
      }), pointDistance = (p: any, a: any, z: any) => {
        const dx = z.column - a.column, dy = z.row - a.row, squared = dx * dx + dy * dy, t = squared ? clamp(((p.column - a.column) * dx + (p.row - a.row) * dy) / squared, 0, 1) : 0;
        return M.hypot(p.column - a.column - t * dx, p.row - a.row - t * dy);
      };
      return (first: any, last: any, width: any) => {
        if (!water.length) return true;
        const permitted = decks.filter((deck: any) => deck.width >= width), key = permitted.map((deck: any) => decks.indexOf(deck)).join(","), half = width / 2e3;
        if (!profiles.has(key)) {
          const wet = permitted.length ? import_polygon_clipping.default.difference(water, ...permitted.map((deck: any) => deck.polygon)) : water, edges2 = wet.flatMap((polygon: any) => polygon.flatMap((ring: any) => ring.slice(1).map((p: any, i: any) => ({
            a: { column: ring[i][0], row: ring[i][1] },
            z: { column: p[0], row: p[1] }
          })))), candidates2 = boundsCandidates(edges2.map((edge: any) => polygonBounds([edge.a, edge.z]))), east2 = edges2.length ? M.max(...edges2.flatMap((edge: any) => [edge.a.column, edge.z.column])) : 0;
          profiles.set(key, { edges: edges2, candidates: candidates2, east: east2 });
        }
        const { edges, candidates, east } = profiles.get(key), a = local(first), z = local(last);
        let inside = false;
        for (const i of candidates({ west: a.column, east: M.max(a.column, east), north: a.row, south: a.row })) {
          const { a: p, z: q } = edges[i];
          if (p.row > a.row !== q.row > a.row && a.column < (q.column - p.column) * (a.row - p.row) / (q.row - p.row) + p.column) inside = !inside;
        }
        if (inside) return false;
        const bounds = {
          west: M.min(a.column, z.column) - half,
          east: M.max(a.column, z.column) + half,
          north: M.min(a.row, z.row) - half,
          south: M.max(a.row, z.row) + half
        };
        return !candidates(bounds).some((i: any) => {
          const { a: p, z: q } = edges[i], dx = z.column - a.column, dy = z.row - a.row, sx = q.column - p.column, sy = q.row - p.row, den = dx * sy - dy * sx, cx = p.column - a.column, cy = p.row - a.row;
          if (den !== 0) {
            const t = (cx * sy - cy * sx) / den, u = (cx * dy - cy * dx) / den;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
          }
          return M.min(pointDistance(a, p, q), pointDistance(z, p, q), pointDistance(p, a, z), pointDistance(q, a, z)) < half;
        });
      };
    }
    function ruralNetwork(recipe: any, surface: any, slopes: any, channels: any, metric: any, seed: any, bridges: any, streetPlan: any, form: any) {
      const b = surface.bounds, n = surface.columns, c = recipe.location, r = recipe.urban.radiusKm;
      const { streets: urbanStreets, gateStreets, enclosures, wallSpans, reservedCompounds, masonryClearance } = streetPlan, portals = gateStreets.filter((street: any) => street.layer === "outer"), fortified = wallSpans.length > 0, nominalWidths = recipe.urban.streetWidthsMetres;
      const inPolygon = (p: any, polygon: any) => {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const a = polygon[i], z = polygon[j];
          if (a.row > p.row !== z.row > p.row && p.column < (z.column - a.column) * (p.row - a.row) / (z.row - a.row) + a.column) inside = !inside;
        }
        return inside;
      };
      const compoundBounds = reservedCompounds.map((compound: any) => polygonBounds(compound.points, 1e-8)), enclosureBounds = enclosures.map((polygon: any) => polygonBounds(polygon)), contains = (bounds: any, p: any) => p.column >= bounds.west && p.column <= bounds.east && p.row >= bounds.north && p.row <= bounds.south, overlaps = (a: any, z: any) => a.east >= z.west && a.west <= z.east && a.south >= z.north && a.north <= z.south, edgeBounds = (a: any, z: any) => {
        const dx2 = M.abs(z.column - a.column) * 1e-8 + 1e-12, dy2 = M.abs(z.row - a.row) * 1e-8 + 1e-12;
        return {
          west: M.min(a.column, z.column) - dx2,
          east: M.max(a.column, z.column) + dx2,
          north: M.min(a.row, z.row) - dy2,
          south: M.max(a.row, z.row) + dy2
        };
      }, occupied = (p: any) => reservedCompounds.some((compound: any, i: any) => contains(compoundBounds[i], p) && inPolygon(p, compound.points)), insideCity = (p: any) => {
        if (!fortified) return enclosures.some((polygon: any, i: any) => contains(enclosureBounds[i], p) && inPolygon(p, polygon));
        let inside = false;
        for (const [a, z] of wallSpans) if (a.row > p.row !== z.row > p.row && p.column < (z.column - a.column) * (p.row - a.row) / (z.row - a.row) + a.column) inside = !inside;
        return inside;
      };
      const index = (p: any) => clamp(M.round((p.row - b.north) / (b.south - b.north) * (n - 1)), 0, n - 1) * n + clamp(M.round((p.column - b.west) / (b.east - b.west) * (n - 1)), 0, n - 1);
      const nodes = Array.from({ length: n * n }, (_, i) => ({ row: b.north + M.floor(i / n) / (n - 1) * (b.south - b.north), column: b.west + i % n / (n - 1) * (b.east - b.west) }));
      const point = (i: any) => nodes[i];
      const distance: any = (a: any, b2: any) => M.hypot((a.column - b2.column) * metric.column, (a.row - b2.row) * metric.row);
      const roadWidth = (route: any) => nominalWidths[!route.local || recipe.harbor && route.points.some((p: any) => distance(p, recipe.harbor.landPoint) < 1e-8) ? "arterial" : "collector"];
      let cost: any, parent: any, anchors: any, heap: any, allowed: any, routeWidthMetres = nominalWidths.collector;
      const put: any = (i: any, d: any) => {
        heap.push([i, d]);
        let k = heap.length - 1;
        while (k) {
          const p = k - 1 >> 1;
          if (heap[p][1] <= d) break;
          heap[k] = heap[p];
          k = p;
        }
        heap[k] = [i, d];
      };
      const take: any = () => {
        const first: any = heap[0], last: any = heap.pop();
        if (heap.length) {
          let i = 0;
          while (i * 2 + 1 < heap.length) {
            let j = i * 2 + 1;
            if (j + 1 < heap.length && heap[j + 1][1] < heap[j][1]) j++;
            if (heap[j][1] >= last[1]) break;
            heap[i] = heap[j];
            i = j;
          }
          heap[i] = last;
        }
        return first;
      };
      const baseAllowed = Array.from({ length: n * n }, (_, i) => surface.roadBuildable[i] === 1 && !occupied(point(i)) && (!fortified || !insideCity(point(i))) && !channels.some((ch: any) => {
        const near = distanceToLine(point(i), ch.points, metric);
        return near.distance < near.widthMetres / 2e3 + 0.025;
      }));
      let links: any, bridgeEdges: any;
      const waterEdges = channels.flatMap((ch: any) => ch.points.slice(1).map((z: any, i: any) => ({ a: ch.points[i], z })));
      const waterBins = /* @__PURE__ */ new Map(), binX = (p: any) => clamp(M.floor((p.column - b.west) / (b.east - b.west) * (n - 1)), 0, n - 1), binY = (p: any) => clamp(M.floor((p.row - b.north) / (b.south - b.north) * (n - 1)), 0, n - 1);
      const bins = (a: any, z: any) => {
        const keys = [];
        for (let y = M.min(binY(a), binY(z)); y <= M.max(binY(a), binY(z)); y++) for (let x = M.min(binX(a), binX(z)); x <= M.max(binX(a), binX(z)); x++) keys.push(y * n + x);
        return keys;
      };
      for (const edge of waterEdges) for (const key2 of bins(edge.a, edge.z)) {
        if (!waterBins.has(key2)) waterBins.set(key2, []);
        waterBins.get(key2).push(edge);
      }
      const crossesWater = (a: any, z: any) => bins(a, z).some((key2) => (waterBins.get(key2) || []).some(({ a: c2, z: d }: any) => {
        if (M.max(a.column, z.column) < M.min(c2.column, d.column) || M.min(a.column, z.column) > M.max(c2.column, d.column) || M.max(a.row, z.row) < M.min(c2.row, d.row) || M.min(a.row, z.row) > M.max(c2.row, d.row)) return false;
        const dx2 = z.column - a.column, dy2 = z.row - a.row, sx = d.column - c2.column, sy = d.row - c2.row, den = dx2 * sy - dy2 * sx;
        if (M.abs(den) < 1e-14) return false;
        const t = ((c2.column - a.column) * sy - (c2.row - a.row) * sx) / den, u = ((c2.column - a.column) * dy2 - (c2.row - a.row) * dx2) / den;
        return t >= 0 && t <= 1 && u >= 0 && u <= 1;
      }));
      const bankNodes: any = (p: any, opposite: any) => {
        const candidates2 = [];
        for (let i = 0; i < n * n; i++) if (allowed[i]) {
          const q = point(i);
          if (opposite) {
            const mx = (p.column + opposite.column) / 2, my = (p.row + opposite.row) / 2;
            if ((q.column - mx) * (p.column - mx) * metric.column ** 2 + (q.row - my) * (p.row - my) * metric.row ** 2 <= 0) continue;
          }
          candidates2.push({ i, d: distance(q, p) });
        }
        candidates2.sort((a, z) => a.d - z.d || a.i - z.i);
        return candidates2.slice(0, 32).filter((candidate) => safeAccess(p, point(candidate.i))).map((candidate) => candidate.i);
      }, bankNode: any = (p: any, opposite: any, reachable = false) => bankNodes(p, opposite).find((i: any) => !reachable || Number.isFinite(cost[i])) ?? -1;
      const dx = (b.east - b.west) * metric.column / (n - 1), dy = (b.south - b.north) * metric.row / (n - 1);
      const crossing = (a: any, z: any, p: any, q: any) => {
        const x = z.column - a.column, y = z.row - a.row, sx = q.column - p.column, sy = q.row - p.row, den = x * sy - y * sx;
        if (M.abs(den) < 1e-14) return null;
        const t = ((p.column - a.column) * sy - (p.row - a.row) * sx) / den, u = ((p.column - a.column) * y - (p.row - a.row) * x) / den;
        return t >= -1e-8 && t <= 1 + 1e-8 && u >= -1e-8 && u <= 1 + 1e-8 ? interpolate(a, z, clamp(t, 0, 1)) : null;
      };
      const crossesCompoundBoundary = (a: any, z: any) => {
        const bounds = edgeBounds(a, z);
        return reservedCompounds.some((compound: any, i: any) => overlaps(bounds, compoundBounds[i]) && compound.points.some((p: any, j: any) => crossing(a, z, p, compound.points[(j + 1) % compound.points.length])));
      }, crossesReserved: any = (a: any, z: any) => occupied(a) || occupied(z) || crossesCompoundBoundary(a, z);
      const blockedByMasonry = (a: any, z: any, width = routeWidthMetres) => fortified && !masonryClearance.clearAccess([a, z], width), waterClear = roadWaterClearance(surface, channels, metric, bridges);
      const blockedBridgeByMasonry = (bridge: any) => {
        if (!fortified) return false;
        const [a, z] = bridge.points, length2 = distance(a, z), half = bridge.widthMetres / 2e3;
        if (length2 < 1e-12) return true;
        const nx = -(z.row - a.row) * metric.row / length2 * half / metric.column, ny = (z.column - a.column) * metric.column / length2 * half / metric.row;
        return masonryClearance.intersects([
          { column: a.column + nx, row: a.row + ny },
          { column: a.column - nx, row: a.row - ny },
          { column: z.column - nx, row: z.row - ny },
          { column: z.column + nx, row: z.row + ny }
        ]);
      };
      const safeAccess = (a: any, z: any, width = routeWidthMetres) => {
        if (crossesWater(a, z) || crossesReserved(a, z) || blockedByMasonry(a, z, width) || !waterClear(a, z, width)) return false;
        const length2 = distance(a, z), steps = M.max(4, M.ceil(length2 / 0.025));
        let previous = elevationAt(surface, a);
        for (let k = 0; k <= steps; k++) {
          const p = interpolate(a, z, k / steps), height = elevationAt(surface, p);
          if (!isDry(surface, p) || k && M.abs(height - previous) / (M.max(length2 / steps, 1e-4) * 1e3) > 0.12 || channels.some((ch: any) => {
            const near = distanceToLine(p, ch.points, metric);
            return near.distance < near.widthMetres / 2e3 + 4e-3;
          })) return false;
          previous = height;
        }
        return true;
      };
      const streetFrontage: any = (end: any, maximumDistance: any, viaPort = true) => {
        let frontage = null;
        const portTarget = recipe.harbor && distance(end, recipe.harbor.landPoint) < 1e-7;
        if (fortified && portTarget) {
          const yard = recipe.harbor.reservedLand, center = { column: yard.reduce((sum: any, p: any) => sum + p.column / yard.length, 0), row: yard.reduce((sum: any, p: any) => sum + p.row / yard.length, 0) }, corners = [yard[0], yard.at(-1)].map((p) => interpolate(p, center, 0.18));
          for (const gate of portals) {
            const outside = gate.points.at(-1);
            for (const via of [[], [corners[0]], [corners[1]], corners, corners.slice().reverse()]) {
              const arm = [outside, ...via, end];
              if (!arm.slice(1).every((p, i) => safeAccess(arm[i], p))) continue;
              const length2 = arm.slice(1).reduce((sum, p, i) => sum + distance(arm[i], p), 0);
              if (length2 <= maximumDistance && (!frontage || length2 < frontage.distance)) frontage = {
                point: arm.at(-2),
                distance: length2,
                segment: gate.points.slice(-2),
                access: [...gate.points, ...via]
              };
            }
          }
          return frontage;
        }
        for (const street of urbanStreets) for (let k = 1; k < street.points.length; k++) {
          const a = street.points[k - 1], z = street.points[k], sx = (z.column - a.column) * metric.column, sy = (z.row - a.row) * metric.row, squared = sx * sx + sy * sy, t = clamp(((end.column - a.column) * metric.column * sx + (end.row - a.row) * metric.row * sy) / (squared || 1), 0, 1), q = interpolate(a, z, t), d = distance(q, end);
          if (fortified && !insideCity(q) && !street.gateCenter) continue;
          if (d <= maximumDistance && (!frontage || d < frontage.distance) && safeAccess(q, end)) frontage = {
            point: q,
            distance: d,
            segment: [a, z],
            access: street.gateCenter ? [...street.points.slice(0, k), q] : [q]
          };
        }
        const landing = recipe.harbor?.landPoint;
        if (viaPort && landing && distance(landing, end) > 1e-7 && distance(landing, end) < maximumDistance && safeAccess(landing, end)) {
          const source = streetFrontage(landing, maximumDistance, false), length2 = source && source.distance + distance(landing, end);
          if (source && length2 < maximumDistance && (!frontage || length2 < frontage.distance))
            frontage = { ...source, point: landing, distance: length2, access: [...source.access, landing] };
        }
        return frontage;
      };
      const connectBridges: any = () => {
        for (const bridge of bridges) {
          if (bridge.kind === "rail" || bridge.widthMetres < routeWidthMetres) continue;
          if (crossesReserved(...bridge.points) || blockedBridgeByMasonry(bridge)) continue;
          const banks = bridge.points.map((bank: any, k: any) => bankNodes(bank, bridge.points[1 - k]));
          for (let k = 0; k < 2; k++) {
            const other = bridge.points[1 - k], frontage = streetFrontage(other, r * 0.7);
            if (!frontage) continue;
            for (const node of banks[k]) {
              const length2 = frontage.distance + distance(...bridge.points) + distance(bridge.points[k], point(node));
              if (length2 < cost[node]) {
                cost[node] = length2;
                anchors.set(node, [...frontage.access, other, bridge.points[k]]);
                put(node, length2);
              }
            }
          }
          for (const a of banks[0]) for (const z of banks[1]) {
            if (a === z) continue;
            if (!links.has(a)) links.set(a, []);
            if (!links.has(z)) links.set(z, []);
            links.get(a).push(z);
            links.get(z).push(a);
            bridgeEdges.set(a + ":" + z, bridge.points);
            bridgeEdges.set(z + ":" + a, bridge.points.slice().reverse());
          }
        }
      };
      const routingProfiles = /* @__PURE__ */ new Map();
      const useRoadWidth = (width: any) => {
        routeWidthMetres = width;
        const cached = routingProfiles.get(width);
        if (cached) {
          ({ cost, parent, anchors, allowed, links, bridgeEdges } = cached);
          return;
        }
        cost = new Float64Array(n * n).fill(Infinity);
        parent = new Int32Array(n * n).fill(-1);
        anchors = /* @__PURE__ */ new Map();
        heap = [];
        links = /* @__PURE__ */ new Map();
        bridgeEdges = /* @__PURE__ */ new Map();
        allowed = baseAllowed.map((value, i) => value && (!fortified || masonryClearance.clearAccess([point(i), point(i)], width)));
        connectBridges();
        const sources = fortified ? portals : urbanStreets;
        for (const street of sources) {
          if (fortified) {
            const q = street.points.at(-1), outward = street.outward, candidates2 = [];
            for (let y = M.max(0, M.floor(index(q) / n) - 2); y <= M.min(n - 1, M.floor(index(q) / n) + 2); y++)
              for (let x = M.max(0, index(q) % n - 2); x <= M.min(n - 1, index(q) % n + 2); x++) {
                const i = y * n + x, p = point(i), d = distance(q, p), along = (p.column - q.column) * metric.column * outward.x + (p.row - q.row) * metric.row * outward.y;
                if (!allowed[i] || d > M.hypot(dx, dy) * 1.8 || along < 4e-3 || !safeAccess(q, p)) continue;
                candidates2.push({ i, d, score: d + (d - along) * 0.6 });
              }
            candidates2.sort((a, z) => a.score - z.score || a.i - z.i);
            const chosen = candidates2[0];
            if (chosen && chosen.d < cost[chosen.i]) {
              cost[chosen.i] = chosen.d;
              anchors.set(chosen.i, street.points.slice());
              put(chosen.i, chosen.d);
            }
            continue;
          }
          for (let k = 1; k < street.points.length; k++) {
            const a = street.points[k - 1], z = street.points[k], sx = (z.column - a.column) * metric.column, sy = (z.row - a.row) * metric.row, squared = sx * sx + sy * sy;
            const minX = M.max(0, M.min(index(a) % n, index(z) % n) - 1), maxX = M.min(n - 1, M.max(index(a) % n, index(z) % n) + 1), minY = M.max(0, M.min(M.floor(index(a) / n), M.floor(index(z) / n)) - 1), maxY = M.min(n - 1, M.max(M.floor(index(a) / n), M.floor(index(z) / n)) + 1);
            for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
              const i = y * n + x;
              if (!allowed[i]) continue;
              const p = point(i), t = clamp(((p.column - a.column) * metric.column * sx + (p.row - a.row) * metric.row * sy) / (squared || 1), 0, 1), q = fortified ? z : interpolate(a, z, t), d = distance(p, q);
              if (d > M.hypot(dx, dy) * 0.8 || d >= cost[i] || !safeAccess(q, p)) continue;
              cost[i] = d;
              anchors.set(i, [q]);
              put(i, d);
            }
          }
        }
        while (heap.length) {
          const [i, d] = take();
          if (d !== cost[i]) continue;
          const x = i % n, y = M.floor(i / n);
          for (const j of links.get(i) || []) {
            const bridge = bridgeEdges.get(i + ":" + j), next = d + distance(point(i), bridge[0]) + distance(...bridge) + distance(bridge[1], point(j));
            if (!allowed[j] || blockedByMasonry(point(i), bridge[0]) || blockedByMasonry(bridge[1], point(j))) continue;
            if (next < cost[j]) {
              cost[j] = next;
              parent[j] = i;
              put(j, next);
            }
          }
          for (const [sx, sy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
            [1, 2],
            [-1, 2],
            [1, -2],
            [-1, -2],
            [2, 1],
            [-2, 1],
            [2, -1],
            [-2, -1]
          ]) {
            if (x + sx < 0 || x + sx >= n || y + sy < 0 || y + sy >= n) continue;
            const j = i + sy * n + sx;
            if (!allowed[j] || sx && sy && (!allowed[i + sx] || !allowed[i + sy * n])) continue;
            if (crossesWater(point(i), point(j)) || crossesCompoundBoundary(point(i), point(j)) || blockedByMasonry(point(i), point(j)) || !waterClear(point(i), point(j), routeWidthMetres)) continue;
            const length2 = M.hypot(sx * dx, sy * dy), grade = M.abs(surface.elevationMetres[i] - surface.elevationMetres[j]) / (length2 * 1e3);
            if (grade > 0.12) continue;
            const next = d + length2 * (1 + (grade / 0.035) ** 2 * 2 + random(seed, j + 67e3) * 0.18);
            if (next < cost[j]) {
              cost[j] = next;
              parent[j] = i;
              put(j, next);
            }
          }
        }
        routingProfiles.set(width, { cost, parent, anchors, allowed, links, bridgeEdges });
      };
      useRoadWidth(nominalWidths.arterial);
      const chainTo: any = (i: any) => {
        const chain = [];
        for (; i >= 0; i = parent[i]) chain.push(i);
        chain.reverse();
        return chain;
      };
      const pathTo = (i: any) => {
        const chain = chainTo(i), points: any = anchors.get(chain[0]).slice();
        if (distance(points.at(-1), point(chain[0])) > 1e-8) points.push(point(chain[0]));
        for (let k = 1; k < chain.length; k++) {
          const bridge: any = bridgeEdges.get(chain[k - 1] + ":" + chain[k]);
          if (bridge) points.push(...bridge);
          points.push(point(chain[k]));
        }
        return points;
      };
      const corridors = [];
      for (const route of recipe.transport.corridors) {
        if (route.kind !== "road") {
          corridors.push(route);
          continue;
        }
        useRoadWidth(roadWidth(route));
        const clipped = route.points.slice(1).flatMap((p: any, i: any) => clipEdge(route.points[i], p, b) || []);
        if (clipped.length < 2) continue;
        const ends = [clipped[0], clipped.at(-1)], paths = [];
        for (const end of ends) {
          if (distance(end, c) <= 1e-8) continue;
          const portEnd = recipe.harbor && distance(end, recipe.harbor.landPoint) < 1e-8, frontage = streetFrontage(end, portEnd ? r * 0.7 : M.hypot(dx, dy) * 0.8);
          if (frontage?.distance <= 1e-8) {
            if (recipe.harbor && distance(end, recipe.harbor.landPoint) <= 1e-8) {
              const other = frontage.segment.reduce((best: any, p: any) => distance(p, end) > distance(best, end) ? p : best, frontage.segment[0]);
              if (distance(other, end) > 1e-8) paths.push([other, end]);
            }
            continue;
          }
          if (frontage && safeAccess(frontage.point, end)) {
            paths.push([...frontage.access, end]);
            continue;
          }
          const node = bankNode(end, null, true);
          if (node < 0 || !Number.isFinite(cost[node]) || distance(point(node), end) > M.hypot(dx, dy) * 1.8) continue;
          const tail = point(node);
          if (!safeAccess(tail, end)) continue;
          const points = pathTo(node);
          if (distance(points.at(-1), end) > 1e-8) points.push(end);
          paths.push(points);
        }
        for (const [arm, points] of paths.entries()) corridors.push({ ...route, id: route.id + "-approach-" + arm, sourceId: route.id, points });
      }
      if (recipe.era === "industrial" && recipe.eraPrepared && !recipe.fortification && !corridors.some((route) => route.kind === "rail")) {
        // An industrial-age railway arrives on a straight, dry, gently graded
        // line; choose the bearing that best follows the main highway.
        const dist = (p: any, q: any) => M.hypot((p.column - q.column) * metric.column, (p.row - q.row) * metric.row);
        const roads = corridors.filter((route) => route.kind === "road" && route.points?.length > 1 && !route.stationAccess);
        const main = roads.map((route) => ({ route, length: route.points.slice(1).reduce((sum: any, p: any, i: any) => sum + dist(p, route.points[i]), 0) })).sort((a, z) => z.length - a.length)[0];
        const far = main ? main.route.points.reduce((best: any, p: any) => dist(p, c) > dist(best, c) ? p : best, main.route.points[0]) : null;
        const preferred = far ? M.atan2((far.row - c.row) * metric.row, (far.column - c.column) * metric.column) : 0;
        const inside = (p: any) => p.column >= b.west && p.column <= b.east && p.row >= b.north && p.row <= b.south;
        let best = null;
        for (let k = 0; k < 36; k++) {
          const angle = k * M.PI / 18, d = { x: M.cos(angle), y: M.sin(angle) }, at = (t: any) => ({ column: c.column + d.x * t / metric.column, row: c.row + d.y * t / metric.row });
          let ok = true, t = r * 0.38, previous = elevationAt(surface, at(t)), end = null;
          for (; ok; t += 0.02) {
            const p = at(t);
            if (!inside(p)) { end = at(t - 0.02); break; }
            const height = elevationAt(surface, p);
            if (!isDry(surface, p) || M.abs(height - previous) > 0.02 * 1e3 * 0.03 || channels.some((ch: any) => {
              const near = distanceToLine(p, ch.points, metric);
              return near.distance < near.widthMetres / 2e3 + 0.012;
            })) ok = false;
            previous = height;
          }
          if (!ok || !end || dist(end, c) < r * 1.8) continue;
          const turn = M.abs(M.atan2(M.sin(angle - preferred), M.cos(angle - preferred)));
          const score = turn + (main ? 0 : 0);
          if (!best || score < best.score) best = { score, end, angle };
        }
        if (best) corridors.push({ id: recipe.id + "-railway-1", kind: "rail", points: [{ ...c }, best.end], synthesized: true });
      }
      const railwayStations = [];
      let railwayStatus = null;
      if (["industrial", "contemporary"].includes(recipe.era)) {
        const half = M.max(0.075, M.min(0.16, 0.055 + M.sqrt((recipe.population?.estimate || 1e3) / 1e5) * 0.035)), candidates2 = [], regional = corridors.filter((route) => route.kind === "rail"), approachRadius = r * 1.45, arms: any = [], localRailIndices = [];
        for (const route of regional) {
          const reverse = distance(route.points.at(-1), c) < distance(route.points[0], c), sequence = reverse ? route.points.slice().reverse() : route.points.slice();
          if (distance(sequence[0], c) > r * 0.2) continue;
          const corridorIndex = corridors.indexOf(route);
          localRailIndices.push(corridorIndex);
          let index2 = 1;
          while (index2 < sequence.length - 1 && distance(sequence[index2], c) < approachRadius) index2++;
          let portal = sequence[index2];
          if (distance(portal, c) > approachRadius) {
            let low = 0, high = 1;
            for (let k = 0; k < 36; k++) {
              const t = (low + high) / 2;
              if (distance(interpolate(sequence[index2 - 1], sequence[index2], t), c) < approachRadius) low = t;
              else high = t;
            }
            portal = interpolate(sequence[index2 - 1], sequence[index2], (low + high) / 2);
          }
          const outer = [portal, ...sequence.slice(index2).filter((p: any, k: any) => k || distance(p, portal) > 1e-8)];
          if (outer.length < 2) continue;
          const length2 = distance(outer[0], outer[1]);
          arms.push({ route, corridorIndex, reverse, outer, inward: {
            x: (outer[0].column - outer[1].column) * metric.column / length2,
            y: (outer[0].row - outer[1].row) * metric.row / length2
          } });
        }
        const axis = form.axisRadians, u = { x: M.cos(axis), y: M.sin(axis) }, v = { x: -M.sin(axis), y: M.cos(axis) }, atCity = (along: any, across: any) => ({ column: c.column + (u.x * along + v.x * across) / metric.column, row: c.row + (u.y * along + v.y * across) / metric.row });
        if (arms.length) for (const along of [-0.65, -0.45, -0.28, 0.28, 0.45, 0.65]) for (const across of [0, -0.1, 0.1])
          candidates2.push({ p: atCity(along * r, across * r * form.crossScale), ux: u.x, uy: u.y, score: M.abs(M.abs(along) - 0.45) + M.abs(across) * 0.3 });
        if (arms.length && recipe.era === "industrial") for (const arm of arms) {
          // A terminus on the incoming line itself: the track arrives straight
          // and the station sits where the line meets the built-up edge.
          const d = { x: -arm.inward.x, y: -arm.inward.y }, n = { x: -d.y, y: d.x };
          for (const dist of [0.42, 0.55, 0.7, 0.85, 1.0, 1.15]) for (const off of [0, 0.08, -0.08, 0.16, -0.16])
            candidates2.push({ p: { column: c.column + (d.x * dist * r + n.x * off * r) / metric.column, row: c.row + (d.y * dist * r + n.y * off * r) / metric.row },
              ux: d.x, uy: d.y, score: 0.6 + M.abs(dist - 0.7) * 0.5 + M.abs(off) });
          for (const along of [-0.85, -0.75, 0.75, 0.85]) for (const across of [0, -0.2, 0.2, -0.3, 0.3])
            candidates2.push({ p: atCity(along * r, across * r * form.crossScale), ux: u.x, uy: u.y, score: 1.2 + M.abs(across) });
        }
        const railBridges = bridges.filter((bridge: any) => bridge.kind === "rail"), bridgeAt = (p: any) => railBridges.find((bridge: any) => distanceToLine(p, bridge.points, metric).distance < 4e-3), railHeight = (p: any) => {
          const bridge = bridgeAt(p);
          if (!bridge) return elevationAt(surface, p);
          const length2 = distance(...bridge.points), t = length2 > 1e-8 ? clamp(distance(p, bridge.points[0]) / length2, 0, 1) : 0;
          return bridge.bankHeightsMetres[0] * (1 - t) + bridge.bankHeightsMetres[1] * t;
        };
        const safeRail: any = (a: any, z: any) => {
          if (crossesReserved(a, z) || blockedByMasonry(a, z, nominalWidths.arterial * 0.65)) return false;
          if (bins(a, z).some((key2) => (waterBins.get(key2) || []).some(({ a: c2, z: d }: any) => {
            const hit = crossing(a, z, c2, d);
            return hit && !bridgeAt(hit);
          }))) return false;
          const length2 = distance(a, z), steps = M.max(2, M.ceil(length2 / 0.02));
          let previous = railHeight(a);
          for (let k = 0; k <= steps; k++) {
            const p = interpolate(a, z, k / steps), height = railHeight(p), bridge = bridgeAt(p);
            if (!bridge && !isDry(surface, p) || k && M.abs(height - previous) / (M.max(length2 / steps, 1e-4) * 1e3) > 0.035 || !bridge && channels.some((ch: any) => {
              const near = distanceToLine(p, ch.points, metric);
              return near.distance < near.widthMetres / 2e3 + 8e-3;
            })) return false;
            previous = height;
          }
          return true;
        };
        const validAlignment = (curve2: any, outer: any, pad: any) => {
          const edges = curve2.slice(1).map((p: any, k: any) => edgeBounds(curve2[k], p)), candidates3 = boundsCandidates(edges);
          for (let i = 0; i < edges.length; i++) {
            const a = curve2[i], z = curve2[i + 1];
            if (distance(a, z) < 1e-8 || inPolygon(a, pad) || inPolygon(z, pad) || pad.some((p: any, k: any) => crossing(a, z, p, pad[(k + 1) % pad.length]))) return false;
            for (const j of candidates3(edges[i])) if (j > i + 1) {
              const p = curve2[j], q = curve2[j + 1];
              if (crossing(a, z, p, q) || [a, z].some((v2) => distanceToLine(v2, [p, q], metric).distance < 1e-8) || [p, q].some((v2) => distanceToLine(v2, [a, z], metric).distance < 1e-8)) return false;
            }
          }
          const points = [outer[1], ...curve2];
          for (let i = 1; i < points.length - 1; i++) {
            const a = points[i - 1], p = points[i], z = points[i + 1], x1 = (p.column - a.column) * metric.column, y1 = (p.row - a.row) * metric.row, x2 = (z.column - p.column) * metric.column, y2 = (z.row - p.row) * metric.row, first = M.hypot(x1, y1), last = M.hypot(x2, y2), cross = M.abs(x1 * y2 - y1 * x2);
            if (first < 1e-8 || last < 1e-8 || (x1 * x2 + y1 * y2) / (first * last) < M.cos(M.PI / 12) || cross > 1e-10 && first * last * M.hypot(x1 + x2, y1 + y2) / (2 * cross) < 0.15) return false;
          }
          return true;
        };
        const aligned: any = (candidate: any, ux: any, uy: any, pad: any) => {
          const routes = [];
          for (const arm of arms) {
            const portal = arm.outer[0], side = (portal.column - candidate.column) * metric.column * ux + (portal.row - candidate.row) * metric.row * uy < 0 ? -1 : 1, throat = { column: candidate.column + ux * side * (half + 0.16) / metric.column, row: candidate.row + uy * side * (half + 0.16) / metric.row }, buffer = { column: candidate.column - ux * side * (half + 0.03) / metric.column, row: candidate.row - uy * side * (half + 0.03) / metric.row }, terminal = { x: -ux * side, y: -uy * side };
            const curveBetween: any = (start: any, end: any, entry: any, exit: any) => {
              const length2 = distance(start, end);
              for (const tension of [0.32, 0.48, 0.64]) {
                const first = { column: start.column + entry.x * length2 * tension / metric.column, row: start.row + entry.y * length2 * tension / metric.row }, last = { column: end.column - exit.x * length2 * tension / metric.column, row: end.row - exit.y * length2 * tension / metric.row }, count = M.max(20, M.ceil(length2 / 0.035)), points2: any = [];
                for (let k = 0; k <= count; k++) {
                  const t = k / count, q = 1 - t;
                  points2.push({
                    column: q * q * q * start.column + 3 * q * q * t * first.column + 3 * q * t * t * last.column + t * t * t * end.column,
                    row: q * q * q * start.row + 3 * q * q * t * first.row + 3 * q * t * t * last.row + t * t * t * end.row
                  });
                }
                const curved2 = points2.slice(1, -1).every((p: any, k: any) => {
                  const a: any = points2[k], z: any = points2[k + 2], x1 = (p.column - a.column) * metric.column, y1 = (p.row - a.row) * metric.row, x2 = (z.column - p.column) * metric.column, y2 = (z.row - p.row) * metric.row, cross = M.abs(x1 * y2 - y1 * x2);
                  return cross < 1e-10 || M.hypot(x1, y1) * M.hypot(x2, y2) * M.hypot(x1 + x2, y1 + y2) / (2 * cross) >= 0.15;
                });
                if (curved2 && points2.slice(1).every((p: any, k: any) => safeRail(points2[k], p))) return points2;
              }
              return null;
            };
            const crossings2 = railBridges.filter((bridge: any) => distanceToLine(bridge.center, arm.route.points, metric).distance < 1e-6 && distance(bridge.center, c) < approachRadius).sort((a: any, z: any) => distance(portal, a.center) - distance(portal, z.center)), curve2 = [portal];
            let direction = arm.inward;
            for (const bridge of crossings2) {
              const banks = distance(curve2.at(-1), bridge.points[0]) < distance(curve2.at(-1), bridge.points[1]) ? bridge.points : bridge.points.slice().reverse(), span = distance(...banks), axis2 = { x: (banks[1].column - banks[0].column) * metric.column / span, y: (banks[1].row - banks[0].row) * metric.row / span }, approach2 = curveBetween(curve2.at(-1), banks[0], direction, axis2);
              if (!approach2 || !safeRail(...banks)) return null;
              curve2.push(...approach2.slice(1), banks[1]);
              direction = axis2;
            }
            const approach = curveBetween(curve2.at(-1), throat, direction, terminal);
            if (!approach || !safeRail(throat, candidate) || !safeRail(candidate, buffer)) return null;
            curve2.push(...approach.slice(1), candidate, buffer);
            if (!validAlignment(curve2, arm.outer, pad)) return null;
            const inward = curve2.slice().reverse().concat(arm.outer.slice(1)), points = arm.reverse ? inward.slice().reverse() : inward;
            routes.push({ ...arm.route, points, localAlignment: true });
          }
          return routes;
        };
        candidates2.sort((a, z) => a.score - z.score);
        for (const candidate of candidates2) {
          const { p, ux, uy } = candidate;
          for (const side of [-1, 1]) {
            const at = (x: any, y: any) => ({ column: p.column + (ux * x - uy * y * side) / metric.column, row: p.row + (uy * x + ux * y * side) / metric.row }), rect = (left: any, right: any, near: any, far: any) => [[left, near], [right, near], [right, far], [left, far]].map(([x, y]) => at(x, y)), points = rect(-half, half, 4e-3, 0.08), entrance = at(0, 0.08), building = rect(-half * 0.45, half * 0.45, 0.03, 0.051), freightShed = rect(half * 0.5, half * 0.93, 0.029, 0.061), platform = rect(-half, half, 6e-3, 0.019), crossesPad = (x: any, y: any) => inPolygon(x, points) || inPolygon(y, points) || points.some((v2, k) => crossing(x, y, v2, points[(k + 1) % points.length]));
            if (points.some((v2, k) => !safeAccess(v2, points[(k + 1) % points.length])) || !safeAccess(points[0], points[2]) || Array.from({ length: 7 }, (_, k) => 0.014 + k * 0.01).some((y) => !safeAccess(at(-half, y), at(half, y))) || reservedCompounds.some((compound: any) => compound.points.some((v2: any) => inPolygon(v2, points))) || corridors.some((route) => route.kind === "road" && route.points.slice(1).some((v2: any, k: any) => crossesPad(route.points[k], v2))) || recipe.harbor?.reservedLand && (points.some((v2) => inPolygon(v2, recipe.harbor.reservedLand)) || recipe.harbor.reservedLand.some((v2: any, k: any) => crossesPad(v2, recipe.harbor.reservedLand[(k + 1) % recipe.harbor.reservedLand.length])))) continue;
            const frontage = streetFrontage(entrance, M.max(0.3, r * 0.28));
            let access = null;
            if (frontage) access = [frontage.point, entrance];
            else {
              const node = bankNode(entrance);
              if (node >= 0 && Number.isFinite(cost[node]) && distance(point(node), entrance) < M.hypot(dx, dy) * 1.8 && safeAccess(point(node), entrance)) access = pathTo(node).concat(entrance);
            }
            if (!access || access.slice(1).some((v2: any, k: any) => inPolygon(access[k], points) || points.some((q, j) => {
              const hit = crossing(access[k], v2, q, points[(j + 1) % points.length]);
              return hit && distance(hit, entrance) > 1e-7;
            }))) continue;
            const routes = aligned(p, ux, uy, points);
            if (!routes) continue;
            for (const [i, route] of routes.entries()) corridors[arms[i].corridorIndex] = route;
            const id = recipe.id + "-railway-station", accessId = id + "-access";
            corridors.push({ id: accessId, kind: "road", stationAccess: true, points: access });
            railwayStations.push({
              id,
              routeId: routes[0].id,
              routeIds: routes.map((route: any) => route.id),
              name: (recipe.name || "\u5F53\u5730") + "\u7AD9",
              points,
              platforms: [platform],
              building,
              freightShed,
              railPoint: { column: p.column, row: p.row },
              entrance,
              accessId,
              access
            });
            break;
          }
          if (railwayStations.length) break;
        }
        if (localRailIndices.length && !railwayStations.length) {
          railwayStatus = { state: "unconnected", reason: "no-feasible-station" };
          for (const arm of arms) corridors[arm.corridorIndex] = {
            ...arm.route,
            points: arm.reverse ? arm.outer.slice().reverse() : arm.outer
          };
        }
        const retained = new Set(arms.map((arm: any) => arm.corridorIndex));
        for (const index2 of localRailIndices.slice().reverse()) if (!retained.has(index2)) corridors.splice(index2, 1);
      }
      useRoadWidth(nominalWidths.arterial);
      for (const [i, bridge] of bridges.entries()) {
        if (bridge.kind === "rail") continue;
        if (crossesReserved(...bridge.points) || blockedBridgeByMasonry(bridge)) continue;
        if (corridors.some((route) => route.kind === "road" && bridge.points.every((p: any) => distanceToLine(p, route.points, metric).distance < 1e-7))) continue;
        const bankPaths: any = bridge.points.map((bank: any, k: any) => {
          const frontage = streetFrontage(bank, r * 0.7);
          if (frontage && frontage.distance < r * 0.7) return [...frontage.access, bank];
          const node = bankNode(bank, bridge.points[1 - k], true);
          if (node < 0 || !Number.isFinite(cost[node]) || !safeAccess(point(node), bank)) return null;
          return pathTo(node).concat(bank);
        });
        if (bankPaths.every(Boolean) && !bankPaths.some((points: any, k: any) => points.some((p: any) => distance(p, bridge.points[1 - k]) < 1e-7))) {
          corridors.push({
            id: bridge.routeId + "-bridge-" + i,
            sourceId: bridge.routeId,
            kind: "road",
            points: bankPaths[0].concat(bankPaths[1].slice().reverse())
          });
          continue;
        }
        const a = bankNode(bridge.points[0], bridge.points[1], true), z = bankNode(bridge.points[1], bridge.points[0], true);
        if (a < 0 || z < 0 || !Number.isFinite(cost[a]) || !Number.isFinite(cost[z]) || !bridgeEdges.has(a + ":" + z)) continue;
        if (chainTo(a).includes(z) || chainTo(z).includes(a)) continue;
        corridors.push({
          id: bridge.routeId + "-bridge-" + i,
          sourceId: bridge.routeId,
          kind: "road",
          points: pathTo(a).concat(bridge.points, pathTo(z).slice().reverse())
        });
      }
      useRoadWidth(nominalWidths.collector);
      const roads = [], used = /* @__PURE__ */ new Set(), ruralSettlements: any = [];
      const arable = (p: any) => p.column > b.west && p.column < b.east && p.row > b.north && p.row < b.south && isDry(surface, p) && sample(slopes, n, n, b, p.row, p.column) < 0.13 && !occupied(p) && !insideCity(p) && !channels.some((ch: any) => {
        const near = distanceToLine(p, ch.points, metric);
        return near.distance < near.widthMetres / 2e3 + 0.035;
      }), croftGround = (p: any) => {
        if (distance(p, c) < r * 1.45 || distance(p, c) > r * 3.9 || sample(slopes, n, n, b, p.row, p.column) > 0.07) return false;
        for (let k = 0; k < 16; k++) {
          const angle = k * M.PI / 8, q = { column: p.column + M.cos(angle) * 0.13 / metric.column, row: p.row + M.sin(angle) * 0.13 / metric.row };
          if (!arable(q) || sample(slopes, n, n, b, q.row, q.column) > 0.085) return false;
        }
        return true;
      }, candidates = [];
      for (let y = 2; y < n - 2; y += 2) for (let x = 2; x < n - 2; x += 2) {
        const node = y * n + x, p = point(node);
        if (!Number.isFinite(cost[node]) || !croftGround(p)) continue;
        let cultivable = 0;
        for (const reach of [0.3, 0.6, 0.95]) for (let k = 0; k < 12; k++) {
          const angle = k * M.PI / 6, q = { column: p.column + M.cos(angle) * reach / metric.column, row: p.row + M.sin(angle) * reach / metric.row };
          if (arable(q)) cultivable++;
        }
        if (cultivable < 23) continue;
        candidates.push({ node, score: cultivable / 36 - sample(slopes, n, n, b, p.row, p.column) * 2 - 0.018 * distance(p, c) / r + random(seed, 67100 + node) * 0.16 });
      }
      candidates.sort((a, b2) => b2.score - a.score || a.node - b2.node);
      const settlementCount = M.max(2, M.min(10, M.ceil(M.sqrt((recipe.population?.estimate || 1e3) / 1e3))));
      for (const candidate of candidates) {
        if (ruralSettlements.length >= settlementCount) break;
        const p = point(candidate.node);
        if (ruralSettlements.some((site: any) => distance(site.center, p) < M.max(0.85, r * 0.72))) continue;
        const delta = 0.025, gx = elevationAt(surface, { ...p, column: p.column + delta / metric.column }) - elevationAt(surface, { ...p, column: p.column - delta / metric.column }), gy = elevationAt(surface, { ...p, row: p.row + delta / metric.row }) - elevationAt(surface, { ...p, row: p.row - delta / metric.row }), axisRadians = sample(slopes, n, n, b, p.row, p.column) > 0.015 ? M.atan2(gx, -gy) : form.axisRadians + (random(seed, 67200 + candidate.node) - 0.5) * 0.65, u = { x: M.cos(axisRadians), y: M.sin(axisRadians) }, v = { x: -u.y, y: u.x }, at = (x: any, y: any) => ({ column: p.column + (u.x * x + v.x * y) / metric.column, row: p.row + (u.y * x + v.y * y) / metric.row }), id = "country-settlement-" + ruralSettlements.length, variant = M.floor(random(seed, 67300 + candidate.node) * 4), size = 0.82 + random(seed, 67301 + candidate.node) * 0.34, lengthScale = 0.86 + random(seed, 67303 + candidate.node) * 0.3, depthScale = 0.86 + random(seed, 67304 + candidate.node) * 0.28, shear = (random(seed, 67305 + candidate.node) - 0.5) * 0.3, local = (x: any, y: any) => at((x * lengthScale + y * shear) * size, y * depthScale * size), lane = (name: any, points: any) => ({ id: id + "-" + name, kind: "road", local: true, points: points.map(([x, y]: any) => local(x, y)) }), layout = ["street-village", "green-village", "fork-village", "courtyard-clusters"][variant], common = (variant === 1 ? [[-0.021, -0.013], [0.022, -9e-3], [4e-3, 0.025]] : variant === 0 ? [[-0.02, 0.022], [8e-3, 0.022], [8e-3, 0.045], [-0.02, 0.045]] : variant === 2 ? [[-5e-3, -0.039], [0.021, -0.039], [0.021, -0.017], [-5e-3, -0.017]] : [[-0.016, -0.012], [0.01, -0.012], [0.01, 0.011], [-0.016, 0.011]]).map(([x, y]) => local(x, y)), localLanes = variant === 0 ? [
          lane("street", [[-0.1, -6e-3], [-0.025, 5e-3], [0.035, -2e-3], [0.1, 0.015]]),
          lane("back-lane", [[0.035, -2e-3], [0.048, -0.055], [0.083, -0.067]])
        ] : variant === 1 ? [
          lane("green-west", [[-0.035, -0.025], [4e-3, 0.04]]),
          lane("green-east", [[4e-3, 0.04], [0.04, -0.022]]),
          lane("green-north", [[0.04, -0.022], [-0.035, -0.025]]),
          lane("approach", [[-0.1, -0.035], [-0.035, -0.025]]),
          lane("croft-lane", [[0.04, -0.022], [0.095, -0.046]])
        ] : variant === 2 ? [
          lane("street", [[-0.095, -0.018], [-0.024, 2e-3], [0.044, 0.03], [0.091, 0.018]]),
          lane("fork", [[-0.024, 2e-3], [-0.046, -0.055], [-0.024, -0.085]]),
          lane("croft-lane", [[0.044, 0.03], [0.035, 0.083]])
        ] : [
          lane("street", [[-0.095, 0.026], [-0.028, 0.026], [0.035, 0.026], [0.084, -4e-3]]),
          lane("west-court", [[-0.028, 0.026], [-0.047, -0.022], [-0.082, -0.044]]),
          lane("east-court", [[0.035, 0.026], [0.043, -0.025], [0.08, -0.044]])
        ], householdTarget = (variant === 1 ? 12 : variant === 0 ? 10 : 8) + M.floor(random(seed, 67302 + candidate.node) * 9);
        if (localLanes.some((lane2) => lane2.points.slice(1).some((q: any, i: any) => !safeAccess(lane2.points[i], q)))) continue;
        let croftsFit = true;
        for (const lane2 of localLanes) for (let i = 1; i < lane2.points.length; i++) {
          const a = lane2.points[i - 1], z = lane2.points[i], length2 = distance(a, z), nx = -(z.row - a.row) * metric.row / length2, ny = (z.column - a.column) * metric.column / length2;
          for (let t = 0; t <= 1 && croftsFit; t += 0.25) for (const side of [-1, 1]) {
            const q = { column: a.column + (z.column - a.column) * t + nx * 0.055 * side / metric.column, row: a.row + (z.row - a.row) * t + ny * 0.055 * side / metric.row };
            if (!arable(q) || sample(slopes, n, n, b, q.row, q.column) > 0.085) {
              croftsFit = false;
              break;
            }
          }
        }
        if (!croftsFit) continue;
        let chain = chainTo(candidate.node);
        while (chain.length > 1 && distance(point(chain.at(-1)), p) < 0.13) chain.pop();
        const tail = point(chain.at(-1)), prefix = pathTo(chain.at(-1)), touchesCommon = (a: any, z: any) => inPolygon(a, common) || inPolygon(z, common) || common.some((q, i) => crossing(a, z, q, common[(i + 1) % common.length]));
        if (prefix.slice(1).some((q: any, i: any) => touchesCommon(prefix[i], q))) continue;
        const entrances = localLanes.flatMap((lane2) => [lane2.points[0], lane2.points.at(-1)]).filter((q) => safeAccess(tail, q) && !touchesCommon(tail, q)).sort((a, z) => distance(tail, a) - distance(tail, z));
        if (!entrances.length) continue;
        const entrance = entrances[0];
        let run: any = [], approachId = null, anchor = anchors.get(chain[0]);
        const flush: any = () => {
          if (run.length > 1) {
            approachId = id + "-approach-" + roads.length;
            roads.push({ id: approachId, kind: "road", local: true, points: run });
          }
          run = [];
        };
        for (let i = 1; i < chain.length; i++) {
          const a = chain[i - 1], z = chain[i], key2 = [M.min(a, z), M.max(a, z)].join(":");
          if (used.has(key2)) {
            flush();
            anchor = null;
            continue;
          }
          used.add(key2);
          if (!run.length) {
            if (anchor) run.push(...anchor);
            run.push(point(a));
          }
          const bridge = bridgeEdges.get(a + ":" + z);
          if (bridge) run.push(...bridge);
          run.push(point(z));
          anchor = null;
        }
        if (!run.length) run.push(tail);
        if (distance(run.at(-1), entrance) > 1e-8) run.push(entrance);
        flush();
        roads.push(...localLanes);
        ruralSettlements.push({ id, center: p, entrance, axisRadians, layout, householdTarget, common, localLanes, roadId: approachId, access: prefix.concat(entrance) });
      }
      for (const route of [...roads, ...corridors].filter((route2) => route2.kind === "road")) {
        const points = [];
        for (const p of route.points) if (!points.length || distance(points.at(-1), p) > 1e-8) points.push(p);
        route.points = points;
      }
      const graph = /* @__PURE__ */ new Map(), key = (p: any) => `${round(p.column)}:${round(p.row)}`;
      for (const route of [...roads, ...corridors].filter((r2) => r2.kind === "road")) for (let i = 1; i < route.points.length; i++) {
        const a = key(route.points[i - 1]), z = key(route.points[i]);
        if (!graph.has(a)) graph.set(a, /* @__PURE__ */ new Set());
        if (!graph.has(z)) graph.set(z, /* @__PURE__ */ new Set());
        graph.get(a).add(z);
        graph.get(z).add(a);
      }
      const safeCurve = (a: any, z: any, width: any) => {
        if (crossesWater(a, z) || crossesReserved(a, z) || blockedByMasonry(a, z, width) || !waterClear(a, z, width)) return false;
        const length2 = distance(a, z);
        if (length2 < 1e-6) return true;
        if (M.abs(elevationAt(surface, a) - elevationAt(surface, z)) / (length2 * 1e3) > 0.12) return false;
        const steps = M.max(4, M.ceil(length2 / 0.025));
        let previous = elevationAt(surface, a);
        for (let k = 1; k <= steps; k++) {
          const p = interpolate(a, z, k / steps), height = elevationAt(surface, p);
          if (!isDry(surface, p) || M.abs(height - previous) / (length2 / steps * 1e3) > 0.12 || channels.some((ch: any) => {
            const near = distanceToLine(p, ch.points, metric);
            return near.distance < near.widthMetres / 2e3 + 0.01;
          })) return false;
          previous = height;
        }
        return true;
      };
      const portalVertices = new Set(gateStreets.flatMap((street: any) => street.points.map(key)));
      const curve = (route: any) => {
        if (route.kind !== "road" || route.points.length < 3) return route;
        const width = roadWidth(route);
        const fixed = (p: any) => graph.get(key(p))?.size !== 2 || portalVertices.has(key(p)) || bridges.some((bridge: any) => distanceToLine(p, bridge.points, metric).distance < 0.035);
        const points = [route.points[0]];
        for (let i = 1; i < route.points.length; ) {
          let far = i;
          while (far + 1 < route.points.length && !fixed(route.points[far]) && distance(route.points[i - 1], route.points[far + 1]) < 0.38 && safeCurve(points.at(-1), route.points[far + 1], width)) far++;
          points.push(route.points[far]);
          i = far + 1;
        }
        const out = [points[0]];
        for (let i = 1; i < points.length - 1; i++) {
          const a = points[i - 1], p = points[i], z = points[i + 1];
          if (fixed(p)) {
            out.push(p);
            continue;
          }
          const first = interpolate(p, a, 0.42), last = interpolate(p, z, 0.42), arc = [first];
          for (let k = 1; k <= 5; k++) {
            const t = k / 5, q = 1 - t;
            arc.push({ column: q * q * first.column + 2 * q * t * p.column + t * t * last.column, row: q * q * first.row + 2 * q * t * p.row + t * t * last.row });
          }
          if (safeCurve(out.at(-1), first, width) && arc.slice(1).every((q, k) => safeCurve(arc[k], q, width))) out.push(...arc);
          else out.push(p);
        }
        out.push(points.at(-1));
        return { ...route, points: out };
      };
      const villageFrontages = new Set(ruralSettlements.flatMap((village: any) => village.localLanes));
      const curved = (route: any) => {
        if (villageFrontages.has(route)) return route;
        const result = curve(route), points = [];
        for (const p of result.points) if (!points.length || distance(points.at(-1), p) > 1e-8) points.push(p);
        return { ...result, points };
      };
      const finalCorridors = corridors.map(curved), ruralRoads = roads.map(curved), fieldRecipe = { ...recipe, localSite: { form, ruralSettlements, urbanEnclosures: enclosures }, transport: { ...recipe.transport, corridors: [...finalCorridors, ...ruralRoads] } }, proposedFields = fields(fieldRecipe, surface, slopes, metric, channels, seed), byHolding = /* @__PURE__ */ new Map();
      for (const field of proposedFields) {
        if (!byHolding.has(field.holdingId)) byHolding.set(field.holdingId, []);
        byHolding.get(field.holdingId).push(field);
      }
      const crops = proposedFields.filter((field) => field.lines.length > 1).map((field) => {
        const points = field.lines[0].concat(field.lines.at(-1).slice().reverse());
        return { points, bounds: polygonBounds(points) };
      }), cropCandidates = boundsCandidates(crops.map((crop) => crop.bounds)), cityCandidates = boundsCandidates(enclosureBounds), cropFree = (a: any, z: any) => !cropCandidates(edgeBounds(a, z)).some((i: any) => {
        const poly = crops[i].points;
        return inPolygon(a, poly) || inPolygon(z, poly) || poly.some((q: any, j: any) => crossing(a, z, q, poly[(j + 1) % poly.length]));
      }), trackEdge = (a: any, z: any) => {
        if (insideCity(a) || insideCity(z) || !safeAccess(a, z, 1.8) || !cropFree(a, z)) return false;
        const half = 9e-4, length2 = distance(a, z);
        if (length2 < 1e-12) return true;
        const nx = -(z.row - a.row) * metric.row / length2 * half / metric.column, ny = (z.column - a.column) * metric.column / length2 * half / metric.row, strip = [[a.column + nx, a.row + ny], [z.column + nx, z.row + ny], [z.column - nx, z.row - ny], [a.column - nx, a.row - ny]], bounds = {
          west: M.min(a.column, z.column) - half / metric.column,
          east: M.max(a.column, z.column) + half / metric.column,
          north: M.min(a.row, z.row) - half / metric.row,
          south: M.max(a.row, z.row) + half / metric.row
        };
        return !cityCandidates(bounds).some((i: any) => {
          const polygon = enclosures[i];
          return import_polygon_clipping.default.intersection([strip], [polygon.map((p: any) => [p.column, p.row])]).length || [a, z].some((p) => distanceToLine(p, polygon.concat(polygon[0]), metric).distance < half);
        });
      }, usableRoutes = [...finalCorridors, ...ruralRoads].filter((route) => route.kind === "road"), farmland = [];
      for (const [holdingId, group] of byHolding) {
        group.sort((a: any, z: any) => a.stripIndex - z.stripIndex);
        const middleIndex = M.floor(group.length / 2), middle = group[middleIndex], entrance = middle.access.at(-1), headCenter = (points2: any) => ({ column: points2.reduce((sum: any, p: any) => sum + p.column, 0) / points2.length, row: points2.reduce((sum: any, p: any) => sum + p.row, 0) / points2.length }), side = distance(headCenter(middle.headlands[0]), entrance) < distance(headCenter(middle.headlands[1]), entrance) ? 0 : 1, headlands = group.map((field: any) => headCenter(field.headlands[side])), waypoints = [headlands[0], headlands.at(-1)], candidates2 = [];
        if (headlands.some((p: any, i: any) => i && !trackEdge(headlands[i - 1], p))) continue;
        for (const route of usableRoutes) for (let i = 1; i < route.points.length; i++) {
          const a = route.points[i - 1], z = route.points[i], dx2 = (z.column - a.column) * metric.column, dy2 = (z.row - a.row) * metric.row, t = clamp(((entrance.column - a.column) * metric.column * dx2 + (entrance.row - a.row) * metric.row * dy2) / (dx2 * dx2 + dy2 * dy2 || 1), 0, 1), projection = interpolate(a, z, t);
          for (const q of insideCity(projection) ? [a, z] : [projection]) {
            const length2 = distance(q, entrance);
            if (length2 < 1.8 && !insideCity(q)) candidates2.push({ q, length: length2 });
          }
        }
        candidates2.sort((a, z) => a.length - z.length);
        let access = null;
        for (const candidate of candidates2.slice(0, 64)) {
          if (trackEdge(candidate.q, entrance)) {
            access = [candidate.q, entrance];
            break;
          }
          for (const waypoint of waypoints) if (trackEdge(candidate.q, waypoint) && trackEdge(waypoint, entrance)) {
            access = [candidate.q, waypoint, entrance];
            break;
          }
          if (access) break;
        }
        if (!access) continue;
        const traversal = access.concat(headlands.slice(0, middleIndex + 1).reverse(), headlands.slice(1)), points = [];
        if (traversal.some((p, i) => i && !trackEdge(traversal[i - 1], p))) continue;
        for (const p of traversal) if (!points.length || distance(p, points.at(-1)) > 1e-8) points.push(p);
        if (points.length < 2) continue;
        const track = { id: "field-track-" + holdingId, kind: "road", local: true, fieldTrack: true, holdingId, points };
        ruralRoads.push(track);
        usableRoutes.push(track);
        farmland.push(...group.map((field: any) => ({ ...field, access })));
      }
      // ---- 星球推演：城郊田地 —— 取代围绕村落的孤立条田。近城墙一圈菜园果园，沿出城道路两侧成片铺开大田，越远越稀 ----
      {
        const palette = window.WorldAtlasCityCharacter.mapPalette, K = (p: any) => ({ x: (p.column - c.column) * metric.column, y: (p.row - c.row) * metric.row }), G2 = (q: any) => ({ column: c.column + q.x / metric.column, row: c.row + q.y / metric.row });
        const rnd = (salt: any) => random(seed, 91000 + salt);
        const inPoly = (p: any, poly: any) => { let yes = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], z = poly[j]; if ((a.y > p.y) !== (z.y > p.y) && p.x < (z.x - a.x) * (p.y - a.y) / (z.y - a.y) + a.x) yes = !yes; } return yes; };
        const segDist = (p: any, a: any, z: any) => { const dx = z.x - a.x, dy = z.y - a.y, L = dx * dx + dy * dy, t = L ? M.max(0, M.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return M.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); };
        const encl = enclosures.map((poly: any) => poly.map(K)).filter((poly: any) => poly.length >= 3);
        const cdMemo = new Map(), cityDist = (p: any) => { const key = M.round(p.x / 0.006) * 100003 + M.round(p.y / 0.006); let v = cdMemo.get(key); if (v === undefined) { v = cityDistRaw(p); cdMemo.set(key, v); } return v; };
        const encBox = encl.map((poly: any) => ({ x0: M.min(...poly.map((q: any) => q.x)), x1: M.max(...poly.map((q: any) => q.x)), y0: M.min(...poly.map((q: any) => q.y)), y1: M.max(...poly.map((q: any) => q.y)) }));
        const cityDistRaw = (p: any) => { if (!encl.length) return M.max(0, M.hypot(p.x, p.y) - r * 0.85); let d = 1e9; for (let k = 0; k < encl.length; k++) { const poly = encl[k], bx = encBox[k], gap = M.max(bx.x0 - p.x, p.x - bx.x1, bx.y0 - p.y, p.y - bx.y1, 0); if (gap >= d) continue; if (gap === 0 && inPoly(p, poly)) return 0; for (let i = 0; i < poly.length; i++) d = M.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length])); } return d; };
        // 河道线段（公里坐标，带半宽与外包框）：用于“田不跨河”和“乡道连接段不过河”
        const riverSegs: any = []; for (const ch of channels) for (let i = 1; i < ch.points.length; i++) { const a = K(ch.points[i - 1]), z = K(ch.points[i]), hw = ((ch.points[i].widthMetres || ch.widthMetres || 8) / 2e3) + 0.006; riverSegs.push({ a, z, hw, x0: M.min(a.x, z.x) - hw, x1: M.max(a.x, z.x) + hw, y0: M.min(a.y, z.y) - hw, y1: M.max(a.y, z.y) + hw }); }
        const segX = (p1: any, p2: any, p3: any, p4: any) => { const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x); if (M.abs(d) < 1e-12) return false; const u = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d, v = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d; return u >= 0 && u <= 1 && v >= 0 && v <= 1; };
        const crossesRiver: any = (poly: any, closed: any) => { const xs = poly.map((q: any) => q.x), ys = poly.map((q: any) => q.y), bx0 = M.min(...xs), bx1 = M.max(...xs), by0 = M.min(...ys), by1 = M.max(...ys);
          for (const sg of riverSegs) { if (sg.x1 < bx0 || sg.x0 > bx1 || sg.y1 < by0 || sg.y0 > by1) continue;
            const n2 = closed ? poly.length : poly.length - 1; for (let i = 0; i < n2; i++) { const a = poly[i], z = poly[(i + 1) % poly.length]; if (segX(a, z, sg.a, sg.z)) return true; if (segDist(a, sg.a, sg.z) < sg.hw || segDist(sg.a, a, z) < sg.hw || segDist(sg.z, a, z) < sg.hw) return true; }
            if (closed && (inPoly(sg.a, poly) || inPoly(sg.z, poly))) return true; } return false; };
        // 乡道改为树状：扇形从桥头/城门散出的乡道，在离开起点一段后就近接到已有道路上（连接段不过河、不下水）
        { const net = finalCorridors.filter((rt) => rt.kind === "road" && rt.points.length > 1).map((rt) => rt.points.map(K));
          const nearestOnNet = (p: any) => { let best = null, bd = 1e9; for (const pts of net) for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], z = pts[i], dx = z.x - a.x, dy = z.y - a.y, L = dx * dx + dy * dy, t = L ? M.max(0, M.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0, q = { x: a.x + dx * t, y: a.y + dy * t }, d = M.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = q; } } return best ? { q: best, d: bd } : null; };
          const order = ruralRoads.map((_r2, k) => k).filter((k) => !ruralRoads[k].fieldTrack && ruralRoads[k].kind === "road").sort((a, b) => ruralRoads[b].points.length - ruralRoads[a].points.length);
          const starts = new Map(); for (const k of order) { const p0 = K(ruralRoads[k].points[0]), key = M.round(p0.x / 0.06) + "," + M.round(p0.y / 0.06); starts.set(key, (starts.get(key) || 0) + 1); }
          for (const k of order) { const r2 = ruralRoads[k], P = r2.points.map(K), p0 = P[0], key = M.round(p0.x / 0.06) + "," + M.round(p0.y / 0.06);
            if ((starts.get(key) || 0) < 2) { net.push(P); continue; } // 起点不是扇形汇聚点，保留
            const acc = [0]; for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + M.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); const total = acc[acc.length - 1];
            let done = false;
            for (const frac of [0.35, 0.5, 0.25, 0.65]) { let j = 1; while (j < P.length - 1 && acc[j] < M.min(0.9, total * frac)) j++; if (j >= P.length - 1) continue;
              const hit = nearestOnNet(P[j]); if (!hit || hit.d < 0.02 || hit.d > 0.6) continue;
              const link = [hit.q, P[j]]; if (crossesRiver(link, false)) continue;
              let wet = false; for (let t = 0; t <= 8; t++) { const q = { x: hit.q.x + (P[j].x - hit.q.x) * t / 8, y: hit.q.y + (P[j].y - hit.q.y) * t / 8 }; if (!isDry(surface, G2(q))) { wet = true; break; } } if (wet) continue;
              const np = [hit.q].concat(P.slice(j)); ruralRoads[k] = { ...r2, points: np.map(G2) }; net.push(np); done = true; break; }
            if (!done) net.push(P); } }
        const roadsK = finalCorridors.concat(ruralRoads.filter((rt) => !rt.fieldTrack)).filter((rt) => rt.kind === "road" && rt.points.length > 1).map((rt) => rt.points.map(K));
        // 村落：房屋、公地与村巷所在处不铺田
        const villagesK = ruralSettlements.map((v: any) => ({ c: K(v.center), common: (v.common || []).map(K), lanes: (v.localLanes || []).map((l: any) => l.points.map(K)) }));
        const villageNear = (q: any) => villagesK.some((v: any) => M.hypot(q.x - v.c.x, q.y - v.c.y) < 0.16 || (v.common.length >= 3 && inPoly(q, v.common)) || nearLine(q, v.lanes, 0.045));
        const railsK = finalCorridors.filter((rt) => rt.kind === "rail" && rt.points.length > 1).map((rt) => rt.points.map(K));
        const nearLine = (p: any, lines: any, clear: any) => lines.some((pts: any) => { for (let i = 1; i < pts.length; i++) if (segDist(p, pts[i - 1], pts[i]) < clear) return true; return false; });
        const yard = recipe.harbor?.reservedLand ? recipe.harbor.reservedLand.map(K) : null;
        // 精细水面（世界给的海岸、湖岸）：田不进水
        const waterRings: any = []; for (const body of (surface.waterDomain?.waterBodies || [])) { const polys = body.geometry.type === "Polygon" ? [body.geometry.coordinates] : body.geometry.coordinates; for (const rings of polys) for (const ring of rings) waterRings.push(ring.map(([col, row]: any) => K({ column: col, row }))); }
        const inWater: any = (q: any) => { let n2 = 0; for (const ring of waterRings) if (inPoly(q, ring)) n2++; return n2 % 2 === 1; };
        // 地势：比城址高出 35 m 以上的坡地、山丘不开田（留给林地）
        const baseElev = elevationAt(surface, c), tooHigh = (q: any) => elevationAt(surface, G2(q)) > baseElev + 35;
        const riverNear = (q: any, extra: any) => channels.some((ch: any) => { const d = distanceToLine(G2(q), ch.points, metric); return d.distance < d.widthMetres / 2e3 + extra; });
        const slopeAt = (q: any) => { const g = G2(q); return sample(slopes, n, n, b, g.row, g.column); };
        const reach = M.max(0.8, M.min(2.4, r * 1.8));
        const accepted: any = [], buckets = new Map(), BS = 0.15, bkey = (i: any, j: any) => i * 100003 + j;
        const sat = (A: any, B: any) => { for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const a = P[i], z = P[(i + 1) % P.length], nx = z.y - a.y, ny = a.x - z.x; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const q of A) { const v = q.x * nx + q.y * ny; a0 = M.min(a0, v); a1 = M.max(a1, v); } for (const q of B) { const v = q.x * nx + q.y * ny; b0 = M.min(b0, v); b1 = M.max(b1, v); } if (a1 <= b0 || b1 <= a0) return false; } return true; };
        const overlapsAccepted: any = (Q: any) => { const xs = Q.map((q: any) => q.x), ys = Q.map((q: any) => q.y), i0 = M.floor(M.min(...xs) / BS), i1 = M.floor(M.max(...xs) / BS), j0 = M.floor(M.min(...ys) / BS), j1 = M.floor(M.max(...ys) / BS);
          for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of buckets.get(bkey(i, j)) || []) if (sat(Q, accepted[k].Q)) return true; return false; };
        const register = (Q: any) => { const xs = Q.map((q: any) => q.x), ys = Q.map((q: any) => q.y), k = accepted.length - 1; for (let i = M.floor(M.min(...xs) / BS); i <= M.floor(M.max(...xs) / BS); i++) for (let j = M.floor(M.min(...ys) / BS); j <= M.floor(M.max(...ys) / BS); j++) { const key = bkey(i, j); if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(k); } };
        const roadClear = (nominalWidths?.arterial || 10) / 2e3 + 0.006;
        const tryPlot = (Q: any, _u: unknown, _nrm: any, ring: any) => {
          if (accepted.length >= 1800) return false;
          const ctr = { x: (Q[0].x + Q[1].x + Q[2].x + Q[3].x) / 4, y: (Q[0].y + Q[1].y + Q[2].y + Q[3].y) / 4 };
          const probe = Q.concat([ctr, { x: (Q[0].x + Q[1].x) / 2, y: (Q[0].y + Q[1].y) / 2 }, { x: (Q[2].x + Q[3].x) / 2, y: (Q[2].y + Q[3].y) / 2 }, { x: (Q[1].x + Q[2].x) / 2, y: (Q[1].y + Q[2].y) / 2 }, { x: (Q[3].x + Q[0].x) / 2, y: (Q[3].y + Q[0].y) / 2 }]);
          if (probe.some((q: any) => !isDry(surface, G2(q)) || cityDist(q) < 0.02 || nearLine(q, roadsK, roadClear) || nearLine(q, railsK, roadClear + 0.006) || (yard && inPoly(q, yard)))) return false;
          if (probe.some(villageNear) || probe.some(inWater) || tooHigh(ctr)) return false;
          if (probe.some((q: any) => slopeAt(q) > 0.075) || riverNear(ctr, 0.02) || Q.some((q: any) => riverNear(q, 0.008))) return false;
          if (crossesRiver(Q, true) || overlapsAccepted(Q)) return false;
          const k = accepted.length, dC = cityDist(ctr), river = riverNear(ctr, 0.22), roll = rnd(k * 7 + 3);
          let kind = "field";
          if (ring || dC < 0.3) kind = roll < 0.4 ? "orchard" : roll < 0.55 ? "meadow" : "field";
          else if (river) kind = roll < 0.6 ? "meadow" : "field";
          else if (dC > reach * 0.7) kind = roll < 0.35 ? "meadow" : "field";
          else kind = roll < 0.08 ? "orchard" : roll < 0.18 ? "meadow" : "field";
          const w = M.hypot(Q[1].x - Q[0].x, Q[1].y - Q[0].y), d = M.hypot(Q[3].x - Q[0].x, Q[3].y - Q[0].y), lines = [];
          if (kind === "field") { const cnt = M.max(3, M.min(14, M.floor(w / 0.011))); for (let i = 0; i <= cnt; i++) { const t = 0.06 + 0.88 * i / cnt, a = { x: Q[0].x + (Q[1].x - Q[0].x) * t, y: Q[0].y + (Q[1].y - Q[0].y) * t }, z = { x: Q[3].x + (Q[2].x - Q[3].x) * t, y: Q[3].y + (Q[2].y - Q[3].y) * t }; lines.push([0.05, 0.5, 0.95].map((s2) => G2({ x: a.x + (z.x - a.x) * s2, y: a.y + (z.y - a.y) * s2 }))); } }
          else if (kind === "orchard") { const cnt = M.max(2, M.floor(d / 0.013)); for (let i = 0; i < cnt; i++) { const t = (i + 0.5) / cnt, a = { x: Q[0].x + (Q[3].x - Q[0].x) * t, y: Q[0].y + (Q[3].y - Q[0].y) * t }, z = { x: Q[1].x + (Q[2].x - Q[1].x) * t, y: Q[1].y + (Q[2].y - Q[1].y) * t }; lines.push([G2({ x: a.x + (z.x - a.x) * 0.06, y: a.y + (z.y - a.y) * 0.06 }), G2({ x: a.x + (z.x - a.x) * 0.94, y: a.y + (z.y - a.y) * 0.94 })]); } }
          const fill = kind === "meadow" ? palette.meadow : kind === "orchard" ? palette.orchard : palette.fields[M.floor(rnd(k * 7 + 5) * palette.fields.length)];
          accepted.push({ Q, field: { points: Q.map(G2), center: G2(ctr), lines, headlands: [], banks: [], access: [], holdingId: "city-field-" + k, settlementId: null, stripIndex: k, system: "open-field", kind, slope: slopeAt(ctr), areaKm2: w * d, fill } });
          register(Q); return true;
        };
        const quad = (p: any, u: any, nrm: any, off: any, half: any, depth: any) => [{ x: p.x - u.x * half + nrm.x * off, y: p.y - u.y * half + nrm.y * off }, { x: p.x + u.x * half + nrm.x * off, y: p.y + u.y * half + nrm.y * off }, { x: p.x + u.x * half + nrm.x * (off + depth), y: p.y + u.y * half + nrm.y * (off + depth) }, { x: p.x - u.x * half + nrm.x * (off + depth), y: p.y - u.y * half + nrm.y * (off + depth) }];
        // 1) 城墙外一圈菜园与果园
        let salt = 0;
        for (const poly of encl) { let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], z = poly[(i + 1) % poly.length]; area += a.x * z.y - z.x * a.y; } const sgn = area > 0 ? 1 : -1;
          for (let i = 0; i < poly.length; i++) { const a = poly[i], z = poly[(i + 1) % poly.length], L = M.hypot(z.x - a.x, z.y - a.y); if (L < 0.04) continue; const u = { x: (z.x - a.x) / L, y: (z.y - a.y) / L }, nrm = { x: u.y * sgn, y: -u.x * sgn };
            for (let s2 = 0.03; s2 < L - 0.03; ) { const w = 0.045 + rnd(salt++) * 0.035, p = { x: a.x + u.x * (s2 + w / 2), y: a.y + u.y * (s2 + w / 2) }; let off = 0.03 + rnd(salt++) * 0.015;
              for (let t = 0; t < 2; t++) { const depth = 0.05 + rnd(salt++) * 0.04; if (rnd(salt++) < 0.88) tryPlot(quad(p, u, nrm, off, w / 2 * 0.94, depth), u, nrm, true); off += depth + 0.005; }
              s2 += w + 0.004; } } }
        // 2) 出城道路两侧的大田：近城三层，往外两层、一层，越远越稀
        for (const pts of roadsK) for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], z = pts[i], L = M.hypot(z.x - a.x, z.y - a.y); if (L < 1e-6) continue; const u = { x: (z.x - a.x) / L, y: (z.y - a.y) / L };
          for (let s2 = 0; s2 < L; ) { const w = 0.06 + rnd(salt++) * 0.075, p = { x: a.x + u.x * (s2 + w / 2), y: a.y + u.y * (s2 + w / 2) }, dC = cityDist(p); s2 += w + 0.006;
            if (dC < 0.03 || dC > reach) continue; const keep = 1 - 0.75 * M.pow(dC / reach, 1.5), tiers = dC < reach * 0.4 ? 3 : dC < reach * 0.75 ? 2 : 1;
            for (const side of [-1, 1]) { const nrm = { x: -u.y * side, y: u.x * side }; let off = roadClear + 0.004;
              for (let t = 0; t < tiers; t++) { const depth = 0.09 + rnd(salt++) * 0.14; if (rnd(salt++) > keep) break; tryPlot(quad(p, u, nrm, off, w / 2 * 0.96, depth), u, nrm, false); off += depth + 0.006; } } } }
        // 3) 道路之间的空地：按网格铺田，方向取最近道路走向（附近无路时取朝向城市的径向），越远越稀，城郊连成片
        { const nearestDir = (p: any) => { let best = 1e9, dir = null; for (const pts of roadsK) for (let i = 1; i < pts.length; i++) { const d = segDist(p, pts[i - 1], pts[i]); if (d < best) { best = d; const L = M.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) || 1; dir = { x: (pts[i].x - pts[i - 1].x) / L, y: (pts[i].y - pts[i - 1].y) / L }; } } return best < 0.6 ? dir : null; };
          const ext = reach + r * 1.2, step = 0.115;
          for (let gy = -ext; gy <= ext; gy += step) for (let gx = -ext; gx <= ext; gx += step) {
            const p = { x: gx + (rnd(salt++) - 0.5) * step * 0.5, y: gy + (rnd(salt++) - 0.5) * step * 0.5 }, dC = cityDist(p);
            if (dC < 0.04 || dC > reach * 0.9) continue;
            // 只在道路两侧、村落周围与河谷平地开田；远离道路村落的地方留作林地荒野
            let dR = 1e9; for (const pts of roadsK) for (let i = 1; i < pts.length; i++) dR = M.min(dR, segDist(p, pts[i - 1], pts[i]));
            let dV = 1e9; for (const v of villagesK) dV = M.min(dV, M.hypot(p.x - v.c.x, p.y - v.c.y));
            const access = M.min(dR / 0.38, dV / 0.5, riverNear(p, 0.3) ? 0.6 : 9);
            if (access > 1) continue;
            if (rnd(salt++) > (0.97 - 0.6 * M.pow(dC / reach, 1.3)) * (1 - 0.55 * access)) continue;
            let u = nearestDir(p); if (!u) { const L = M.hypot(p.x, p.y) || 1; u = { x: -p.y / L, y: p.x / L }; }
            const jitter = (rnd(salt++) - 0.5) * 0.25, cu = M.cos(jitter), su = M.sin(jitter); u = { x: u.x * cu - u.y * su, y: u.x * su + u.y * cu };
            const nrm = { x: -u.y, y: u.x }, w = 0.085 + rnd(salt++) * 0.06, depth = 0.11 + rnd(salt++) * 0.1;
            tryPlot(quad(p, u, nrm, -depth / 2, w / 2, depth), u, nrm, false);
          } }
        farmland.splice(0, farmland.length, ...accepted.map((o: any) => o.field));
        // 只去掉旧条田的田间小路；乡道与村落保留（田要有人种，村子靠乡道连到城门与大路）
        for (let i = ruralRoads.length - 1; i >= 0; i--) if (ruralRoads[i].fieldTrack) ruralRoads.splice(i, 1);
      }
      for (let i = bridges.length - 1; i >= 0; i--) if (![...finalCorridors, ...ruralRoads].some((route) => route.kind === bridges[i].kind && bridges[i].points.every((p: any) => distanceToLine(p, route.points, metric).distance < 1e-6))) bridges.splice(i, 1);
      for (const station of railwayStations) station.access = finalCorridors.find((route) => route.id === station.accessId).points;
      return { ruralRoads, farmland, ruralSettlements: ruralSettlements.map((site: any) => ({ ...site, access: curved({ kind: "road", points: site.access }).points })), corridors: finalCorridors, railwayStations, railwayStatus };
    }
    function landform(recipe: any, context: any) {
      const b = context.bounds, c = recipe.location, m = context.gridCellKilometres, r = M.max(0.5, recipe.urban.radiusKm), z = (x: any, y: any) => sample(context.elevationMetres, context.rows, context.columns, b, c.row + y / m.row, c.column + x / m.column), h = z(0, 0), dx = z(r, 0) - z(-r, 0), dy = z(0, r) - z(0, -r), cx = z(r, 0) + z(-r, 0) - 2 * h, cy = z(0, r) + z(0, -r) - 2 * h;
      const grade = M.hypot(dx, dy) / (r * 2e3), steep = ["steep", "escarpment"].includes(recipe.terrain?.slopeClass) || grade > 0.065, rolling = recipe.terrain?.slopeClass === "rolling" || grade > 0.018;
      const mixed = (z(r, r) + z(-r, -r) - z(r, -r) - z(-r, r)) / 4, delta = M.hypot(cx - cy, 2 * mixed), high = (cx + cy + delta) / 2, low = (cx + cy - delta) / 2, acrossAxis = M.atan2(2 * mixed, cx - cy) / 2;
      const valley = high > M.max(10, M.hypot(dx, dy) * 0.12) && low < high * 0.5;
      const ridge = low < -15;
      const coast = ["port", "island-port"].includes(recipe.siteType) && steep;
      const kind = coast ? "coastal-slope" : valley ? "valley" : ridge ? "ridge" : steep ? "hillside" : rolling ? "hills" : "plain";
      const axisRadians = kind === "valley" || kind === "ridge" ? acrossAxis + M.PI / 2 : kind === "plain" ? (recipe.morphology?.orientationDegrees || 0) * M.PI / 180 : M.atan2(dx, -dy);
      const crossScale = { plain: 0.92, hills: 0.64, hillside: 0.3, valley: 0.22, ridge: 0.33, "coastal-slope": 0.26 }[kind];
      return {
        kind,
        axisRadians,
        crossScale,
        alongScale: ["valley", "hillside", "coastal-slope"].includes(kind) ? 1.32 : kind === "ridge" ? 1.08 : 0.95,
        label: { plain: "\u7F13\u5761\u5E73\u539F", hills: "\u4E18\u9675\u4E0E\u7F13\u5761", hillside: "\u5C71\u5761\u53F0\u5730", valley: "\u72ED\u957F\u6CB3\u8C37", ridge: "\u5C71\u810A\u4E0E\u9AD8\u53F0", "coastal-slope": "\u6CBF\u6D77\u9661\u5761\u53F0\u5730" }[kind]
      };
    }
    function settlementLandform(form: any, surface: any, recipe: any, metric: any) {
      if (form.kind !== "valley") return form;
      const radius = recipe.urban.radiusKm, center = recipe.location, across = { x: -M.sin(form.axisRadians), y: M.cos(form.axisRadians) }, h = elevationAt(surface, center), sideGrade = M.max(...[-1, 1].map((sign) => M.abs(elevationAt(surface, {
        column: center.column + across.x * radius * sign / metric.column,
        row: center.row + across.y * radius * sign / metric.row
      }) - h) / (radius * 1e3)));
      return sideGrade > 0.018 ? form : { ...form, kind: "plain", crossScale: 0.92, alongScale: 0.95, label: "\u7F13\u5761\u5E73\u539F" };
    }
    function crossings(recipe: any, surface: any, context: any, channels: any) {
      const candidates = [], metric = context.gridCellKilometres, bounds = surface.bounds, roadWidth = M.max(5, recipe.urban.streetWidthsMetres?.arterial || 8), clearance = (p: any) => channels.reduce((best: any, ch: any) => {
        const near = distanceToLine(p, ch.points, metric);
        return M.min(best, near.distance - near.widthMetres / 2e3);
      }, Infinity), setback = M.max(0.012, roadWidth / 1e3);
      for (const route of recipe.transport.corridors) if (route.kind === "road" || route.kind === "rail") for (let segment = 1; segment < route.points.length; segment++) {
        const a = route.points[segment - 1], b = route.points[segment], dx = (b.column - a.column) * metric.column, dy = (b.row - a.row) * metric.row, length2 = M.hypot(dx, dy);
        const railway = route.kind === "rail", bridgeWidth = railway ? 6 : roadWidth;
        if (length2 < 1e-3) continue;
        for (const channel of channels) for (let index = 1; index < channel.points.length; index++) {
          const c = channel.points[index - 1], d = channel.points[index], sx = (d.column - c.column) * metric.column, sy = (d.row - c.row) * metric.row, qx = (c.column - a.column) * metric.column, qy = (c.row - a.row) * metric.row, denominator = dx * sy - dy * sx;
          if (M.abs(denominator) < 1e-9) continue;
          const t = (qx * sy - qy * sx) / denominator, u = (qx * dy - qy * dx) / denominator;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const point = { row: a.row + (b.row - a.row) * t, column: a.column + (b.column - a.column) * t };
          const widthMetres = c.widthMetres + (d.widthMetres - c.widthMetres) * u;
          const bank = (sign: any, axis: any) => {
            const vx = axis.x * sign, vy = axis.y * sign, limit = M.min(
              vx > 0 ? (bounds.east - point.column) * metric.column / vx : vx < 0 ? (bounds.west - point.column) * metric.column / vx : Infinity,
              vy > 0 ? (bounds.south - point.row) * metric.row / vy : vy < 0 ? (bounds.north - point.row) * metric.row / vy : Infinity
            ), at = (d2: any) => ({ row: point.row + vy * d2 / metric.row, column: point.column + vx * d2 / metric.column }), dry = (d2: any) => {
              const p = at(d2);
              if (!isDry(surface, p) || clearance(p) < setback) return false;
              return [-1, 1].every((side) => {
                const corner = { column: p.column - vy * bridgeWidth / 2e3 * side / metric.column, row: p.row + vx * bridgeWidth / 2e3 * side / metric.row };
                return corner.column >= bounds.west && corner.column <= bounds.east && corner.row >= bounds.north && corner.row <= bounds.south && isDry(surface, corner) && clearance(corner) >= 4e-3;
              });
            }, step = M.max(4e-3, M.min(0.025, widthMetres / 1e3 * 0.1));
            let low = 0;
            for (let high = M.min(step, limit); high > low; high = M.min(high + step, limit)) {
              if (dry(high)) {
                for (let k = 0; k < 22; k++) {
                  const mid = (low + high) / 2;
                  if (dry(mid)) high = mid;
                  else low = mid;
                }
                return { point: at(high), distanceKm: high };
              }
              low = high;
            }
            return null;
          }, roadAxis = { x: dx / length2, y: dy / length2 }, solve = (axis: any) => {
            const banks = [bank(-1, axis), bank(1, axis)];
            if (banks.some((p) => !p)) return null;
            const points = banks.map((p: any) => p.point), heights = points.map((p) => elevationAt(surface, p)), span = banks.reduce((sum: any, p: any) => sum + p.distanceKm, 0), grade = M.abs(heights[1] - heights[0]) / (span * 1e3);
            return grade <= (railway ? 0.035 : 0.12) ? { points, heights, span, grade, axis } : null;
          }, nearby = channels.map((ch: any) => ({ ch, near: distanceToLine(point, ch.points, metric) })).filter(({ near }: any) => near.distance < near.widthMetres / 2e3 + setback), localWidth = M.max(widthMetres, ...nearby.map(({ near }: any) => near.widthMetres)) / 1e3;
          let solved = solve(roadAxis);
          {
            const normals = nearby.map(({ ch }: any) => {
              let best = Infinity, normal = null;
              for (let i = 1; i < ch.points.length; i++) {
                const a2 = ch.points[i - 1], z = ch.points[i], x = (z.column - a2.column) * metric.column, y = (z.row - a2.row) * metric.row, px = (point.column - a2.column) * metric.column, py = (point.row - a2.row) * metric.row, l = M.hypot(x, y);
                if (l < 1e-9) continue;
                const t2 = clamp((px * x + py * y) / (l * l), 0, 1), d2 = M.hypot(px - x * t2, py - y * t2);
                if (d2 < best) {
                  best = d2;
                  normal = { x: -y / l, y: x / l };
                }
              }
              return normal;
            }).filter(Boolean), axes = normals.slice();
            for (let i = 0; i < normals.length; i++) for (let j = i + 1; j < normals.length; j++) for (const sign of [-1, 1]) {
              const x = normals[i].x + normals[j].x * sign, y = normals[i].y + normals[j].y * sign, l = M.hypot(x, y);
              if (l > 1e-8) axes.push({ x: x / l, y: y / l });
            }
            const score = (result2: any) => result2.span * (1 + (1 - M.abs(result2.axis.x * roadAxis.x + result2.axis.y * roadAxis.y)) * 0.04);
            for (let axis of axes) {
              if (axis.x * roadAxis.x + axis.y * roadAxis.y < 0) axis = { x: -axis.x, y: -axis.y };
              const candidate = solve(axis);
              if (candidate && (!solved || score(candidate) < score(solved))) solved = candidate;
            }
          }
          if (!solved || railway && solved.span > M.max(0.25, localWidth * 4)) continue;
          candidates.push({
            kind: route.kind,
            routeId: route.id,
            center: point,
            points: solved.points,
            widthMetres: bridgeWidth,
            grade: solved.grade,
            bankHeightsMetres: solved.heights,
            channelIndex: channels.indexOf(channel),
            spanKm: solved.span,
            localWidthKm: localWidth
          });
        }
      }
      const distance = (a: any, b: any) => M.hypot((a.column - b.column) * metric.column, (a.row - b.row) * metric.row), result: any = [];
      candidates.sort((a, b) => a.spanKm + distance(a.center, recipe.location) * 0.08 - (b.spanKm + distance(b.center, recipe.location) * 0.08));
      for (const candidate of candidates) {
        const spacing = M.max(0.12, recipe.urban.radiusKm * 0.8, candidate.localWidthKm * 3);
        if (result.some((bridge: any) => {
          if (bridge.kind !== candidate.kind) return false;
          const sameBanks = [candidate.points, candidate.points.slice().reverse()].some((points) => bridge.points.every((p: any, i: any) => {
            const length2 = distance(p, points[i]);
            if (length2 >= spacing) return false;
            const steps = M.max(1, M.ceil(length2 / 0.01));
            for (let k = 0; k <= steps; k++) {
              const q = interpolate(p, points[i], k / steps);
              if (!isDry(surface, q) || clearance(q) < 4e-3) return false;
            }
            return true;
          }));
          return sameBanks || bridge.channelIndex === candidate.channelIndex && distance(bridge.center, candidate.center) < spacing;
        })) continue;
        result.push({
          ...candidate,
          id: "bridge-" + result.length,
          name: Array.from(recipe.name || "\u5F53\u5730").slice(0, 3).join("") + (candidate.kind === "rail" ? "\u94C1\u8DEF\u6865" : "\u6EAA\u6865") + (result.length ? String(result.length + 1) : "")
        });
      }
      return result.map(({ channelIndex, spanKm, localWidthKm, ...bridge }: any) => bridge);
    }
    function contourPaths(heights: any, land: any, surface: any) {
      const dryHeights = heights.filter((_: any, index: any) => land[index]);
      if (!dryHeights.length) throw new RangeError("\u5DF2\u4FDD\u5B58\u7684\u57CE\u5E02\u8303\u56F4\u6CA1\u6709\u53EF\u7528\u9646\u5730\uFF0C\u8BF7\u6838\u5BF9\u771F\u5B9E\u57CE\u5E02\u951A\u70B9\u4E0E\u6C34\u57DF\u8303\u56F4");
      const minimum = M.min(...dryHeights), maximum = M.max(...dryHeights);
      const span = M.max(1, maximum - minimum);
      const colours = Array.from({ length: 16 }, (_, index) => {
        const t = index / 15;
        return "#" + [244 - t * 8, 245 - t * 10, 236 - t * 11].map((value) => M.round(value).toString(16).padStart(2, "0")).join("");
      });
      const levels = colours.map((_, index) => minimum + span * index / (colours.length - 1));
      const interval = [5, 10, 20, 25, 50, 100, 200, 500].find((v) => span / v <= 20) || 1e3;
      const contourLevels = Array.from({ length: M.floor(maximum / interval) - M.ceil(minimum / interval) + 1 }, (_, i) => (M.ceil(minimum / interval) + i) * interval);
      const bandPaths: any[] = levels.map(() => []);
      const lines: any[] = contourLevels.map(() => []), lineSegments: any[] = contourLevels.map(() => []);
      const waterPaths = [], dryPaths = [];
      const fmt = (point: any) => `${round(point.column)} ${round(point.row)}`;
      const clip = (polygon: any, level: any, above = true) => {
        const result = [];
        for (let index = 0; index < polygon.length; index++) {
          const a = polygon[index], b = polygon[(index + 1) % polygon.length];
          const inside = (point: any) => above ? point.height >= level : point.height <= level;
          if (inside(a)) result.push(a);
          if (inside(a) !== inside(b)) {
            const t = (level - a.height) / (b.height - a.height);
            result.push({ row: a.row + (b.row - a.row) * t, column: a.column + (b.column - a.column) * t, height: level });
          }
        }
        return result;
      };
      const dryTriangle = (triangle: any) => {
        let polygon = triangle;
        for (const field of ["clearance", "depth"]) {
          const result = [], value = (p: any) => field === "depth" ? -p.depth : p.clearance;
          for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i], b = polygon[(i + 1) % polygon.length], va = value(a), vb = value(b);
            if (va > 0) result.push(a);
            if (va > 0 !== vb > 0) {
              const t = va / (va - vb), p: any = {};
              for (const key of ["column", "row", "height", "clearance", "depth"]) p[key] = a[key] + (b[key] - a[key]) * t;
              result.push(p);
            }
          }
          polygon = result;
        }
        return polygon;
      };
      for (const triangle of surfaceTriangles(surface)) {
        const dry = dryTriangle(triangle);
        if (dry.length < 3) continue;
        const min = M.min(...triangle.map((p) => p.height)), max = M.max(...triangle.map((p) => p.height)), ring = dry.map((p: any) => [round(p.column) + 0, round(p.row) + 0]), full = `M${ring.map((p: any) => p.join(" ")).join("L")}Z`;
        dryPaths.push(ring);
        for (let levelIndex = 1; levelIndex < levels.length; levelIndex++) {
          const level = levels[levelIndex], upper = levels[levelIndex + 1] ?? Infinity;
          if (level > max || upper <= min) continue;
          if (level <= min && upper >= max) {
            bandPaths[levelIndex].push(full);
            continue;
          }
          const polygon = clip(clip(dry, level), upper, false);
          if (polygon.length >= 3) bandPaths[levelIndex].push(`M${polygon.map(fmt).join("L")}Z`);
        }
        for (let levelIndex = 0; levelIndex < contourLevels.length; levelIndex++) {
          const level = contourLevels[levelIndex];
          if (level <= min || level >= max) continue;
          const intersections = [];
          for (let edge = 0; edge < dry.length; edge++) {
            const first = dry[edge], last = dry[(edge + 1) % dry.length];
            if (first.height < level === last.height < level) continue;
            const t = (level - first.height) / (last.height - first.height);
            intersections.push({ row: first.row + (last.row - first.row) * t, column: first.column + (last.column - first.column) * t });
          }
          if (intersections.length === 2) {
            lines[levelIndex].push(`M${fmt(intersections[0])}L${fmt(intersections[1])}`);
            lineSegments[levelIndex].push(intersections);
          }
        }
      }
      for (const body of surface.waterDomain.waterBodies) {
        const polygons = body.geometry.type === "Polygon" ? [body.geometry.coordinates] : body.geometry.coordinates;
        for (const rings of polygons) for (const ring of rings) waterPaths.push(`M${ring.map((p: any) => `${p[0]} ${p[1]}`).join("L")}Z`);
      }
      const dryArea = dryGroundPath(dryPaths);
      return {
        terrainBands: bandPaths.map((paths, index) => ({ d: index ? paths.join("") : dryArea, fill: colours[index], elevation: M.round(levels[index]) })).filter((band) => band.d),
        contours: lines.map((paths, index) => ({
          d: paths.join(""),
          elevation: contourLevels[index],
          major: index % 4 === 0,
          anchor: lineSegments[index][M.floor(lineSegments[index].length * 0.47)]?.[0]
        })).filter((line) => line.d),
        elevationRange: { minimum: M.round(minimum), maximum: M.round(maximum), interval },
        waterArea: waterPaths.join(""),
        dryArea
      };
    }
    function cultivationKind(surface: any, channels: any, metric: any, point: any, slope: any, seed: any, salt: any) {
      if (slope > 0.035) return "terrace";
      const height = elevationAt(surface, point);
      if (channels.some((channel: any) => {
        const near = distanceToLine(point, channel.points, metric);
        return near.distance - near.widthMetres / 2e3 < 0.16 && height - near.elevation < 3;
      })) return "meadow";
      return random(seed, salt + 13) < 0.12 ? "orchard" : "field";
    }
    function fields(recipe: any, surface: any, slopes: any, metric: any, channels: any, seed: any) {
      const n = surface.rows, c = recipe.location, r = recipe.urban.radiusKm, b = surface.bounds, roads = recipe.transport.corridors.filter((road: any) => road.kind === "road" && road.points.length > 1), rails = recipe.transport.corridors.filter((road: any) => road.kind === "rail"), local = (p: any) => ({ x: (p.column - c.column) * metric.column, y: (p.row - c.row) * metric.row }), world = (p: any) => ({ column: c.column + p.x / metric.column, row: c.row + p.y / metric.row }), distance = (a: any, z: any) => M.hypot((a.column - z.column) * metric.column, (a.row - z.row) * metric.row), form = recipe.localSite?.form || landform(recipe, { bounds: b, gridCellKilometres: metric, rows: n, columns: n, elevationMetres: surface.elevationMetres }), results = [], holdings: any = [], urban = (recipe.localSite?.urbanEnclosures || []).map((points: any) => ({
        bounds: polygonBounds(points),
        geometry: [points.map((p: any) => [p.column, p.row])]
      })), urbanCandidates = boundsCandidates(urban.map((polygon: any) => polygon.bounds)), outsideCity = (points: any) => !urbanCandidates(polygonBounds(points)).some((i: any) => import_polygon_clipping.default.intersection([points.map((p: any) => [p.column, p.row])], urban[i].geometry).length);
      const check = (p: any) => {
        if (p.column < b.west || p.column > b.east || p.row < b.north || p.row > b.south) return false;
        const q = local(p), along = q.x * M.cos(form.axisRadians) + q.y * M.sin(form.axisRadians), across = -q.x * M.sin(form.axisRadians) + q.y * M.cos(form.axisRadians);
        return isDry(surface, p) && sample(slopes, n, n, b, p.row, p.column) < 0.16 && M.hypot(along / (form.alongScale * r), across / (form.crossScale * r)) > 1.13 && !channels.some((ch: any) => {
          const near = distanceToLine(p, ch.points, metric);
          return near.distance < near.widthMetres / 2e3 + 0.035;
        }) && !roads.some((road: any) => distanceToLine(p, road.points, metric).distance < 0.025) && !rails.some((road: any) => distanceToLine(p, road.points, metric).distance < 0.028) && !(recipe.localSite?.ruralSettlements || []).some((site: any) => distance(p, site.center) < 0.105);
      };
      const overlap = (a: any, z: any) => ![a, z].some((polygon) => polygon.some((p: any, i: any) => {
        const q = polygon[(i + 1) % polygon.length], nx = q.y - p.y, ny = p.x - q.x, first = a.map((v: any) => v.x * nx + v.y * ny), second = z.map((v: any) => v.x * nx + v.y * ny);
        return M.max(...first) <= M.min(...second) || M.max(...second) <= M.min(...first);
      }));
      const safePolygon = (poly: any) => {
        if (!poly.every((p: any) => check(world(p))) || waterOverlaps(surface, poly.map(world))) return false;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], z = poly[(i + 1) % poly.length], length2 = M.hypot(z.x - a.x, z.y - a.y);
          for (let k = 1; k <= M.ceil(length2 / 0.018); k++) if (!check(world({ x: a.x + (z.x - a.x) * k / M.ceil(length2 / 0.018), y: a.y + (z.y - a.y) * k / M.ceil(length2 / 0.018) }))) return false;
        }
        return true;
      };
      const villages = recipe.localSite.ruralSettlements;
      for (const [villageIndex, village] of villages.entries()) {
        const origin = local(village.center), cos = M.cos(village.axisRadians), sin = M.sin(village.axisRadians), candidates = [];
        for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
          const key = (y + 4) * 9 + x + 4, salt = 7e4 + villageIndex * 10007 + key * 37, dx = (x + (random(seed, salt) - 0.5) * 0.24) * 0.29, dy = (y + (random(seed, salt + 1) - 0.5) * 0.24) * 0.29, reach = M.hypot(dx, dy);
          if (reach < 0.27 || reach > 1.2) continue;
          const center = { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos }, mid = world(center);
          if (villages.some((other: any) => other !== village && distance(mid, other.center) < distance(mid, village.center)) || !check(mid)) continue;
          const slope = sample(slopes, n, n, b, mid.row, mid.column);
          candidates.push({ key, salt, center, mid, slope, rank: random(seed, salt + 2) - slope * 2 });
        }
        candidates.sort((a, b2) => b2.rank - a.rank || a.key - b2.key);
        let acceptedHoldings = 0;
        for (const candidate of candidates) {
          if (acceptedHoldings >= 18) break;
          const { salt, center, mid, slope } = candidate, stripCount = 6 + M.floor(random(seed, salt + 3) * 4), stripWidth = 0.028 + random(seed, salt + 4) * 0.018, longLength = 0.26 + random(seed, salt + 5) * 0.23, delta = 0.025, gx = elevationAt(surface, { ...mid, column: mid.column + delta / metric.column }) - elevationAt(surface, { ...mid, column: mid.column - delta / metric.column }), gy = elevationAt(surface, { ...mid, row: mid.row + delta / metric.row }) - elevationAt(surface, { ...mid, row: mid.row - delta / metric.row }), theta = slope > 0.035 ? M.atan2(gx, -gy) : village.axisRadians + (random(seed, salt + 6) - 0.5) * 0.18, long = { x: M.cos(theta), y: M.sin(theta) }, cross = { x: long.y, y: -long.x }, width = stripCount * stripWidth, bend = (random(seed, salt + 7) - 0.5) * 0.014, at = (x: any, t: any) => ({
            x: center.x + cross.x * (x + bend * M.sin(M.PI * t)) + long.x * (t - 0.5) * longLength,
            y: center.y + cross.y * (x + bend * M.sin(M.PI * t)) + long.y * (t - 0.5) * longLength
          }), outer = [at(-width * 0.5, 0), at(width * 0.5, 0), at(width * 0.5, 1), at(-width * 0.5, 1)];
          const holdingFootprint = [0, 0.25, 0.5, 0.75, 1].map((t) => at(-width * 0.5, t)).concat([1, 0.75, 0.5, 0.25, 0].map((t) => at(width * 0.5, t))).map(world);
          if (!check(mid) || !outsideCity(holdingFootprint) || holdings.some((holding: any) => overlap(outer, holding))) continue;
          const group = [], holdingId = "holding-" + village.id + "-" + candidate.key, kind = cultivationKind(surface, channels, metric, mid, slope, seed, salt), palette = window.WorldAtlasCityCharacter.mapPalette;
          for (let index = 0; index < stripCount; index++) {
            const left = (index - stripCount * 0.5) * stripWidth + 1e-3, right = left + stripWidth - 2e-3, outline = [0, 0.25, 0.5, 0.75, 1].map((t) => at(left, t)).concat([1, 0.75, 0.5, 0.25, 0].map((t) => at(right, t)));
            if (!safePolygon(outline) || !check(world(at((left + right) * 0.5, 0.5)))) continue;
            if ([0.2, 0.4, 0.6, 0.8].some((t) => !check(world(at((left + right) * 0.5, t))))) continue;
            const head = 0.012 / longLength, lines = [], rowCount = kind === "meadow" ? 0 : kind === "orchard" ? M.max(2, M.floor(stripWidth / 9e-3)) : M.max(4, M.floor(stripWidth / 4e-3)), headlands = [
              [at(left, 0), at(right, 0), at(right, head), at(left, head)],
              [at(left, 1 - head), at(right, 1 - head), at(right, 1), at(left, 1)]
            ].map((poly) => poly.map(world));
            for (let row = 1; row <= rowCount; row++) {
              const x = left + (right - left) * row / (rowCount + 1);
              lines.push([head, 0.25, 0.5, 0.75, 1 - head].map((t) => world(at(x, t))));
            }
            const first = at((left + right) * 0.5, head * 0.5), last = at((left + right) * 0.5, 1 - head * 0.5), entrance = M.hypot(first.x - origin.x, first.y - origin.y) < M.hypot(last.x - origin.x, last.y - origin.y) ? first : last, access = [village.center, world(entrance)];
            group.push({
              points: outline.map(world),
              center: world(at((left + right) * 0.5, 0.5)),
              lines,
              headlands,
              banks: index === 0 || index === stripCount - 1 ? [[0, 0.25, 0.5, 0.75, 1].map((t) => world(at(index === 0 ? left : right, t)))] : [],
              access,
              holdingId,
              settlementId: village.id,
              stripIndex: index,
              system: slope > 0.035 ? "terrace" : "open-field",
              kind,
              slope,
              areaKm2: (right - left) * longLength,
              fill: kind === "meadow" ? palette.meadow : kind === "orchard" ? palette.orchard : palette.fields[(index + M.floor(random(seed, salt + 6) * 4)) % palette.fields.length]
            });
          }
          const runs: any = [];
          for (const field of group) {
            const run: any = runs.at(-1);
            if (run && field.stripIndex === run.at(-1).stripIndex + 1) run.push(field);
            else runs.push([field]);
          }
          const accepted = runs.filter((run: any) => run.length >= 3).flat();
          if (accepted.length) {
            results.push(...accepted);
            holdings.push(outer);
            acceptedHoldings++;
          }
        }
      }
      return results;
    }
    function woodlandRoadClearance(recipe: any, road: any) {
      const widths = recipe.urban.streetWidthsMetres, width = road.kind === "rail" ? widths.arterial * 0.65 : road.fieldTrack ? 1.8 : ["arterial", "collector", "local"].includes(road.kind) ? widths[road.kind] * 1.35 : widths[road.local ? "collector" : "arterial"] * 1.35;
      return width / 2e3 + 2e-3;
    }
    function clearTreeCrowns(recipe: any, streets: any, plots: any) {
      const trees = recipe.localSite?.trees || [], metric = recipe.urban.gridCellKilometres;
      if (!trees.length) return [];
      const maximumRadius = M.max(...trees.map((tree: any) => tree.radiusMetres)) / 1e3, expand = (points: any, margin: any) => {
        const box = polygonBounds(points);
        return {
          west: box.west - margin / metric.column,
          east: box.east + margin / metric.column,
          north: box.north - margin / metric.row,
          south: box.south + margin / metric.row
        };
      }, roads = [...recipe.transport.corridors, ...streets].filter((road) => road.points.length > 1).map((road) => ({ points: road.points, clearance: woodlandRoadClearance(recipe, road) })), roadCandidates = boundsCandidates(roads.map((road) => expand(road.points, road.clearance + maximumRadius))), parcels = plots.filter((points: any) => points?.length >= 3).map((points: any) => ({ points, boundary: points.concat(points[0]) })), parcelCandidates = boundsCandidates(parcels.map((parcel: any) => expand(parcel.points, maximumRadius))), inside = (p: any, points: any) => {
        let result = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const a = points[i], b = points[j];
          if (a.row > p.row !== b.row > p.row && p.column < (b.column - a.column) * (p.row - a.row) / (b.row - a.row) + a.column) result = !result;
        }
        return result;
      };
      return trees.filter((tree: any) => {
        const p = tree.point, radius = tree.radiusMetres / 1e3, box = polygonBounds([p]);
        return !roadCandidates(box).some((i: any) => distanceToLine(p, roads[i].points, metric).distance < radius + roads[i].clearance) && !parcelCandidates(box).some((i: any) => inside(p, parcels[i].points) || distanceToLine(p, parcels[i].boundary, metric).distance < radius);
      });
    }
    function landscape(recipe: any, surface: any, slopes: any, coordinates: any, land: any, seed: any, farmland: any, channels: any) {
      const SIZE = surface.rows;
      const metric = recipe.urban.gridCellKilometres || { row: 10, column: 10 }, center = recipe.location;
      const trees = [], rocks = [], woods = [];
      const inside = (p: any, polygon: any) => {
        let result = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const a = polygon[i], b = polygon[j];
          if (a.row > p.row !== b.row > p.row && p.column < (b.column - a.column) * (p.row - a.row) / (b.row - a.row) + a.column) result = !result;
        }
        return result;
      };
      const roads = recipe.transport.corridors.filter((r: any) => r.kind === "road" || r.kind === "rail").map((road: any) => {
        const clearance = woodlandRoadClearance(recipe, road), cols = road.points.map((p: any) => p.column), rows = road.points.map((p: any) => p.row);
        return { points: road.points, clearance, west: M.min(...cols), east: M.max(...cols), north: M.min(...rows), south: M.max(...rows) };
      });
      const nearRoad = (p: any, radius2: any) => roads.some((road: any) => {
        const reach = road.clearance + radius2, rc = reach / metric.column, rr = reach / metric.row;
        if (p.column < road.west - rc || p.column > road.east + rc || p.row < road.north - rr || p.row > road.south + rr) return false;
        return distanceToLine(p, road.points, metric).distance < reach;
      });
      const villageEdges = (recipe.localSite?.ruralSettlements || []).map((site: any) => {
        const path = site.access, tail = [path.at(-1)];
        let remaining = 0.14;
        for (let i = path.length - 1; i > 0 && remaining > 0; i--) {
          const a = path[i], b = path[i - 1], length2 = M.hypot((a.column - b.column) * metric.column, (a.row - b.row) * metric.row);
          if (length2 <= remaining) {
            tail.unshift(b);
            remaining -= length2;
          } else {
            tail.unshift(interpolate(a, b, remaining / length2));
            remaining = 0;
          }
        }
        return { center: site.center, tail, lanes: site.localLanes.map((lane: any) => lane.points) };
      });
      const villageClearance = (p: any) => villageEdges.reduce((clearance: any, site: any) => M.min(
        clearance,
        M.hypot((p.column - site.center.column) * metric.column, (p.row - site.center.row) * metric.row) - 0.1,
        distanceToLine(p, site.tail, metric).distance - 0.055,
        ...site.lanes.map((lane: any) => distanceToLine(p, lane, metric).distance - 0.055)
      ), Infinity);
      const fieldBoxes = farmland.map((field: any) => ({
        field,
        boundary: field.points.concat(field.points[0]),
        west: M.min(...field.points.map((p: any) => p.column)),
        east: M.max(...field.points.map((p: any) => p.column)),
        north: M.min(...field.points.map((p: any) => p.row)),
        south: M.max(...field.points.map((p: any) => p.row))
      }));
      const urban = (recipe.localSite?.urbanEnclosures || []).map((points: any) => ({
        points,
        boundary: points.concat(points[0]),
        west: M.min(...points.map((p: any) => p.column)) - 0.025 / metric.column,
        east: M.max(...points.map((p: any) => p.column)) + 0.025 / metric.column,
        north: M.min(...points.map((p: any) => p.row)) - 0.025 / metric.row,
        south: M.max(...points.map((p: any) => p.row)) + 0.025 / metric.row
      })), urbanCandidates = boundsCandidates(urban), domestic = recipe.localSite?.domesticLanes || [], cityClearance = (p: any, radius2 = 0) => {
        let distance = Infinity;
        for (const i of urbanCandidates({
          west: p.column - radius2 / metric.column,
          east: p.column + radius2 / metric.column,
          north: p.row - radius2 / metric.row,
          south: p.row + radius2 / metric.row
        })) {
          const parcel = urban[i], edge = distanceToLine(p, parcel.boundary, metric).distance;
          distance = M.min(distance, (inside(p, parcel.points) ? -edge : edge) - 0.025);
        }
        for (const street of domestic) distance = M.min(distance, distanceToLine(p, street.points, metric).distance - 0.048);
        return distance;
      };
      const stepKm = M.min(
        (surface.bounds.east - surface.bounds.west) * metric.column,
        (surface.bounds.south - surface.bounds.north) * metric.row
      ) / (SIZE - 1), fieldCandidates = boundsCandidates(fieldBoxes.map((b: any) => ({
        west: b.west - stepKm / metric.column,
        east: b.east + stepKm / metric.column,
        north: b.north - stepKm / metric.row,
        south: b.south + stepKm / metric.row
      }))), groundAvailable = (p: any, radius2 = 0) => isDry(surface, p) && villageClearance(p) > radius2 && cityClearance(p, radius2) > radius2 && !channels.some((channel: any) => {
        const near = distanceToLine(p, channel.points, metric);
        return near.distance < near.widthMetres / 2e3 + 0.02 + radius2;
      }) && !fieldCandidates({
        west: p.column - radius2 / metric.column,
        east: p.column + radius2 / metric.column,
        north: p.row - radius2 / metric.row,
        south: p.row + radius2 / metric.row
      }).some((i: any) => {
        const b = fieldBoxes[i];
        return inside(p, b.field.points) || distanceToLine(p, b.boundary, metric).distance < radius2;
      }), available = (p: any, radius2: any) => {
        if (!groundAvailable(p, radius2) || nearRoad(p, radius2)) return false;
        const extent = radius2 / M.cos(M.PI / 16), crown = Array.from({ length: 16 }, (_, i) => ({
          column: p.column + M.cos(i * M.PI / 8) * extent / metric.column,
          row: p.row + M.sin(i * M.PI / 8) * extent / metric.row
        }));
        return crown.every((point) => point.column >= surface.bounds.west && point.column <= surface.bounds.east && point.row >= surface.bounds.north && point.row <= surface.bounds.south && isDry(surface, point)) && !waterOverlaps(surface, crown);
      }, riverside = new Uint8Array(coordinates.length);
      const valueNoise = (x: any, y: any, scale: any, salt: any) => {
        const u = x / scale, v = y / scale, i = M.floor(u), j = M.floor(v), ease = (t: any) => t * t * (3 - 2 * t), a = ease(u - i), b = ease(v - j), at = (xx: any, yy: any) => random(seed ^ salt, M.imul(xx, 73856093) ^ M.imul(yy, 19349663)), low = at(i, j) * (1 - a) + at(i + 1, j) * a, high = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
        return low * (1 - b) + high * b;
      };
      const forestSignal = (p: any) => {
        const x = (p.column - center.column) * metric.column, y = (p.row - center.row) * metric.row, slope = elevationAt(surface, p, surface.slopes), riparian = channels.reduce((best: any, ch: any) => {
          const near = distanceToLine(p, ch.points, metric);
          return M.max(best, M.exp(-((M.max(0, near.distance - near.widthMetres / 2e3) / 0.12) ** 2)));
        }, 0);
        return valueNoise(x, y, 0.85, 103) * 0.55 + valueNoise(x, y, 0.29, 193) * 0.3 + valueNoise(x, y, 0.075, 317) * 0.15 + M.min(0.17, slope * 0.9) + riparian * 0.12;
      };
      const cover = coordinates.map((p: any, i: any) => {
        let value = M.min(
          forestSignal(p) - 0.53,
          cityClearance(p) / stepKm,
          surface.elevationMetres[i] / 10,
          villageClearance(p) / stepKm
        );
        if (surface.lakeDepths) value = M.min(value, -surface.lakeDepths[i] / 10);
        for (const channel of channels) {
          const near = distanceToLine(p, channel.points, metric);
          value = M.min(value, (near.distance - near.widthMetres / 2e3 - 0.02) / stepKm);
          if (near.distance < 0.18) riverside[i] = 1;
        }
        for (const fieldIndex of fieldCandidates(polygonBounds([p]))) {
          const b = fieldBoxes[fieldIndex];
          if (p.column < b.west - stepKm / metric.column || p.column > b.east + stepKm / metric.column || p.row < b.north - stepKm / metric.row || p.row > b.south + stepKm / metric.row) continue;
          const polygon = b.field.points, distance = distanceToLine(p, b.boundary, metric).distance;
          value = M.min(value, (inside(p, polygon) ? -distance : distance) / stepKm);
        }
        return value;
      });
      const free = coordinates.map((p: any, i: any) => land[i] && groundAvailable(p));
      for (let row = 1; row < SIZE - 2; row++) for (let column = 1; column < SIZE - 2; column++) {
        const index = row * SIZE + column;
        for (const triangle of [[index, index + 1, index + SIZE + 1], [index, index + SIZE + 1, index + SIZE]]) {
          if (triangle.every((i) => cover[i] <= 0)) continue;
          const polygon = [];
          for (let edge = 0; edge < 3; edge++) {
            const first = triangle[edge], last = triangle[(edge + 1) % 3], a = coordinates[first], b = coordinates[last], va = cover[first], vb = cover[last];
            if (va > 0) polygon.push(a);
            if (va > 0 !== vb > 0) {
              const t = va / (va - vb);
              polygon.push({ row: a.row + (b.row - a.row) * t, column: a.column + (b.column - a.column) * t });
            }
          }
          if (polygon.length >= 3) woods.push(polygon);
        }
      }
      for (let row = 1; row < SIZE - 2; row++) for (let column = 1; column < SIZE - 2; column++) {
        const index = row * SIZE + column, p = coordinates[index];
        if (!free[index]) continue;
        const value = forestSignal(p);
        if (value > 0.47) {
          const count = value > 0.63 ? 6 : value > 0.53 ? 4 : 1;
          for (let n = 0; n < count; n++) {
            const x = column + (random(seed, index * 9 + n) - 0.5) * 0.85, y = row + (random(seed, index * 9 + n + 4) - 0.5) * 0.85;
            const point = { row: surface.bounds.north + y / (SIZE - 1) * (surface.bounds.south - surface.bounds.north), column: surface.bounds.west + x / (SIZE - 1) * (surface.bounds.east - surface.bounds.west) };
            const radiusMetres = 7 + random(seed, index + n) * 8;
            if (available(point, radiusMetres / 1e3) && forestSignal(point) > 0.47) trees.push({ point, radiusMetres, priority: random(seed, index * 13 + n + 8291) });
          }
        } else if (slopes[index] > 0.035 && random(seed, index) < 0.18) rocks.push({ row: p.row, column: p.column });
      }
      return { woodland: woods, trees: trees.sort((a, b) => a.priority - b.priority).slice(0, 6500).map(({ priority, ...tree }) => tree), rocks };
    }
    function geographicNames(recipe: any, context: any, site: any, metric: any) {
      const result = [], c = recipe.location, f = site.surface, b = f.bounds;
      const SIZE = f.rows;
      const featureCategory = (kind: any) => ["river", "valley", "gorge", "lowland-valley"].includes(kind) ? "rivers" : ["mountain", "peak", "ridge", "hills", "foothills", "steep-slope", "snow-mountain", "volcano"].includes(kind) ? "mountains" : kind === "lake" ? "lakes" : ["sea", "inland-sea", "bay", "strait"].includes(kind) ? "seas" : "regions", used = new Set((context.namedFeatures || []).flatMap((feature: any) => [feature.name, namingCore(feature.name, featureCategory(feature.kind))]));
      const name = (category: any, suffix: any, salt: any) => nameFromComposition(recipe.namePool, category, {
        composition: recipe.naming.composition,
        seed: recipe.seed,
        salt,
        used,
        suffix,
        libraryId: recipe.naming.libraryId
      });
      for (const feature of context.namedFeatures || []) result.push({
        id: "world-" + feature.id,
        name: feature.name,
        kind: feature.kind === "river" ? "river" : "terrain",
        anchor: feature.location,
        priority: 4,
        detailLevel: 0
      });
      for (const [i, ch] of site.channels.entries()) {
        const anchor = ch.points[M.floor(ch.points.length * 0.53)], riverName = name("rivers", ch.kind === "river" ? "\u6CB3" : "\u6EAA", 5100 + i);
        result.push({ id: "supply-river-" + i, name: riverName, kind: "river", anchor, priority: 2, detailLevel: 0 });
        ch.name = riverName;
      }
      for (const [i, lake] of site.lakes.entries()) {
        lake.name = name("lakes", "\u6E56", 5119 + i);
        result.push({ id: "local-lake-" + i, name: lake.name, kind: "river", anchor: lake.anchor, priority: 1, detailLevel: 0 });
      }
      const candidates = [], separation = site.radiusKm * 0.35, rangeX = M.ceil(separation / ((b.east - b.west) * metric.column / (SIZE - 1))), rangeY = M.ceil(separation / ((b.south - b.north) * metric.row / (SIZE - 1)));
      let drySamples = null;
      for (let y = 3; y < SIZE - 3; y++) for (let x = 3; x < SIZE - 3; x++) {
        const i = y * SIZE + x, z = f.elevationMetres[i];
        if ([-SIZE - 1, -SIZE, -SIZE + 1, -1, 1, SIZE - 1, SIZE, SIZE + 1].some((d) => f.elevationMetres[i + d] > z)) continue;
        const p = { row: b.north + y / (SIZE - 1) * (b.south - b.north), column: b.west + x / (SIZE - 1) * (b.east - b.west) };
        if (!isDry(f, p)) continue;
        if (M.hypot((p.row - c.row) * metric.row, (p.column - c.column) * metric.column) < recipe.urban.radiusKm * 0.9) continue;
        if (!drySamples) drySamples = Array.from({ length: SIZE * SIZE }, (_, index) => {
          const q = { row: b.north + M.floor(index / SIZE) / (SIZE - 1) * (b.south - b.north), column: b.west + index % SIZE / (SIZE - 1) * (b.east - b.west) };
          return { ...q, dry: isDry(f, q) };
        });
        let minimum = z;
        for (let yy = M.max(0, y - rangeY); yy <= M.min(SIZE - 1, y + rangeY); yy++) for (let xx = M.max(0, x - rangeX); xx <= M.min(SIZE - 1, x + rangeX); xx++) {
          const q = drySamples[yy * SIZE + xx];
          if (q.dry && M.hypot((p.row - q.row) * metric.row, (p.column - q.column) * metric.column) <= separation) minimum = M.min(minimum, f.elevationMetres[yy * SIZE + xx]);
        }
        if (z - minimum < 30) continue;
        const grade = M.max(...[-SIZE - 1, -SIZE, -SIZE + 1, -1, 0, 1, SIZE - 1, SIZE, SIZE + 1].map((d) => f.slopes[i + d]));
        candidates.push({ p, z, localDryReliefMetres: z - minimum, suffix: grade > 0.065 ? "\u5CF0" : grade > 0.018 ? "\u4E18\u9675" : "\u9AD8\u5730" });
      }
      const peaks: any = [];
      for (const peak of candidates.sort((a, z) => z.z - a.z)) {
        if (peaks.some((p: any) => M.hypot((p.p.row - peak.p.row) * metric.row, (p.p.column - peak.p.column) * metric.column) < separation)) continue;
        peaks.push(peak);
        if (peaks.length === 3) break;
      }
      for (const [i, peak] of peaks.entries()) {
        const title = name("mountains", peak.suffix, 5200 + i);
        result.push({
          id: "local-peak-" + i,
          name: title + " \xB7 " + M.round(peak.z) + " m",
          kind: "terrain",
          anchor: peak.p,
          priority: 3,
          detailLevel: 0,
          spot: true,
          localDryReliefMetres: peak.localDryReliefMetres
        });
      }
      const cells = /* @__PURE__ */ new Map();
      const spanX = Math.max(1e-9, b.east - b.west), spanY = Math.max(1e-9, b.south - b.north);
      for (const polygon of site.woodland) {
        if (!polygon.length) continue;
        const p = { row: polygon.reduce((s: any, p2: any) => s + p2.row, 0) / polygon.length, column: polygon.reduce((s: any, p2: any) => s + p2.column, 0) / polygon.length };
        const x = M.max(0, M.min(SIZE - 1, M.floor((p.column - b.west) / spanX * (SIZE - 1))));
        const y = M.max(0, M.min(SIZE - 1, M.floor((p.row - b.north) / spanY * (SIZE - 1))));
        cells.set(y * SIZE + x, p);
      }
      const woods = [];
      const dirs4: readonly [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      while (cells.size) {
        const first = cells.keys().next().value, queue = [first], points = [];
        cells.delete(first);
        for (let k = 0; k < queue.length; k++) {
          const i = queue[k], x = i % SIZE, y = M.floor(i / SIZE);
          points.push({ row: b.north + (y + 0.5) / (SIZE - 1) * (b.south - b.north), column: b.west + (x + 0.5) / (SIZE - 1) * (b.east - b.west) });
          for (const [dx, dy] of dirs4) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue;
            const ni = ny * SIZE + nx;
            if (cells.has(ni)) {
              cells.delete(ni);
              queue.push(ni);
            }
          }
        }
        if (points.length > 5) woods.push(points);
      }
      for (const [i, wood] of woods.sort((a, z) => z.length - a.length).slice(0, 4).entries()) {
        const mid = { row: wood.reduce((s, p) => s + p.row, 0) / wood.length, column: wood.reduce((s, p) => s + p.column, 0) / wood.length }, anchor = wood.reduce((a, p) => M.hypot(p.row - mid.row, p.column - mid.column) < M.hypot(a.row - mid.row, a.column - mid.column) ? p : a, wood[0]);
        result.push({ id: "local-wood-" + i, name: name("regions", "\u6797", 5300 + i), kind: "forest", anchor, priority: 5, detailLevel: 0 });
      }
      for (const [i, island] of (site.coastal.islands || []).entries()) result.push({ id: "local-island-" + i, name: name("regions", "\u5C9B", 5400 + i), kind: "terrain", anchor: island.anchor, priority: 2, detailLevel: 0 });
      for (const [i, line] of site.contours.entries()) if (line.major && line.anchor) result.push({ id: "contour-" + i, name: line.elevation + " m", kind: "elevation", anchor: line.anchor, priority: 8, detailLevel: 0 });
      return result;
    }
    window.WorldAtlasCitySite = { generate, inhabitedExtent, elevationAt, isDry, waterOverlaps, surfaceTriangles, nameFromPool, nameFromComposition, namingCore, unionPolygons, unionWallBuffers, boundsCandidates, woodlandRoadClearance, clearTreeCrowns, intersectPolygons: import_polygon_clipping.default.intersection, distanceToChannel: (point: any, channel: any, metric: any) => distanceToLine(point, channel.points, metric) };
  })();
Object.defineProperty(window.WorldAtlasCitySite,"generatorId",{value:"7e73804e46a9881ee241bc87ea02dc5e21da984b09c22746670d7fd766a5f020",enumerable:true});
