use std::cell::RefCell;

// 逐季风场（climate.js simulate 季节循环的风段镜像）：三圈环流（sin 支）+ 气压梯度风
// （科氏偏转旋转）+ 海陆风 + 越赤道气流（tanh 定极行、exp 热带带），段内 seaBreeze += crossFlow。
// sin/cos/tanh/exp 直算，与 JS 可能差 1 ulp，容差验收。

const D2R: f64 = std::f64::consts::PI / 180.0;
const EARTH_TILT: f64 = 23.44;

fn smoothstep(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[derive(Default)]
struct Wind {
    w: usize,
    h: usize,
    u: Vec<f32>,
    v: Vec<f32>,
    breeze: Vec<f32>,
    pp: Vec<f32>,
    row_pressure: Vec<f32>,
    lat: Vec<f32>,
    cos_lat: Vec<f32>,
    regional_land: Vec<f32>,
    fetch_eq_sea: Vec<f32>,
    fetch_eq_deep: Vec<f32>,
    coast_x: Vec<f32>,
    coast_y: Vec<f32>,
    itcz_arr: Vec<f32>,
    itcz_mix: Vec<f32>,
}

impl Wind {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.u.resize(cells, 0.0);
        self.v.resize(cells, 0.0);
        self.breeze.resize(cells, 0.0);
        self.pp.resize(cells, 0.0);
        self.row_pressure.resize(h, 0.0);
        self.lat.resize(h, 0.0);
        self.cos_lat.resize(h, 0.0);
        self.regional_land.resize(cells, 0.0);
        self.fetch_eq_sea.resize(cells, 0.0);
        self.fetch_eq_deep.resize(cells, 0.0);
        self.coast_x.resize(cells, 0.0);
        self.coast_y.resize(cells, 0.0);
        self.itcz_arr.resize(w, 0.0);
        self.itcz_mix.resize(h, 0.0);
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn run(&mut self, decl_season: f64, decl_prev: f64, cell_km: f64, h_e: f64, f_e: f64, retro: f64, itcz_base: f64) {
        let (w, h) = (self.w, self.h);
        for y in 0..h {
            let lat = self.lat[y] as f64;
            let dx_km = cell_km * (self.cos_lat[y] as f64).max(0.08);
            let defl = -retro * 45.0 * D2R * (lat / 12.0).clamp(-1.0, 1.0);
            let cd = defl.cos();
            let sd = defl.sin();
            let hemi = (lat / 9.0).tanh();
            let al = lat.abs();
            let pole_row = (y as i64 - (hemi * 850.0 / cell_km + 0.5).floor() as i64).clamp(0, h as i64 - 1) as usize;
            let tropical_belt = (-((al - h_e + 12.0) / 16.0) * ((al - h_e + 12.0) / 16.0)).exp();
            let summer_contrast = (decl_season + 0.18 * decl_prev) * hemi / EARTH_TILT;
            for x in 0..w {
                let i = y * w + x;
                let ph = lat - (itcz_base + self.itcz_arr[x] as f64 * self.itcz_mix[y] as f64);
                let ap = ph.abs();
                let sg = if ph >= 0.0 { 1.0 } else { -1.0 };
                let (u0, v0) = if ap < h_e {
                    let t = ap / h_e;
                    let s = (std::f64::consts::PI * t).sin();
                    (-6.0 * (0.5 + 0.5 * s) * (1.0 - smoothstep(0.62, 1.0, t)), -sg * 3.2 * s)
                } else if ap < f_e {
                    let t = (ap - h_e) / (f_e - h_e);
                    let s = (std::f64::consts::PI * t).sin();
                    (9.0 * s, sg * 1.6 * s)
                } else {
                    let t = ((ap - f_e) / (90.0 - f_e)).min(1.0);
                    let s = (std::f64::consts::PI * t).sin();
                    (-4.0 * s, -sg * 1.5 * s)
                };
                let u0 = u0 * retro;
                let gx = (self.pp[y * w + (x + 1) % w] as f64 - self.pp[y * w + (x + w - 1) % w] as f64) / (2.0 * dx_km);
                let gy = if y > 0 && y < h - 1 {
                    (self.pp[i - w] as f64 - self.pp[i + w] as f64 - self.row_pressure[y - 1] as f64
                        + self.row_pressure[y + 1] as f64)
                        / (2.0 * cell_km)
                } else {
                    0.0
                };
                let ax = -gx * 200.0;
                let ay = -gy * 200.0;
                let rx = ax * cd - ay * sd;
                let ry = ax * sd + ay * cd;
                let thermal_low = self.regional_land[pole_row * w + x] as f64;
                let equator_air = 0.5 * (self.fetch_eq_sea[i] as f64 + self.fetch_eq_deep[i] as f64);
                let cross_flow = 10.0 * summer_contrast * tropical_belt * thermal_low * equator_air;
                let sb = self.breeze[i] as f64;
                self.u[i] = (u0 + rx + sb * self.coast_x[i] as f64 + retro * 0.90 * cross_flow) as f32;
                self.v[i] = (v0 + ry + sb * self.coast_y[i] as f64 + hemi * 0.85 * cross_flow) as f32;
                self.breeze[i] = (sb + cross_flow) as f32;
            }
        }
    }
}

thread_local! {
    static WIND: RefCell<Wind> = RefCell::new(Wind::default());
}

/// slot 0=u(出) 1=v(出) 2=seaBreeze(入/出) 3=Pp 4=rowPressure(H) 5=lat(H) 6=cosLat(H)
/// 7=regionalLand 8=fetchEquatorSea 9=fetchEquatorDeepSea 10=coastX 11=coastY 12=itczArr(W) 13=itczMix(H)
#[no_mangle]
pub extern "C" fn wind_prepare(width: u32, height: u32) -> u32 {
    WIND.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn wind_buffer(index: u32) -> usize {
    WIND.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.u.as_mut_ptr() as usize,
            1 => s.v.as_mut_ptr() as usize,
            2 => s.breeze.as_mut_ptr() as usize,
            3 => s.pp.as_mut_ptr() as usize,
            4 => s.row_pressure.as_mut_ptr() as usize,
            5 => s.lat.as_mut_ptr() as usize,
            6 => s.cos_lat.as_mut_ptr() as usize,
            7 => s.regional_land.as_mut_ptr() as usize,
            8 => s.fetch_eq_sea.as_mut_ptr() as usize,
            9 => s.fetch_eq_deep.as_mut_ptr() as usize,
            10 => s.coast_x.as_mut_ptr() as usize,
            11 => s.coast_y.as_mut_ptr() as usize,
            12 => s.itcz_arr.as_mut_ptr() as usize,
            13 => s.itcz_mix.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn wind_run(decl_season: f64, decl_prev: f64, cell_km: f64, h_e: f64, f_e: f64, retro: f64, itcz_base: f64) {
    WIND.with(|s| s.borrow_mut().run(decl_season, decl_prev, cell_km, h_e, f_e, retro, itcz_base));
}
