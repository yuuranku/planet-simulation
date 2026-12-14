use std::cell::RefCell;

// 降水蒸发预备段（climate.js simulate 的 evap/background/rateB 逐格循环镜像）：
// 海洋蒸发（风速交换）、湖面蒸发、辐合/风暴高斯、距陆可达度、极地雪与降水率。
// cl 因子（含 simplex 调用）由 JS 预算传入；exp/hypot 直算，容差验收。

fn smoothstep(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[derive(Default)]
struct PrecipEvap {
    w: usize,
    h: usize,
    evap: Vec<f32>,
    rate_b: Vec<f32>,
    background: Vec<f32>,
    m: Vec<f32>,
    t: Vec<f32>,
    u: Vec<f32>,
    v: Vec<f32>,
    pp: Vec<f32>,
    anomaly: Vec<f32>,
    is_land: Vec<u8>,
    lake_cover: Vec<f32>,
    dist_ocean: Vec<f32>,
    ec: Vec<f32>,
    lat: Vec<f32>,
    itcz_arr: Vec<f32>,
    itcz_mix: Vec<f32>,
    itcz_width: Vec<f32>,
    cl: Vec<f64>,
}

impl PrecipEvap {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.evap.resize(cells, 0.0);
        self.rate_b.resize(cells, 0.0);
        self.background.resize(cells, 0.0);
        self.m.resize(cells, 0.0);
        self.t.resize(cells, 0.0);
        self.u.resize(cells, 0.0);
        self.v.resize(cells, 0.0);
        self.pp.resize(cells, 0.0);
        self.anomaly.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.lake_cover.resize(cells, 0.0);
        self.dist_ocean.resize(cells, 0.0);
        self.ec.resize(cells, 0.0);
        self.lat.resize(h, 0.0);
        self.itcz_arr.resize(w, 0.0);
        self.itcz_mix.resize(h, 0.0);
        self.itcz_width.resize(w, 0.0);
        self.cl.resize(cells, 0.0);
        true
    }

    fn run(&mut self, h_e: f64, f_e: f64, itcz_base: f64) {
        let (w, h) = (self.w, self.h);
        for v in self.evap.iter_mut() {
            *v = 0.0;
        }
        for y in 0..h {
            let lat = self.lat[y] as f64;
            let polar_snow = 24.0 * smoothstep(f_e + 5.0, 80.0, lat.abs());
            for x in 0..w {
                let i = y * w + x;
                let ph = lat - (itcz_base + self.itcz_arr[x] as f64 * self.itcz_mix[y] as f64);
                let land = self.is_land[i] != 0;
                let t = self.t[i] as f64;
                if !land {
                    let exchange = 0.89 + 0.025 * ((self.u[i] as f64).powi(2) + (self.v[i] as f64).powi(2)).sqrt().min(12.0);
                    let e = ((t + 7.0) / 34.0).clamp(0.1, 1.35) * (1.0 + 0.045 * self.anomaly[i] as f64) * exchange;
                    self.evap[i] = e as f32;
                }
                if land && self.lake_cover[i] != 0.0 {
                    let e = self.lake_cover[i] as f64 * ((t + 3.0) * 0.0015).clamp(0.0, 0.045);
                    self.evap[i] = e as f32;
                }
                let cl = self.cl[i];
                let zw = ph / self.itcz_width[x] as f64;
                let convergence = (-(zw * zw)).exp();
                let zs = (ph.abs() - (h_e + f_e) * 0.5) / 14.0;
                let storm = (-(zs * zs)).exp();
                let reach = if land {
                    let d = self.dist_ocean[i] as f64;
                    if d >= 1e9 {
                        0.0
                    } else {
                        0.28 + 0.72 / (1.0 + d / 1000.0 + (self.ec[i] as f64).max(0.0) / 3000.0)
                    }
                } else {
                    1.0
                };
                let capacity = ((t + 25.0) / 42.0).clamp(0.18, 1.45);
                self.background[i] = (((24.0 + 160.0 * convergence * cl + 84.0 * storm) * capacity + polar_snow) * reach) as f32;
                let pp = self.pp[i] as f64;
                let mut r = 0.02 + 0.13 * cl * convergence + 0.0045 * (1011.0 - pp).max(0.0);
                r *= (1.0 - (pp - 1014.0).max(0.0) * 0.06).clamp(0.22, 1.0);
                if land && t > 12.0 {
                    r += 0.03 * (((t - 12.0) / 14.0)).min(1.0);
                }
                r *= 1.0 - 0.4 * smoothstep(-6.0, -14.0, t);
                self.rate_b[i] = r as f32;
                self.m[i] = self.evap[i];
            }
        }
    }
}

thread_local! {
    static PRECIP_EVAP: RefCell<PrecipEvap> = RefCell::new(PrecipEvap::default());
}

/// slot 0=evap(出) 1=rateB(出) 2=background(出) 3=M(出) 4=T 5=u 6=v 7=Pp 8=anomaly 9=isLand
/// 10=lakeCover 11=distOcean 12=eC 13=lat(H) 14=itczArr(W) 15=itczMix(H) 16=itczWidth(W) 17=cl(f64)
#[no_mangle]
pub extern "C" fn evap_prepare(width: u32, height: u32) -> u32 {
    PRECIP_EVAP.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn evap_buffer(index: u32) -> usize {
    PRECIP_EVAP.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.evap.as_mut_ptr() as usize,
            1 => s.rate_b.as_mut_ptr() as usize,
            2 => s.background.as_mut_ptr() as usize,
            3 => s.m.as_mut_ptr() as usize,
            4 => s.t.as_mut_ptr() as usize,
            5 => s.u.as_mut_ptr() as usize,
            6 => s.v.as_mut_ptr() as usize,
            7 => s.pp.as_mut_ptr() as usize,
            8 => s.anomaly.as_mut_ptr() as usize,
            9 => s.is_land.as_mut_ptr() as usize,
            10 => s.lake_cover.as_mut_ptr() as usize,
            11 => s.dist_ocean.as_mut_ptr() as usize,
            12 => s.ec.as_mut_ptr() as usize,
            13 => s.lat.as_mut_ptr() as usize,
            14 => s.itcz_arr.as_mut_ptr() as usize,
            15 => s.itcz_mix.as_mut_ptr() as usize,
            16 => s.itcz_width.as_mut_ptr() as usize,
            17 => s.cl.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn evap_run(h_e: f64, f_e: f64, itcz_base: f64) {
    PRECIP_EVAP.with(|s| s.borrow_mut().run(h_e, f_e, itcz_base));
}
