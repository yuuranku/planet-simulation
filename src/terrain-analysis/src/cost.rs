use std::cell::RefCell;

// 城市代价场：与 town-worker buildCost 的逐格循环逐行对齐（f64 算术、结果存 f32）。
// JS 预计算整表传入的只有三项：snowMask（snowAt）、realmBad（magicCover 为岩/沼）、
// attract（水岸吸引因子，含 Math.exp，留在 JS 保证逐位一致）。
// fbil 双线性采样在本内核按原式复刻（先乘后加的分组、钳边规则一致）。

#[derive(Default)]
struct CostWorkspace {
    cost: Vec<f32>,
    land: Vec<f32>,
    kind: Vec<u8>,
    slope: Vec<f32>,
    river_d: Vec<f32>,
    shore_d: Vec<f32>,
    snow_mask: Vec<u8>,
    realm_bad: Vec<u8>,
    attract: Vec<f64>,
    deep_ridge: Vec<u8>,
    deep_reserve: Vec<u8>,
    ancient_ridge: Vec<u8>,
    creek: Vec<f32>,
}

struct Params {
    n: usize,
    nf: usize,
    cf: f64,
    half: f64,
    cell: f64,
    for_build: bool,
    slope_cost: f64,
    max_slope: f64,
    flood_band: f64,
    creek_band2: f64,
    has_snow: bool,
    has_realm: bool,
    attract_on: bool,
    deep_on: bool,
    sealed_on: bool,
    ancient_on: bool,
    ancient_forest: bool,
    creek_on: bool,
}

fn fbil_u8(field: &[u8], nf: usize, cf: f64, half: f64, x: f64, y: f64) -> f64 {
    let nff = nf as f64;
    let mut fx = (x + half) / cf;
    let mut fy = (y + half) / cf;
    fx = if fx < 0.0 { 0.0 } else if fx > nff - 1.0001 { nff - 1.0001 } else { fx };
    fy = if fy < 0.0 { 0.0 } else if fy > nff - 1.0001 { nff - 1.0001 } else { fy };
    let i = fx as i64;
    let j = fy as i64;
    let tx = fx - i as f64;
    let ty = fy - j as f64;
    let k = (j * nf as i64 + i) as usize;
    let nf = nf;
    (field[k] as f64 * (1.0 - tx) + field[k + 1] as f64 * tx) * (1.0 - ty)
        + (field[k + nf] as f64 * (1.0 - tx) + field[k + nf + 1] as f64 * tx) * ty
}

fn fbil_f32(field: &[f32], nf: usize, cf: f64, half: f64, x: f64, y: f64) -> f64 {
    let nff = nf as f64;
    let mut fx = (x + half) / cf;
    let mut fy = (y + half) / cf;
    fx = if fx < 0.0 { 0.0 } else if fx > nff - 1.0001 { nff - 1.0001 } else { fx };
    fy = if fy < 0.0 { 0.0 } else if fy > nff - 1.0001 { nff - 1.0001 } else { fy };
    let i = fx as i64;
    let j = fy as i64;
    let tx = fx - i as f64;
    let ty = fy - j as f64;
    let k = (j * nf as i64 + i) as usize;
    (field[k] as f64 * (1.0 - tx) + field[k + 1] as f64 * tx) * (1.0 - ty)
        + (field[k + nf] as f64 * (1.0 - tx) + field[k + nf + 1] as f64 * tx) * ty
}

impl CostWorkspace {
    #[allow(clippy::too_many_arguments)]
    fn prepare(
        &mut self,
        n: usize,
        nf: usize,
        has_snow: bool,
        has_realm: bool,
        attract_on: bool,
        deep_on: bool,
        sealed_on: bool,
        ancient_on: bool,
        creek_on: bool,
    ) -> bool {
        let Some(cells) = n.checked_mul(n) else {
            return false;
        };
        let Some(fine_cells) = nf.checked_mul(nf) else {
            return false;
        };
        // nf==1 时双线性插值访问 k+1/k+nf+1 必越界；同时限制 f64 缓冲（/8）与 fine_cells 字节上限（/4）。
        if n == 0
            || nf < 2
            || cells > isize::MAX as usize / 8
            || fine_cells > isize::MAX as usize / 4
        {
            return false;
        }
        self.cost.resize(cells, 0.0);
        self.land.resize(cells, 0.0);
        self.kind.resize(cells, 0);
        self.slope.resize(cells, 0.0);
        self.river_d.resize(cells, 0.0);
        self.shore_d.resize(cells, 0.0);
        self.snow_mask.resize(if has_snow { cells } else { 0 }, 0);
        self.realm_bad.resize(if has_realm { cells } else { 0 }, 0);
        self.attract.resize(if attract_on { cells } else { 0 }, 0.0);
        self.deep_ridge.resize(if deep_on { fine_cells } else { 0 }, 0);
        self.deep_reserve.resize(if sealed_on { fine_cells } else { 0 }, 0);
        self.ancient_ridge.resize(if ancient_on { fine_cells } else { 0 }, 0);
        self.creek.resize(if creek_on { fine_cells } else { 0 }, 0.0);
        true
    }

