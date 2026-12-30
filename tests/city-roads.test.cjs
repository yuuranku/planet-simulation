'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/city-roads.js'), 'utf8');
const roads = vm.runInNewContext(src + '\n;CityRoads');
const street = (pts, w = 5, cls = 1) => ({ pts, w, cls });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
function layout(network, deep) {
    const joints = [],
        runs = [];
    for (const { joint, data } of roads
        .layout({ roads: network, params: { wArterial: 12 }, half: 1600, deep })
        .values()) {
        assert.equal(data.length % 16, 0);
        assert.ok(data.every(Number.isFinite));
        for (let i = 0; i < data.length; i += 16) {
            const row = data.slice(i, i + 16);
            if (joint) {
                const [, , , , x, y, , , ax, ay, bx, by] = row;
                assert.ok((ax - x) * (by - y) > (ay - y) * (bx - x), '接面不应翻折或退化');
                joints.push(row);
            } else {
                const [x, y, u, v, a, b, , , m, n] = row;
                assert.ok(Math.hypot(u - x, v - y) > Math.abs(b * n - a * m), '街道两侧的截面不应交叉');
                runs.push(row);
            }
        }
    }
    return { joints, runs };
}

test('反向路段转弯跨瓦片，共用两侧边线与连续铺砖里程', () => {
    const { joints, runs } = layout([street([380, 0, 400, 0]), street([420, 20, 400, 0])]);
    assert.ok(!joints.some((j) => j[4] === 400));
    const a = runs.find((r) => r[2] === 400 && r[3] === 0);
    const b = runs.find((r) => r[0] === 400 && r[1] === 0);
    close(a[11], b[10]);
    close(a[11], 20);
    for (const sign of [-1, 1]) {
        const xy = (r, t) => {
            const dx = r[2] - r[0],
                dy = r[3] - r[1],
                k = (sign * r[4 + t]) / Math.hypot(dx, dy);
            return [r[2 * t] + (dx * r[8 + t] - dy) * k, r[2 * t + 1] + (dy * r[8 + t] + dx) * k];
        };
        const end = xy(a, 1),
            start = xy(b, 0);
        close(start[0], end[0]);
        close(start[1], end[1]);
    }
});

test('十字路口四条道路都在路缘外收口，八个半幅开口不生成横穿的路缘石', () => {
    const { joints, runs } = layout([
        street([-25, 0, 0, 0]),
        street([0, 0, 25, 0]),
        street([0, -25, 0, 0]),
        street([0, 25, 0, 0])
    ]);
    assert.ok(runs.every((r) => Math.min(Math.hypot(r[0], r[1]), Math.hypot(r[2], r[3])) >= 2.5));
    const centre = joints.filter((r) => r[4] === 0 && r[5] === 0);
    assert.equal(centre.length, 12);
    assert.equal(centre.filter((r) => r[0] === r[8] && r[1] === r[9] && r[2] === r[10] && r[3] === r[11]).length, 8);
});

test('桥头宽度与桥面同高，极短引道使用连续路口铺装，水下没有重复路面', () => {
    const { runs, joints } = layout([
        street([-20, 0, 0, 0]),
        street([0, 0, 0, 20]),
        street([0, 0, 6.5, 0]),
        { ...street([6.5, 0, 25, 0]), bridge: true },
        street([25, 0, 50, 0])
    ]);
    const h = joints.filter((r) => r[4] === 6.5 && r[5] === 0);
    assert.equal(h.length, 4);
    for (const sign of [-1, 1]) {
        const edge = h.find((r) => (r[0] === 6.5 && r[1] === sign * 2.65) || (r[2] === 6.5 && r[3] === sign * 2.65));
        assert.ok(edge);
        close(edge[edge[0] === 6.5 ? 12 : 13], 0.21 * 0.38 * 2.5);
    }
    const link = runs.find((r) => r[0] > 0 && r[0] < 6.5);
    assert.equal(link[7], 1);
    assert.ok(runs.every((r) => Math.max(r[0], r[2]) <= 6.5 || Math.min(r[0], r[2]) >= 25));
});

test('密集街口和变宽进城路避免反向拼片，市场街与大道共用砖缝', () => {
    const network = [
        street([0, 0, 1.15, 0], 19.87, 0),
        street([1.15, 10.5, 1.15, 0]),
        street([1.15, 0, 60, 0], 19.87, 0),
        street([1.15, 0, 1.15, -50]),
        street([0, 0, 1.15, 10.5], 6.5),
        { ...street([60, 0, 90, 7], 18, 0), marketStreet: true, widths: [19.87, 16] }
    ];
    for (const deep of [undefined, { cave: true }, { sealed: true }]) {
        const { joints, runs } = layout(network, deep);
        assert.ok(!joints.some((r) => r[4] === 60));
        assert.ok(runs.some((r) => r[7] === 1));
        assert.ok(runs.some((r) => r[4] !== r[5]));
    }
});
