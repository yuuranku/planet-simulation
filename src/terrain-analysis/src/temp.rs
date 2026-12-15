use std::cell::RefCell;

// 逐季温度场（climate.js simulate 季节循环的温度段镜像）：逐行常量（ta/海洋冬温/季风带等十余项，
// 含 tanh/exp/smoothstep）由 JS 预算成 rowConst 传入；格点主体——陆海摆动、海陆风、岸区订正、
// normalAdjustment（normalTerms 32 项加权与 landFactor；其中 log1p 项 upwindRidge 由 JS 按格预算）
// 全是乘加，f64 运算、Float32 存储点与 JS 逐位一致。

const ROWP: usize = 12;

#[derive(Default)]
struct TempSeason {
    w: usize,
    h: usize,
    t_out: Vec<f32>,
    breeze: Vec<f32>,
    t0ann: Vec<f32>,
    is_land: Vec<u8>,
    lake_cover: Vec<f32>,
    contin_w: Vec<f32>,
    contin_s: Vec<f32>,
    coastal: Vec<f32>,
    anomaly: Vec<f32>,
    coast_land: Vec<i32>,
    coast_reach: Vec<f32>,
    dist_ocean: Vec<f32>,
    dist_land: Vec<f32>,
    ec: Vec<f32>,
    regional_land: Vec<f32>,
    f_east_sea: Vec<f32>,
    f_west_sea: Vec<f32>,
    f_equator_sea: Vec<f32>,
    f_east_lee: Vec<f32>,
    f_west_lee: Vec<f32>,
    row_const: Vec<f64>,
    bands: Vec<f64>,
    upwind_ridge: Vec<f64>,
    weights: Vec<f64>,
}

impl TempSeason {
    #[allow(clippy::too_many_arguments)]
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 || h > isize::MAX as usize / 96 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.t_out.resize(cells, 0.0);
        self.breeze.resize(cells, 0.0);
        self.t0ann.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.lake_cover.resize(cells, 0.0);
        self.contin_w.resize(cells, 0.0);
        self.contin_s.resize(cells, 0.0);
        self.coastal.resize(cells, 0.0);
        self.anomaly.resize(cells, 0.0);
        self.coast_land.resize(cells, 0);
        self.coast_reach.resize(cells, 0.0);
        self.dist_ocean.resize(cells, 0.0);
        self.dist_land.resize(cells, 0.0);
        self.ec.resize(cells, 0.0);
        self.regional_land.resize(cells, 0.0);
        self.f_east_sea.resize(cells, 0.0);
        self.f_west_sea.resize(cells, 0.0);
        self.f_equator_sea.resize(cells, 0.0);
        self.f_east_lee.resize(cells, 0.0);
        self.f_west_lee.resize(cells, 0.0);
        self.row_const.resize(h * ROWP, 0.0);
        self.bands.resize(h * 4, 0.0);
        self.upwind_ridge.resize(cells, 0.0);
        self.weights.resize(32, 0.0);
        true
    }

    fn normal_adjust(&self, y: usize, i: usize, warm: f64, spring: f64, base: f64, cell_km: f64) -> f64 {
        let j = self.coast_land[i];
        if j < 0 || (j as usize) >= self.f_east_sea.len() {
            return 0.0;
        }
        let ju = j as usize;
        let b = &self.bands[y * 4..y * 4 + 4];
        let (tropical, high, middle, polar) = (b[0], b[1], b[2], b[3]);
        let east = self.f_east_sea[ju] as f64;
        let west = self.f_west_sea[ju] as f64;
        let equator = self.f_equator_sea[ju] as f64;
        let inland = (self.dist_ocean[ju] as f64 / 1400.0).min(1.0);
        let landmass = self.regional_land[ju] as f64;
        let height = (self.ec[ju] as f64).max(0.0) / 2500.0;
        let ocean_heat = self.coastal[ju] as f64 / 4.0;
        let dry_interior = high * inland;
        let wet_east = high * east;
        let dry_west = high * west;
        let tropical_sea = tropical * equator;
        let frontal_sea = middle * west;
        let terms: [f64; 32] = [
            1.0, tropical, high, middle, polar,
            east, west, equator, inland, landmass,
            height, ocean_heat, dry_interior, wet_east,
            dry_west, tropical_sea, frontal_sea, self.upwind_ridge[i],
            warm, warm * inland, warm * wet_east,
            warm * dry_west, warm * tropical_sea, warm * frontal_sea,
            spring, spring * inland, spring * dry_west,
            spring * tropical, base, base * tropical,
            base * high, base * polar,
        ];
        let mut sum = 0.0f64;
        for k in 0..32 {
            sum += self.weights[k] * terms[k];
        }
        let factor = if self.is_land[i] != 0 {
            1.0
        } else {
            (1.0 - self.dist_land[i] as f64 / (3.0 * cell_km)).max(0.0)
        };
        sum * factor
    }

    fn run(&mut self, first: bool, cell_km: f64, temp_bias: f64, flux_term: f64) {
        let w = self.w;
        if w == 0 || self.h == 0 {
            return;
        }
        let cells = self.f_east_sea.len();
        for y in 0..self.h {
            let rc = &self.row_const[y * ROWP..y * ROWP + ROWP];
            let ta = rc[0];
            let ocean_winter = rc[1];
            let moist_lowland = rc[2];
            let inversion = rc[3];
            let land_response = rc[4];
            let ocean_swing = rc[5];
            let tropical_land = rc[6];
            let continental_cooling = rc[7];
            let ice_albedo = rc[8];
            let warm = rc[9];
            let spring = rc[10];
            let dq_neg = rc[11] != 0.0;
            for x in 0..w {
                let i = y * w + x;
                let land = self.is_land[i] != 0;
                let continentality = if land {
                    if dq_neg { self.contin_w[i] as f64 } else { self.contin_s[i] as f64 }
                } else {
                    0.15
                };
                let lake = self.lake_cover[i] as f64;
                let land_swing = (1.0 - lake) * (0.36 + 0.6 * continentality) * land_response + lake * ocean_swing;
                let contrast = land_swing - ocean_swing;
                let breeze = self.coast_reach[i] as f64 * (contrast * 0.75).clamp(-7.0, 7.0);
                self.breeze[i] = breeze as f32;
                let mut t;
                if land {
                    let onshore_mix = breeze.max(0.0) * 0.055;
                    t = ta + land_swing - onshore_mix * contrast + self.coastal[i] as f64 + tropical_land
                        - continental_cooling * self.contin_w[i] as f64 - ice_albedo;
                } else {
                    let offshore_mix = (-breeze).max(0.0) * 0.016;
                    t = ta + ocean_swing + offshore_mix * contrast + self.anomaly[i] as f64;
                    if t < -1.8 {
                        t = -1.8 + 0.55 * (t + 1.8);
                    }
                }
                let shore = self.coast_land[i];
                if shore >= 0 && (shore as usize) < cells {
                    let ju = shore as usize;
                    let east = self.f_east_sea[ju] as f64;
                    let west = self.f_west_sea[ju] as f64;
                    let cool_sea = (0.28 - self.coastal[i] as f64 / 2.0).clamp(0.0, 1.0);
                    t += west * ocean_winter - moist_lowland * east - west * cool_sea * inversion;
                }
                let reference_t = t - temp_bias - flux_term;
                let base = ((reference_t - 12.0) / 20.0).clamp(-2.0, 2.0);
                let norm = self.normal_adjust(y, i, warm, spring, base, cell_km);
                t += 0.85 * norm.clamp(-9.0, 9.0);
                self.t_out[i] = t as f32;
                if first {
                    self.t0ann[i] = 0.0;
                }
                self.t0ann[i] = (self.t0ann[i] as f64 + t / 4.0) as f32;
            }
        }
    }
}

