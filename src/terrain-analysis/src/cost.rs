use std::cell::RefCell;

// 城市代价场：与 town-worker buildCost 的逐格循环逐行对齐（f64 算术、结果存 f32）。
// JS 预计算整表传入的只有三项：snowMask（snowAt）、realmBad（magicCover 为岩/沼）、
// attract（水岸吸引因子，含 Math.exp，留在 JS 保证逐位一致）。
// fbil 双线性采样在本内核按原式复刻（先乘后加的分组、钳边规则一致）。

#[derive(Default)]
struct CostWorkspace {
    cost: Vec<f32>,
    land: Vec<i32>,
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
        if n == 0 || nf == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.cost.resize(cells, 0.0);
        self.land.resize(cells, 0);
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
        let s0 = 0.08f64;
        for k in 0..n * n {
            let i = (k % n) as f64;
            let j = (k / n) as f64;
            let x = -prm.half + i * prm.cell;
            let y = -prm.half + j * prm.cell;
            if self.land[k] <= 0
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