    fn run(&mut self, prm: &Params) {
        let n = prm.n;
        let Some(cells) = n.checked_mul(n) else {
            return;
        };
        let Some(fine_cells) = prm.nf.checked_mul(prm.nf) else {
            return;
        };
        if n == 0
            || cells > self.cost.len()
            || (prm.for_build && prm.has_snow && cells > self.snow_mask.len())
            || (prm.has_realm && cells > self.realm_bad.len())
            || (prm.for_build && prm.attract_on && cells > self.attract.len())
        {
            return;
        }
        let need_fine = prm.deep_on || prm.ancient_on || (!prm.for_build && prm.creek_on);
        if need_fine && (prm.nf < 2 || !(prm.cf > 0.0) || !prm.cf.is_finite()) {
            return;
        }
        if (prm.deep_on && fine_cells > self.deep_ridge.len())
            || (prm.deep_on && prm.sealed_on && fine_cells > self.deep_reserve.len())
            || (prm.ancient_on && fine_cells > self.ancient_ridge.len())
            || (!prm.for_build && prm.creek_on && fine_cells > self.creek.len())
        {
            return;
        }
        let s0 = 0.08f64;
        for k in 0..cells {
            let i = (k % n) as f64;
            let j = (k / n) as f64;
            let x = -prm.half + i * prm.cell;
            let y = -prm.half + j * prm.cell;
            if self.land[k] <= 0.0
                || self.kind[k] == 4
                || (prm.for_build && prm.has_snow && self.snow_mask[k] != 0)
            {
                self.cost[k] = f32::INFINITY;
                continue;
            }
            let rd = self.river_d[k] as f64;
            let s = self.slope[k] as f64;
            let mut c = 1.0 + prm.slope_cost * (s / s0) * (s / s0);
            if prm.deep_on {
                let coeff = if prm.for_build { 6.2 } else { 4.8 };
                c += coeff * fbil_u8(&self.deep_ridge, prm.nf, prm.cf, prm.half, x, y) / 255.0;
                if prm.sealed_on {
                    let coeff2 = if prm.for_build { 6.0 } else { 2.0 };
                    c += coeff2 * fbil_u8(&self.deep_reserve, prm.nf, prm.cf, prm.half, x, y) / 255.0;
                }
            }
            if prm.ancient_on {
                let height = fbil_u8(&self.ancient_ridge, prm.nf, prm.cf, prm.half, x, y) / 255.0;
                if prm.ancient_forest {
                    c += height * if prm.for_build { 24.0 } else { 14.0 };
                } else {
                    c += height * height * if prm.for_build { 5.1 } else { 2.7 };
                }
            }
            if prm.has_realm && self.realm_bad[k] != 0 {
                c += if prm.for_build { 1.4 } else { 0.65 };
            }
            if prm.for_build {
                if s > prm.max_slope * 1.25 {
                    c += 30.0;
                }
                if rd < 0.0 {
                    self.cost[k] = f32::INFINITY;
                    continue;
                }
                if rd < prm.flood_band {
                    c += 4.0;
                }
                if prm.attract_on {
                    c *= self.attract[k];
                }
            } else {
                if s > 0.35 {
                    c += 12.0;
                }
                if prm.creek_on {
                    let d = fbil_f32(&self.creek, prm.nf, prm.cf, prm.half, x, y);
                    c += 6.0 * (1.0 - d / prm.creek_band2).max(0.0);
                }
            }
            self.cost[k] = c as f32;
        }
    }
}

thread_local! {
    static COST: RefCell<CostWorkspace> = RefCell::new(CostWorkspace::default());
}

