'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { unzipSync, strFromU8 } = require('fflate');

// 使用仓库内置原始地形、板界和湖泊。统一暖湿气候使海湖隔离只依赖掩膜。
module.exports = function earthFields() {
    const bytes = fs.readFileSync(path.join(__dirname, '../../site/engine/data/earth/earth.planet.zip'));
    const files = unzipSync(bytes, { filter: (f) => f.name === 'world.json' });
    const { layers, width: W, height: H } = JSON.parse(strFromU8(files['world.json']));
    const filename = (key) => 'assets/' + layers[key] + '.bin';
    const selected = new Set(['plates', 'elevation', 'lakes'].map(filename));
    const data = unzipSync(bytes, { filter: (f) => selected.has(f.name) });
    const lakes = data[filename('lakes')];
    const elev = new Float32Array(data[filename('elevation')].slice().buffer);
    const { W: cW, H: cH, segments } = JSON.parse(strFromU8(data[filename('plates')]));
    const bSegs = segments.map((line) =>
        Float32Array.from(line, (v, i) => (i % 2 ? ((90 - v) * H) / 180 : ((v + 180) * W) / 360))
    );
    return {
        P: { W, H, cW, cH, elev, bSegs, terrainImport: { geology: 'surveyed', lakes } },
        K: { cW, cH },
        Cl: { Tann: new Float32Array(W * H).fill(26), Pann: new Float32Array(W * H).fill(1300) },
        Hy: {}
    };
};
