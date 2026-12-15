use std::cell::RefCell;

// 降水终算段（climate.js simulate 的 pr/passing/weightsByCell 逐格循环镜像）：
// 海岸链（暖流/背风/贸易 inversed 等多道闸门）+ normalAdjustment(RAIN) + moistureTerms 路由，
// 再叠加过境天气系统瞬时降水（8 向 vapour 加权 + pow .78）。逐行 summer/winter/spring/warm
// 与 ridge（log1p 项）、dirs 由 JS 预算传入；exp/pow/ln 直算，容差验收。

fn smoothstep(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[derive(Default)]
struct Precip {
    w: usize,
    h: usize,
    pr: Vec<f32>,
    passing: Vec<f32>,
    weights: Vec<f32>,
    rain: Vec<f32>,
    background: Vec<f32>,
    coastal: Vec<f32>,
    breeze: Vec<f32>,
    wind_sea: Vec<f32>,
    t: Vec<f32>,
    pp: Vec<f32>,
    u: Vec<f32>,
    v: Vec<f32>,
    contin: Vec<f32>,
    dist_land: Vec<f32>,
    dist_ocean: Vec<f32>,
    ec: Vec<f32>,
    regional_land: Vec<f32>,
    f_east_sea: Vec<f32>,
    f_west_sea: Vec<f32>,
    f_eq_sea: Vec<f32>,
    f_east_lee: Vec<f32>,
    f_west_lee: Vec<f32>,
    infl: [Vec<f32>; 7],
    tfields: [Vec<f32>; 8],
    is_land: Vec<u8>,
    coast_land: Vec<i32>,
    lat: Vec<f32>,
    itcz_arr: Vec<f32>,
    itcz_mix: Vec<f32>,
    bands: Vec<f64>,
    ridge: Vec<f64>,
    rain_weights: Vec<f64>,
    moisture_path: Vec<f64>,
    dirs: Vec<f64>,
    summer_row: Vec<f64>,
    winter_row: Vec<f64>,
    spring_row: Vec<f64>,
    warm_row: Vec<f64>,
    // normal_adjust 专用行：JS 侧按 min(1.55, tilt/EARTH_TILT) 钳制后传入；
    // warm_row/spring_row 本身保持未钳制（dry_west 与 moisture_terms 用原值，与 JS 一致）。
    normal_warm_row: Vec<f64>,
    normal_spring_row: Vec<f64>,
    path_out: [f64; 20],
}

impl Precip {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        // ridge 为 Vec<f64>（8 字节）、bands 为 h*4 个 f64（32 字节/行），按各自元素大小收紧上限。
        if cells == 0 || cells > isize::MAX as usize / 8 || h > isize::MAX as usize / 32 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.pr.resize(cells, 0.0);
        self.passing.resize(cells, 0.0);
        self.weights.resize(cells, 0.0);
        self.rain.resize(cells, 0.0);
        self.background.resize(cells, 0.0);
        self.coastal.resize(cells, 0.0);
        self.breeze.resize(cells, 0.0);
        self.wind_sea.resize(cells, 0.0);
        self.t.resize(cells, 0.0);
        self.pp.resize(cells, 0.0);
        self.u.resize(cells, 0.0);
        self.v.resize(cells, 0.0);
        self.contin.resize(cells, 0.0);
        self.dist_land.resize(cells, 0.0);
        self.dist_ocean.resize(cells, 0.0);
        self.ec.resize(cells, 0.0);
        self.regional_land.resize(cells, 0.0);
        self.f_east_sea.resize(cells, 0.0);
        self.f_west_sea.resize(cells, 0.0);
        self.f_eq_sea.resize(cells, 0.0);
        self.f_east_lee.resize(cells, 0.0);
        self.f_west_lee.resize(cells, 0.0);
        for f in self.infl.iter_mut() {
            f.resize(cells, 0.0);
        }
        for f in self.tfields.iter_mut() {
            f.resize(cells, 0.0);
        }
        self.is_land.resize(cells, 0);
        self.coast_land.resize(cells, 0);
        self.lat.resize(h, 0.0);
        self.itcz_arr.resize(w, 0.0);
        self.itcz_mix.resize(h, 0.0);
        self.bands.resize(h * 4, 0.0);
        self.ridge.resize(cells, 0.0);
        self.rain_weights.resize(32, 0.0);
        self.moisture_path.resize(20, 0.0);
        self.dirs.resize(16, 0.0);
        self.summer_row.resize(h, 0.0);
        self.winter_row.resize(h, 0.0);
        self.spring_row.resize(h, 0.0);
        self.warm_row.resize(h, 0.0);
        self.normal_warm_row.resize(h, 0.0);
        self.normal_spring_row.resize(h, 0.0);
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn normal_adjust(&self, y: usize, i: usize, base: f64, cell_km: f64) -> f64 {
        let warm = self.normal_warm_row[y];
        let spring = self.normal_spring_row[y];
        let j = self.coast_land[i];
        if j < 0 || (j as usize) >= self.f_east_sea.len() {
            return 0.0;
        }
        let ju = j as usize;
        let b = &self.bands[y * 4..y * 4 + 4];
        let (tropical, high, middle, polar) = (b[0], b[1], b[2], b[3]);
        let east = self.f_east_sea[ju] as f64;
        let west = self.f_west_sea[ju] as f64;
        let equator = self.f_eq_sea[ju] as f64;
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
            dry_west, tropical_sea, frontal_sea, self.ridge[i],
            warm, warm * inland, warm * wet_east,
            warm * dry_west, warm * tropical_sea, warm * frontal_sea,
            spring, spring * inland, spring * dry_west,
            spring * tropical, base, base * tropical,
            base * high, base * polar,
        ];
        let mut sum = 0.0f64;
        for k in 0..32 {
            sum += self.rain_weights[k] * terms[k];
        }
        let factor = if self.is_land[i] != 0 {
            1.0
        } else {
            (1.0 - self.dist_land[i] as f64 / (3.0 * cell_km)).max(0.0)
        };
        sum * factor
    }

    fn moisture_terms(&mut self, j: usize, tropical: f64, subtropical: f64, middle: f64, warm: f64, spring: f64) {
        let e = self.infl[0][j] as f64;
        let w = self.infl[1][j] as f64;
        let q = self.infl[2][j] as f64;
        let land = self.infl[3][j] as f64;
        let mountain = self.infl[4][j] as f64;
        let west_ridge = self.infl[5][j] as f64;
        let east_ridge = self.infl[6][j] as f64;
        let out = &mut self.path_out;
        out[0] = 1.0;
        out[1] = e;
        out[2] = w;
        out[3] = q;
        out[4] = land;
        out[5] = tropical * e;
        out[6] = tropical * w;
        out[7] = tropical * q;
        out[8] = subtropical * e;
        out[9] = subtropical * w;
        out[10] = subtropical * q;
        out[11] = middle * west_ridge;
        out[12] = tropical * east_ridge;
        out[13] = mountain;
        out[14] = west_ridge;
        out[15] = east_ridge;
        out[16] = warm * q * land;
        out[17] = warm * mountain * e.max(w).max(q);
        out[18] = warm * west_ridge;
        out[19] = spring * mountain;
    }

    #[allow(clippy::too_many_arguments)]
    fn run(&mut self, h_e: f64, f_e: f64, cell_km: f64, moisture: f64, vapour_gain: f64, extra_moisture: f64, itcz_base: f64) {
        // 输出清零：prepare 的 resize 复用容量不清零旧元素，passing/weights 又只对近岸格写入，
        // 同一实例二次调用时远海格会残留上次结果（与 evap 的清零口径一致）。
        for v in self.passing.iter_mut() {
            *v = 0.0;
        }
        for v in self.weights.iter_mut() {
            *v = 0.0;
        }
        let (w, h) = (self.w, self.h);
        if w == 0 || h == 0 {
            return;
        }
        let cells = self.f_east_sea.len();
        for y in 0..h {
            let lat = self.lat[y] as f64;
            let al = lat.abs();
            let warm = self.warm_row[y];
            let summer = self.summer_row[y];
            let winter = self.winter_row[y];
            let spring = self.spring_row[y];
            for x in 0..w {
                let i = y * w + x;
                let shore = self.coast_land[i];
                let itcz_at = itcz_base + self.itcz_arr[x] as f64 * self.itcz_mix[y] as f64;
                let belt_latitude = (lat - 0.65 * itcz_at).abs();
                let zb1 = (belt_latitude - h_e + 4.0) / 13.0;
                let high_belt = (-(zb1 * zb1)).exp();
                let zb2 = (belt_latitude - h_e + 3.0 - 7.0 * warm) / 15.0;
                let dry_west = (-(zb2 * zb2)).exp();
                let zb3 = (belt_latitude - h_e - 1.0) / 15.0;
                let moist_east = (-(zb3 * zb3)).exp();
                let zb4 = belt_latitude / 12.0;
                let equatorial = (-(zb4 * zb4)).exp();
                let west_wind = smoothstep(h_e - 4.0, h_e + 10.0, belt_latitude);
                let coastal_mix = if self.is_land[i] != 0 {
                    1.0
                } else if shore < 0 || (shore as usize) >= cells {
                    0.0
                } else {
                    (1.0 - self.dist_land[i] as f64 / (3.0 * cell_km)).max(0.0)
                };
                let rain_mm = self.rain[i] as f64 * (14400.0 - 2000.0 * coastal_mix);
                let mut mm = (if rain_mm > 900.0 {
                    900.0 + (rain_mm - 900.0) * 0.4
                } else {
                    rain_mm
                }) + self.background[i] as f64;
                if shore >= 0 && (shore as usize) < cells {
                    let ju = shore as usize;
                    let marine_rain = mm;
                    let east = self.f_east_sea[ju] as f64;
                    let west = self.f_west_sea[ju] as f64;
                    let south = self.f_eq_sea[ju] as f64;
                    let onshore = east.max(south * (0.28 + 0.72 * summer));
                    let lee = west_wind * self.f_west_lee[ju] as f64 + (1.0 - west_wind) * self.f_east_lee[ju] as f64;
                    let subsidence = 1.0 - 0.85 * high_belt * (1.0 - onshore);
                    let cold_margin = (1.85 * west).min(1.0) * dry_west * (1.0 - 0.85 * east) * (1.0 - 0.87 * winter);
                    let shadow = 0.22 + 0.78 / (1.0 + lee / 550.0);
                    mm *= subsidence * (1.0 - 0.95 * cold_margin) * shadow;
                    let warm_sea = (1.0 + self.coastal[i] as f64 * 0.07).clamp(0.55, 1.35);
                    let seasonal_inflow = summer * ((self.breeze[i] as f64).max(0.0) / 2.0 + 0.3).min(1.0);
                    let eastern_air = moist_east * east * (130.0 + 145.0 * summer + 60.0 * winter)
                        / (1.0 + (self.f_west_lee[ju] as f64 - 350.0).max(0.0) * west_wind / 530.0);
                    let zt = (al - h_e + 12.0) / 11.0;
                    let tropical_fetch = (-(zt * zt)).exp();
                    let moisture_source = eastern_air + tropical_fetch * south * south *
                        (95.0 + 1360.0 * seasonal_inflow) * (1.0 - 0.38 * (-(self.coastal[ju] as f64)).max(0.0)).max(0.15);
                    mm += warm_sea * moisture_source + equatorial * (0.38 * mm + 115.0 * east);
                    mm = coastal_mix * mm + (1.0 - coastal_mix) * marine_rain;
                    let norm = self.normal_adjust(y, i, ((mm + 20.0) / 180.0).ln(), cell_km);
                    let b = &self.bands[y * 4..y * 4 + 4];
                    let (b0, b1) = (b[0], b[1]);
                    self.moisture_terms(ju, b0, b1, b[2], warm, spring);
                    let mut route = 0.0f64;
                    for k in 0..20 {
                        route += self.path_out[k] * self.moisture_path[k];
                    }
                    let factor = 0.9 * norm.clamp(-2.2, 2.2)
                        + coastal_mix * (0.19 + 0.93 * route.clamp(-1.7, 1.7));
                    // JS Math.max(0, NaN) = NaN，而 Rust f64::max 会丢掉 NaN 取另一操作数；
                    // factor 为 NaN 时（log 负数）必须保持 NaN 与 JS 一致。
                    let v = (mm + 12.0) * factor.exp() - 12.0;
                    mm = if v.is_nan() { v } else { v.max(0.0) };
                    let zi = (al - h_e + 12.0) / 15.0;
                    let trade_inversion = (-(zi * zi)).exp()
                        * (2.0 * west).min(1.0) * ((-(self.coastal[ju] as f64)) / 1.3).clamp(0.0, 1.0)
                        * ((self.f_east_lee[ju] as f64) / 1400.0).max(self.infl[6][ju] as f64).min(1.0);
                    let westerly_lee = smoothstep(h_e + 6.0, h_e + 17.0, al)
                        * (((self.f_west_lee[ju] as f64) - 350.0).max(0.0) / 1150.0).min(1.5);
                    let sb = self.breeze[i] as f64;
                    let moist_inflow = sb.max(0.0) / (2.5 + sb.abs());
                    let plateau_lift = (self.infl[4][ju] as f64).min(1.5) * self.infl[3][ju] as f64;
                    let deep_lowland = ((self.dist_ocean[ju] as f64) / 950.0).min(1.0)
                        / (1.0 + (self.ec[ju] as f64).max(0.0) / 600.0 + self.f_east_lee[ju] as f64 / 550.0);
                    mm = mm * (-coastal_mix * (3.4 * trade_inversion + 1.25 * westerly_lee)).exp()
                        + coastal_mix * (360.0 * b0 * deep_lowland * east.sqrt()
                            + 480.0 * b1 * summer * moist_inflow * east.max(south) * plateau_lift);
                }
                self.pr[i] = (mm * moisture) as f32;
                if shore >= 0 && (shore as usize) < cells {
                    let ju = shore as usize;
                    let u0 = self.u[i] as f64;
                    let v0 = self.v[i] as f64;
                    let speed = 3.0 + (u0 * u0 + v0 * v0).sqrt();
                    let (mut vapour, mut weights) = (0.0f64, 0.0f64);
                    for d in 0..8 {
                        let dx = self.dirs[2 * d];
                        let dy = self.dirs[2 * d + 1];
                        let wgt = 1.0 + 0.85 * (-dx * u0 + dy * v0) / (speed * (if dx != 0.0 && dy != 0.0 { std::f64::consts::SQRT_2 } else { 1.0 }));
                        vapour += wgt * self.tfields[d][ju] as f64;
                        weights += wgt;
                    }
                    let ph = lat - itcz_at;
                    let zc = ph / 15.0;
                    let conv = (-(zc * zc)).exp();
                    let zf = (ph.abs() - (h_e + f_e) / 2.0) / 16.0;
                    let front = (-(zf * zf)).exp();
                    let t = self.t[i] as f64;
                    let capacity = ((t + 14.0) / 30.0).clamp(0.10, 1.5);
                    let sb = self.breeze[i] as f64;
                    let inflow = summer * sb.max(0.0) / (2.0 + sb.abs());
                    let falling_air = (high_belt * ((self.pp[i] as f64 - 1009.0) / 10.0).max(0.0)).min(0.85);
                    let marine_stability = 1.0 - 0.75 * dry_west * (self.f_west_sea[ju] as f64 * 1.8).min(1.0)
                        * ((-(self.coastal[ju] as f64)) / 2.0).clamp(0.0, 1.0);
                    let transient_mm = (150.0 + 830.0 * conv + 370.0 * front + 340.0 * inflow) * capacity
                        * (vapour / weights).powf(0.78) * (1.0 - 0.82 * falling_air) * marine_stability;
                    self.passing[i] = (moisture * vapour_gain * transient_mm) as f32;
                    let lift = conv.max(front).max(inflow);
                    let inland_mix = extra_moisture * (0.10 + (0.50 + 0.20 * conv) * self.contin[i] as f64);
                    self.weights[i] = ((0.15 * lift + inland_mix) * (1.0 - falling_air) * marine_stability) as f32;
                    self.passing[i] = (self.passing[i] as f64 + 340.0 * moisture * inflow * self.wind_sea[i] as f64 * capacity) as f32;
                }
            }
        }
    }
}