thread_local! {
    static TEMP_SEASON: RefCell<TempSeason> = RefCell::new(TempSeason::default());
}

/// 槽位见 kernel-abi.ts TempBuffer。
#[no_mangle]
pub extern "C" fn temp_prepare(width: u32, height: u32) -> u32 {
    TEMP_SEASON.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn temp_buffer(index: u32) -> usize {
    TEMP_SEASON.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.t_out.as_mut_ptr() as usize,
            1 => s.breeze.as_mut_ptr() as usize,
            2 => s.t0ann.as_mut_ptr() as usize,
            3 => s.is_land.as_mut_ptr() as usize,
            4 => s.lake_cover.as_mut_ptr() as usize,
            5 => s.contin_w.as_mut_ptr() as usize,
            6 => s.contin_s.as_mut_ptr() as usize,
            7 => s.coastal.as_mut_ptr() as usize,
            8 => s.anomaly.as_mut_ptr() as usize,
            9 => s.coast_land.as_mut_ptr() as usize,
            10 => s.coast_reach.as_mut_ptr() as usize,
            11 => s.dist_ocean.as_mut_ptr() as usize,
            12 => s.dist_land.as_mut_ptr() as usize,
            13 => s.ec.as_mut_ptr() as usize,
            14 => s.regional_land.as_mut_ptr() as usize,
            15 => s.f_east_sea.as_mut_ptr() as usize,
            16 => s.f_west_sea.as_mut_ptr() as usize,
            17 => s.f_equator_sea.as_mut_ptr() as usize,
            18 => s.f_east_lee.as_mut_ptr() as usize,
            19 => s.f_west_lee.as_mut_ptr() as usize,
            20 => s.row_const.as_mut_ptr() as usize,
            21 => s.bands.as_mut_ptr() as usize,
            22 => s.upwind_ridge.as_mut_ptr() as usize,
            23 => s.weights.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn temp_run(first: u32, cell_km: f64, temp_bias: f64, flux_term: f64) {
    TEMP_SEASON.with(|s| s.borrow_mut().run(first != 0, cell_km, temp_bias, flux_term));
}