#[no_mangle]
pub extern "C" fn cost_prepare(
    n: u32,
    nf: u32,
    has_snow: u32,
    has_realm: u32,
    attract_on: u32,
    deep_on: u32,
    sealed_on: u32,
    ancient_on: u32,
    creek_on: u32,
) -> u32 {
    COST.with(|c| {
        u32::from(c.borrow_mut().prepare(
            n as usize,
            nf as usize,
            has_snow != 0,
            has_realm != 0,
            attract_on != 0,
            deep_on != 0,
            sealed_on != 0,
            ancient_on != 0,
            creek_on != 0,
        ))
    })
}

#[no_mangle]
pub extern "C" fn cost_buffer(index: u32) -> usize {
    COST.with(|c| {
        let mut c = c.borrow_mut();
        match index {
            0 => c.cost.as_mut_ptr() as usize,
            1 => c.land.as_mut_ptr() as usize,
            2 => c.kind.as_mut_ptr() as usize,
            3 => c.slope.as_mut_ptr() as usize,
            4 => c.river_d.as_mut_ptr() as usize,
            5 => c.shore_d.as_mut_ptr() as usize,
            6 => c.snow_mask.as_mut_ptr() as usize,
            7 => c.realm_bad.as_mut_ptr() as usize,
            8 => c.attract.as_mut_ptr() as usize,
            9 => c.deep_ridge.as_mut_ptr() as usize,
            10 => c.deep_reserve.as_mut_ptr() as usize,
            11 => c.ancient_ridge.as_mut_ptr() as usize,
            12 => c.creek.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[allow(clippy::too_many_arguments)]
#[no_mangle]
pub extern "C" fn cost_run(
    n: u32,
    nf: u32,
    cf: f64,
    half: f64,
    cell: f64,
    for_build: u32,
    slope_cost: f64,
    max_slope: f64,
    flood_band: f64,
    creek_band2: f64,
    has_snow: u32,
    has_realm: u32,
    attract_on: u32,
    deep_on: u32,
    sealed_on: u32,
    ancient_on: u32,
    ancient_forest: u32,
    creek_on: u32,
) {
    let prm = Params {
        n: n as usize,
        nf: nf as usize,
        cf,
        half,
        cell,
        for_build: for_build != 0,
        slope_cost,
        max_slope,
        flood_band,
        creek_band2,
        has_snow: has_snow != 0,
        has_realm: has_realm != 0,
        attract_on: attract_on != 0,
        deep_on: deep_on != 0,
        sealed_on: sealed_on != 0,
        ancient_on: ancient_on != 0,
        ancient_forest: ancient_forest != 0,
        creek_on: creek_on != 0,
    };
    COST.with(|c| c.borrow_mut().run(&prm));
}

// 地形底图预处理：Eo/Dw 采样 + 两遍 boxB 盒模糊，与 terrainImageFine 前段逐行对齐。
// demS/depthS 用 f64 输出（绘制循环的 e/dp 原本就是 f64 的 fbil 返回值，不经 f32 舍入）。
#[derive(Default)]
struct TerrainPrep {
    dem: Vec<f32>,
    depth: Vec<f32>,
    eo: Vec<f32>,
    dw: Vec<f32>,
    tmp: Vec<f32>,
    mid: Vec<f32>,
    es: Vec<f32>,
    ds: Vec<f32>,
    dem_s: Vec<f64>,
    depth_s: Vec<f64>,
}

fn box_blur(src: &[f32], tmp: &mut [f32], out: &mut [f32], w: usize, h: usize, r: i32) {
    if w == 0 || h == 0 || r < 0 || r > i32::MAX / 2 - 1 || w > i32::MAX as usize || h > i32::MAX as usize {
        return;
    }
    let win = (2 * r as i64 + 1) as f64;
    let wi = w as i32;
    let hi = h as i32;
    for j in 0..hi {
        let row = (j as usize) * w;
        let mut acc = 0.0f64;
        for i in -r..=r {
            let idx = i.clamp(0, wi - 1) as usize;
            acc += src[row + idx] as f64;
        }
        for i in 0..wi {
            let iu = i as usize;
            tmp[row + iu] = (acc / win) as f32;
            let right = (i + r + 1).min(wi - 1) as usize;
            let left = (i - r).max(0) as usize;
            acc += src[row + right] as f64 - src[row + left] as f64;
        }
    }
    for i in 0..wi {
        let iu = i as usize;
        let mut acc = 0.0f64;
        for j in -r..=r {
            let jj = j.clamp(0, hi - 1) as usize;
            acc += tmp[jj * w + iu] as f64;
        }
        for j in 0..hi {
            let ju = j as usize;
            out[ju * w + iu] = (acc / win) as f32;
            let below = ((j + r + 1).min(hi - 1)) as usize;
            let above = ((j - r).max(0)) as usize;
            acc += tmp[below * w + iu] as f64 - tmp[above * w + iu] as f64;
        }
    }
}

impl TerrainPrep {
    fn prepare(&mut self, nf: usize, cells: usize) -> bool {
        let Some(fine_cells) = nf.checked_mul(nf) else {
            return false;
        };
        if nf < 2 || cells == 0 || fine_cells > isize::MAX as usize / 4 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.dem.resize(fine_cells, 0.0);
        self.depth.resize(fine_cells, 0.0);
        self.eo.resize(cells, 0.0);
        self.dw.resize(cells, 0.0);
        self.tmp.resize(cells, 0.0);
        self.mid.resize(cells, 0.0);
        self.es.resize(cells, 0.0);
        self.ds.resize(cells, 0.0);
        self.dem_s.resize(cells, 0.0);
        self.depth_s.resize(cells, 0.0);
        true
    }

    fn run(&mut self, nf: usize, cf: f64, half: f64, w2: usize, h: usize, s: f64, rad: i32, rad_w: i32) {
        let (Some(fine_cells), Some(cells)) = (nf.checked_mul(nf), w2.checked_mul(h)) else {
            return;
        };
        if nf < 2
            || w2 == 0
            || h == 0
            || !(cf > 0.0)
            || !cf.is_finite()
            || rad < 0
            || rad_w < 0
            || fine_cells > self.dem.len()
            || fine_cells > self.depth.len()
            || cells > self.eo.len()
        {
            return;
        }
        for j in 0..h {
            let y = -half + (j as f64 + 0.5) * s;
            for i in 0..w2 {
                let x = -half + (i as f64 + 0.5) * s;
                let idx = j * w2 + i;
                let dp = fbil_f32(&self.depth, nf, cf, half, x, y);
                let g = fbil_f32(&self.dem, nf, cf, half, x, y);
                self.dem_s[idx] = g;
                self.depth_s[idx] = dp;
                self.eo[idx] = (if dp > 0.0 { g + dp } else { g }) as f32;
                self.dw[idx] = (if dp > 0.0 { dp.min(14.0) } else { 0.0 }) as f32;
            }
        }
        // 两遍盒模糊：boxB(boxB(A))，tmp/mid 复用，前遍输出即后遍输入。
        let eo = std::mem::take(&mut self.eo);
        box_blur(&eo, &mut self.tmp, &mut self.mid, w2, h, rad);
        self.eo = eo;
        let mid = std::mem::take(&mut self.mid);
        box_blur(&mid, &mut self.tmp, &mut self.es, w2, h, rad);
        self.mid = mid;
        let dw = std::mem::take(&mut self.dw);
        box_blur(&dw, &mut self.tmp, &mut self.mid, w2, h, rad_w);
        self.dw = dw;
        let mid = std::mem::take(&mut self.mid);
        box_blur(&mid, &mut self.tmp, &mut self.ds, w2, h, rad_w);
        self.mid = mid;
    }
}

thread_local! {
    static TERRAIN_PREP: RefCell<TerrainPrep> = RefCell::new(TerrainPrep::default());
}

#[no_mangle]
pub extern "C" fn img_prepare(nf: u32, cells: u32) -> u32 {
    TERRAIN_PREP.with(|t| u32::from(t.borrow_mut().prepare(nf as usize, cells as usize)))
}

#[no_mangle]
pub extern "C" fn img_buffer(index: u32) -> usize {
    TERRAIN_PREP.with(|t| {
        let mut t = t.borrow_mut();
        match index {
            0 => t.dem.as_mut_ptr() as usize,
            1 => t.depth.as_mut_ptr() as usize,
            2 => t.eo.as_mut_ptr() as usize,
            3 => t.dw.as_mut_ptr() as usize,
            4 => t.tmp.as_mut_ptr() as usize,
            5 => t.mid.as_mut_ptr() as usize,
            6 => t.es.as_mut_ptr() as usize,
            7 => t.ds.as_mut_ptr() as usize,
            8 => t.dem_s.as_mut_ptr() as usize,
            9 => t.depth_s.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn img_run(nf: u32, cf: f64, half: f64, w2: u32, h: u32, s: f64, rad: i32, rad_w: i32) {
    TERRAIN_PREP.with(|t| {
        t.borrow_mut()
            .run(nf as usize, cf, half, w2 as usize, h as usize, s, rad, rad_w)
    });
}