thread_local! {
    static PRECIP: RefCell<Precip> = RefCell::new(Precip::default());
}

/// 槽位见 kernel-abi.ts PrecipBuffer。
#[no_mangle]
pub extern "C" fn precip_prepare(width: u32, height: u32) -> u32 {
    PRECIP.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn precip_buffer(index: u32) -> usize {
    PRECIP.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.pr.as_mut_ptr() as usize,
            1 => s.passing.as_mut_ptr() as usize,
            2 => s.weights.as_mut_ptr() as usize,
            3 => s.rain.as_mut_ptr() as usize,
            4 => s.background.as_mut_ptr() as usize,
            5 => s.coastal.as_mut_ptr() as usize,
            6 => s.breeze.as_mut_ptr() as usize,
            7 => s.wind_sea.as_mut_ptr() as usize,
            8 => s.t.as_mut_ptr() as usize,
            9 => s.pp.as_mut_ptr() as usize,
            10 => s.u.as_mut_ptr() as usize,
            11 => s.v.as_mut_ptr() as usize,
            12 => s.contin.as_mut_ptr() as usize,
            13 => s.dist_land.as_mut_ptr() as usize,
            14 => s.dist_ocean.as_mut_ptr() as usize,
            15 => s.ec.as_mut_ptr() as usize,
            16 => s.regional_land.as_mut_ptr() as usize,
            17 => s.f_east_sea.as_mut_ptr() as usize,
            18 => s.f_west_sea.as_mut_ptr() as usize,
            19 => s.f_eq_sea.as_mut_ptr() as usize,
            20 => s.f_east_lee.as_mut_ptr() as usize,
            21 => s.f_west_lee.as_mut_ptr() as usize,
            22 => s.infl[0].as_mut_ptr() as usize,
            23 => s.infl[1].as_mut_ptr() as usize,
            24 => s.infl[2].as_mut_ptr() as usize,
            25 => s.infl[3].as_mut_ptr() as usize,
            26 => s.infl[4].as_mut_ptr() as usize,
            27 => s.infl[5].as_mut_ptr() as usize,
            28 => s.infl[6].as_mut_ptr() as usize,
            29 => s.tfields[0].as_mut_ptr() as usize,
            30 => s.tfields[1].as_mut_ptr() as usize,
            31 => s.tfields[2].as_mut_ptr() as usize,
            32 => s.tfields[3].as_mut_ptr() as usize,
            33 => s.tfields[4].as_mut_ptr() as usize,
            34 => s.tfields[5].as_mut_ptr() as usize,
            35 => s.tfields[6].as_mut_ptr() as usize,
            36 => s.tfields[7].as_mut_ptr() as usize,
            37 => s.is_land.as_mut_ptr() as usize,
            38 => s.coast_land.as_mut_ptr() as usize,
            39 => s.lat.as_mut_ptr() as usize,
            40 => s.itcz_arr.as_mut_ptr() as usize,
            41 => s.itcz_mix.as_mut_ptr() as usize,
            42 => s.bands.as_mut_ptr() as usize,
            43 => s.ridge.as_mut_ptr() as usize,
            44 => s.rain_weights.as_mut_ptr() as usize,
            45 => s.moisture_path.as_mut_ptr() as usize,
            46 => s.dirs.as_mut_ptr() as usize,
            47 => s.summer_row.as_mut_ptr() as usize,
            48 => s.winter_row.as_mut_ptr() as usize,
            49 => s.spring_row.as_mut_ptr() as usize,
            50 => s.warm_row.as_mut_ptr() as usize,
            51 => s.normal_warm_row.as_mut_ptr() as usize,
            52 => s.normal_spring_row.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn precip_run(h_e: f64, f_e: f64, cell_km: f64, moisture: f64, vapour_gain: f64, extra_moisture: f64, itcz_base: f64) {
    PRECIP.with(|s| s.borrow_mut().run(h_e, f_e, cell_km, moisture, vapour_gain, extra_moisture, itcz_base));
}
