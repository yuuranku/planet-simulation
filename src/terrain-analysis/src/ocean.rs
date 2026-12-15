use std::cell::RefCell;

// 风带表层输运（climate.js oceanTransport 的镜像）：流函数 ψ 由海岸距离/东西向海距逐格成形，
// 平滑若干遍后差分得海流（年平均持续性缩放），再以四向交替 Gauss-Seidel 平流迭代温度异常。
// exp/tanh/hypot 直算（容差验收，与既有 climate 段同策略）；lat=0 时 sign 记 0 与 JS Math.sign 一致。

#[derive(Default)]
struct Ocean {
    w: usize,
    h: usize,
    cur_u: Vec<f32>,
    cur_v: Vec<f32>,
    anomaly: Vec<f32>,
    is_land: Vec<u8>,
    dist_land: Vec<f32>,
    west_d: Vec<f32>,
    east_d: Vec<f32>,
    lat: Vec<f32>,
    cos_lat: Vec<f32>,
    annual_air: Vec<f32>,
    psi: Vec<f32>,
    next: Vec<f32>,
    upwelling: Vec<f32>,
    seasonal_mean: Vec<f64>,
    lon_km: Vec<f64>,
}

fn sq(x: f64) -> f64 {
    x * x
}

impl Ocean {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.cur_u.resize(cells, 0.0);
        self.cur_v.resize(cells, 0.0);
        self.anomaly.resize(cells, 0.0);
        self.psi.resize(cells, 0.0);
        self.next.resize(cells, 0.0);
        self.upwelling.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.dist_land.resize(cells, 0.0);
        self.west_d.resize(cells, 0.0);
        self.east_d.resize(cells, 0.0);
        self.lat.resize(h, 0.0);
        self.cos_lat.resize(h, 0.0);
        self.annual_air.resize(h, 0.0);
        self.seasonal_mean.resize(h, 0.0);
        self.lon_km.resize(h, 0.0);
        true
    }

    fn run(&mut self, cell_km: f64, h_e: f64, f_e: f64, retro: f64) {
        let (w, h) = (self.w, self.h);
        for i in 0..self.cur_u.len() {
            self.psi[i] = 0.0;
            self.next[i] = 0.0;
            self.upwelling[i] = 0.0;
            self.cur_u[i] = 0.0;
            self.cur_v[i] = 0.0;
            self.anomaly[i] = 0.0;
        }
        let (mut north_land, mut south_land, mut band_area) = (0.0f64, 0.0f64, 0.0f64);
        for y in 0..h {
            if (self.lat[y] as f64).abs() > 50.0 {
                continue;
            }
            let weight = self.cos_lat[y] as f64;
            for x in 0..w {
                if self.lat[y] > 0.0 {
                    north_land += weight * self.is_land[y * w + x] as f64;
                } else {
                    south_land += weight * self.is_land[y * w + x] as f64;
                }
                band_area += weight * 0.5;
            }
        }
        let convergence_lat = 7.0 * (14.0 * (north_land - south_land) / band_area.max(1.0)).tanh();
        for y in 0..h {
            let lat = self.lat[y] as f64;
            let abs_lat = lat.abs();
            let dx = cell_km * (self.cos_lat[y] as f64).max(0.12);
            self.lon_km[y] = dx;
            self.seasonal_mean[y] = (self.annual_air[y] as f64 + 1.2).max(-1.8);
            let equatorial = (-sq(lat / 10.0)).exp();
            let sign = if lat > 0.0 {
                1.0
            } else if lat < 0.0 {
                -1.0
            } else {
                0.0
            };
            let subpolar = (-sq((abs_lat - f_e) / 13.0)).exp();
            let equator_offset = lat - convergence_lat;
            let counter_head = -0.35 * cell_km * h as f64 / 180.0 * 3.4
                * (equator_offset / 3.4).tanh()
                * (-(equator_offset * equator_offset) / 160.0).exp();
            for x in 0..w {
                let i = y * w + x;
                if self.is_land[i] != 0 {
                    continue;
                }
                let circumpolar = self.west_d[i] as f64 >= 999.0;
                let west_src = if retro > 0.0 { self.west_d[i] } else { self.east_d[i] } as f64;
                let east_src = if retro > 0.0 { self.east_d[i] } else { self.west_d[i] } as f64;
                let west = west_src * dx;
                let east = east_src * dx;
                let across = if circumpolar { 0.5 } else { west / (west + east) };
                let center = h_e + 7.0 * (across - 0.5);
                let subtropical = (-sq((abs_lat - center) / 17.0)).exp()
                    - (-sq((abs_lat + center) / 17.0)).exp();
                let basin = if circumpolar {
                    0.68
                } else {
                    (1.0 - (-west / 470.0).exp()) * (1.0 - (-east / 1050.0).exp()) * (1.12 - 0.73 * across)
                };
                let coast = 1.0 - (-(self.dist_land[i] as f64) / 290.0).exp();
                let counter = counter_head * (east.min(west) / 650.0).min(1.0);
                self.psi[i] = (retro * (sign * 610.0 * (subtropical - 0.52 * subpolar) * basin + counter) * coast) as f32;
                self.upwelling[i] = if circumpolar {
                    0.0
                } else {
                    ((1.7 - 3.6 * across) * equatorial
                        - 0.95 * (-east / 550.0).exp() * (-sq((abs_lat - h_e + 7.0) / 15.0)).exp()) as f32
                };
            }
        }
        let passes = ((400.0 / cell_km).round() as i64).clamp(2, 8) as usize;
        for _ in 0..passes {
            for y in 0..h {
                let row = y * w;
                let north = y.saturating_sub(1) * w;
                let south = (y + 1).min(h - 1) * w;
                for x in 0..w {
                    let i = row + x;
                    if self.is_land[i] != 0 {
                        continue;
                    }
                    let l = row + if x > 0 { x - 1 } else { w - 1 };
                    let r = row + if x + 1 < w { x + 1 } else { 0 };
                    self.next[i] = (0.4 * self.psi[i] as f64
                        + 0.15 * ((self.psi[l] as f64 + self.psi[r] as f64) + self.psi[north + x] as f64 + self.psi[south + x] as f64)) as f32;
                }
            }
            std::mem::swap(&mut self.psi, &mut self.next);
        }
        for y in 0..h {
            let row = y * w;
            let north = y.saturating_sub(1) * w;
            let south = (y + 1).min(h - 1) * w;
            let lat = self.lat[y] as f64;
            let lat_abs = lat.abs();
            let persist_a = 0.58 * (-sq(lat_abs / 10.0)).exp();
            let persist_b = 0.30 * (-sq((lat_abs - f_e + 5.0) / 10.0)).exp();
            let cv_term_head = 0.055 * (lat / 2.0).tanh() * (-sq(lat / 14.0)).exp();
            for x in 0..w {
                let i = row + x;
                if self.is_land[i] != 0 {
                    continue;
                }
                let l = row + if x > 0 { x - 1 } else { w - 1 };
                let r = row + if x + 1 < w { x + 1 } else { 0 };
                self.cur_u[i] = ((self.psi[south + x] as f64 - self.psi[north + x] as f64) / (2.0 * cell_km)) as f32;
                let mut cv = ((self.psi[r] as f64 - self.psi[l] as f64) / (2.0 * self.lon_km[y])) as f32 as f64;
                cv += cv_term_head * (1.0 - (-(self.dist_land[i] as f64) / 300.0).exp());
                self.cur_v[i] = cv as f32;
                let persistence = 0.44 + persist_a + persist_b + 0.20 * (-(self.dist_land[i] as f64) / 450.0).exp();
                let speed = (self.cur_u[i] as f64).hypot(self.cur_v[i] as f64);
                let scale = persistence / (1.0 + sq(speed / 0.48)).sqrt();
                self.cur_u[i] = (self.cur_u[i] as f64 * scale) as f32;
                self.cur_v[i] = (self.cur_v[i] as f64 * scale) as f32;
            }
        }
        // 复用 psi/next 两块作 eastWeight/northWeight，upwelling 原地改作 equilibrium
        for y in 0..h {
            let row = y * w;
            for x in 0..w {
                let i = row + x;
                if self.is_land[i] != 0 {
                    continue;
                }
                let ux = if self.cur_u[i] >= 0.0 {
                    if x > 0 { x - 1 } else { w - 1 }
                } else if x + 1 < w {
                    x + 1
                } else {
                    0
                };
                let uy = if self.cur_v[i] >= 0.0 { (y + 1).min(h - 1) } else { y.saturating_sub(1) };
                let a = if self.is_land[row + ux] != 0 {
                    0.0
                } else {
                    (self.cur_u[i] as f64).abs() * 3200.0 / self.lon_km[y]
                };
                let b = if self.is_land[uy * w + x] != 0 {
                    0.0
                } else {
                    (self.cur_v[i] as f64).abs() * 3200.0 / cell_km
                };
                let total = 1.0 + a + b;
                self.psi[i] = (a / total) as f32;
                self.next[i] = (b / total) as f32;
                self.upwelling[i] = ((self.upwelling[i] as f64
                    + b * (self.seasonal_mean[uy] - self.seasonal_mean[y])) / total) as f32;
            }
        }
        for p in 0..8 {
            let sx: i64 = if p & 1 != 0 { -1 } else { 1 };
            let sy: i64 = if p & 2 != 0 { -1 } else { 1 };
            let ys: Vec<usize> = if sy > 0 { (0..h).collect() } else { (0..h).rev().collect() };
            let xs: Vec<usize> = if sx > 0 { (0..w).collect() } else { (0..w).rev().collect() };
            for &y in &ys {
                let row = y * w;
                let north = y.saturating_sub(1) * w;
                let south = (y + 1).min(h - 1) * w;
                for &x in &xs {
                    let i = row + x;
                    if self.is_land[i] != 0 {
                        continue;
                    }
                    let ux = if self.cur_u[i] >= 0.0 {
                        if x > 0 { x - 1 } else { w - 1 }
                    } else if x + 1 < w {
                        x + 1
                    } else {
                        0
                    };
                    let urow = if self.cur_v[i] >= 0.0 { south } else { north };
                    self.anomaly[i] = (self.upwelling[i] as f64
                        + self.psi[i] as f64 * self.anomaly[row + ux] as f64
                        + self.next[i] as f64 * self.anomaly[urow + x] as f64) as f32;
                }
            }
        }
        for v in self.anomaly.iter_mut() {
            let x = *v as f64;
            *v = if x.is_nan() {
                x as f32
            } else if x < -7.0 {
                -7.0
            } else if x > 7.0 {
                7.0
            } else {
                x as f32
            };
        }
    }
}

thread_local! {
    static OCEAN: RefCell<Ocean> = RefCell::new(Ocean::default());
}

/// slot 0=curU 1=curV 2=anomaly(输出f32) 3=isLand(u8) 4=distLand 5=westD 6=eastD(f32)
/// 7=lat 8=cosLat 9=annualAir(f32,H)
#[no_mangle]
pub extern "C" fn ocean_prepare(width: u32, height: u32) -> u32 {
    OCEAN.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn ocean_buffer(index: u32) -> usize {
    OCEAN.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.cur_u.as_mut_ptr() as usize,
            1 => s.cur_v.as_mut_ptr() as usize,
            2 => s.anomaly.as_mut_ptr() as usize,
            3 => s.is_land.as_mut_ptr() as usize,
            4 => s.dist_land.as_mut_ptr() as usize,
            5 => s.west_d.as_mut_ptr() as usize,
            6 => s.east_d.as_mut_ptr() as usize,
            7 => s.lat.as_mut_ptr() as usize,
            8 => s.cos_lat.as_mut_ptr() as usize,
            9 => s.annual_air.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn ocean_run(cell_km: f64, h_e: f64, f_e: f64, retro: f64) {
    OCEAN.with(|s| s.borrow_mut().run(cell_km, h_e, f_e, retro));
}
