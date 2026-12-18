use std::cell::RefCell;

// 水汽输送（climate.js simulate 的两段纯计算镜像）：
// 1) upstream：逐格上游采样点/双线性权重/降水率与留存系数预计算（adv_upstream），
//    顺带按 lee 折减 background、海面 evap *= 0.22（与 JS 同位置同舍入）；
// 2) iterate：半拉格朗日搬运迭代（每步双线性采样 + 留存/补给）+ 涡动扩散，IT 步后末步写 rain。
// 全程 f64 运算、Float32 存储点与 JS 一一对应；smoothstep 是多项式，无超越函数。

#[derive(Default)]
struct Advect {
    w: usize,
    h: usize,
    u: Vec<f32>,
    v: Vec<f32>,
    ec: Vec<f32>,
    t: Vec<f32>,
    rate_b: Vec<f32>,
    background: Vec<f32>,
    evap: Vec<f32>,
    is_land: Vec<u8>,
    cos_lat: Vec<f64>,
    a: Vec<i32>,
    b: Vec<i32>,
    c: Vec<i32>,
    d: Vec<i32>,
    tx: Vec<f64>,
    ty: Vec<f64>,
    rr: Vec<f64>,
    rc: Vec<f64>,
    m: Vec<f32>,
    mn: Vec<f32>,
    rain: Vec<f32>,
}

fn smoothstep(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

impl Advect {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.u.resize(cells, 0.0);
        self.v.resize(cells, 0.0);
        self.ec.resize(cells, 0.0);
        self.t.resize(cells, 0.0);
        self.rate_b.resize(cells, 0.0);
        self.background.resize(cells, 0.0);
        self.evap.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.cos_lat.resize(h, 0.0);
        self.a.resize(cells, 0);
        self.a.fill(0);
        self.b.resize(cells, 0);
        self.b.fill(0);
        self.c.resize(cells, 0);
        self.c.fill(0);
        self.d.resize(cells, 0);
        self.d.fill(0);
        self.tx.resize(cells, 0.0);
        self.ty.resize(cells, 0.0);
        self.rr.resize(cells, 0.0);
        self.rc.resize(cells, 0.0);
        self.m.resize(cells, 0.0);
        self.mn.resize(cells, 0.0);
        self.rain.resize(cells, 0.0);
        self.rain.fill(0.0);
        true
    }

    fn upstream(&mut self, tau: f64, cell_km: f64) {
        let (w, h) = (self.w as i64, self.h as i64);
        let (wu, hu) = (self.w, self.h);
        for y in 0..hu {
            let kx = tau / (cell_km * 1000.0 * self.cos_lat[y].max(0.08));
            let ky = tau / (cell_km * 1000.0);
            for x in 0..wu {
                let i = y * wu + x;
                let sx = x as f64 - self.u[i] as f64 * kx;
                let mut sy = y as f64 + self.v[i] as f64 * ky;
                if sy < 0.0 {
                    sy = 0.0;
                } else if sy > h as f64 - 1.001 {
                    sy = h as f64 - 1.001;
                }
                let x0 = sx.floor();
                let tx = sx - x0;
                let y0 = sy as i64;
                let ty = sy - y0 as f64;
                let x0i = x0 as i64;
                let xa = x0i.rem_euclid(w) as usize;
                let xb = (xa + 1) % wu;
                let r0 = y0 as usize * wu;
                let r1 = ((y0 + 1).min(h - 1) as usize) * wu;
                let e00 = self.ec[r0 + xa] as f64;
                let e10 = self.ec[r0 + xb] as f64;
                let e01 = self.ec[r1 + xa] as f64;
                let e11 = self.ec[r1 + xb] as f64;
                let eu = (e00 * (1.0 - tx) + e10 * tx) * (1.0 - ty) + (e01 * (1.0 - tx) + e11 * tx) * ty;
                let land = self.is_land[i] != 0;
                let rise = if land {
                    (self.ec[i] as f64).max(0.0) - eu.max(0.0)
                } else {
                    0.0
                };
                let lee = 1.0 / (1.0 + (-rise).max(0.0) / 550.0);
                let mut r = self.rate_b[i] as f64 * (0.30 + 0.70 * lee) + rise.max(0.0) * 0.00052;
                self.background[i] = (self.background[i] as f64 * (0.5 + 0.5 * lee)) as f32;
                if r > 0.65 {
                    r = 0.65;
                }
                self.a[i] = (r0 + xa) as i32;
                self.b[i] = (r0 + xb) as i32;
                self.c[i] = (r1 + xa) as i32;
                self.d[i] = (r1 + xb) as i32;
                self.tx[i] = tx;
                self.ty[i] = ty;
                if land {
                    let reevaporated = (0.25 + 0.45 * smoothstep(0.0, 20.0, self.t[i] as f64))
                        / (1.0 + rise.max(0.0) / 1400.0);
                    let rr = r * (1.0 - reevaporated);
                    self.rr[i] = rr;
                    self.rc[i] = 1.0 - rr;
                } else {
                    let rr = 0.55 * r;
                    self.rr[i] = rr;
                    self.rc[i] = 0.78 * (1.0 - rr);
                    self.evap[i] = (self.evap[i] as f64 * 0.22) as f32;
                }
            }
        }
    }

    fn iterate(&mut self, iters: u32) {
        let (wu, hu) = (self.w, self.h);
        let Some(cells) = wu.checked_mul(hu) else {
            self.rain.fill(0.0);
            return;
        };
        if iters == 0
            || wu == 0
            || hu == 0
            || cells == 0
            || self.m.len() < cells
            || self.mn.len() < cells
            || self.rain.len() < cells
            || self.a.len() < cells
            || self.b.len() < cells
            || self.c.len() < cells
            || self.d.len() < cells
            || self.tx.len() < cells
            || self.ty.len() < cells
            || self.rr.len() < cells
            || self.rc.len() < cells
            || self.evap.len() < cells
        {
            self.rain.fill(0.0);
            return;
        }
        let sample = |m: &[f32], idx: i32| -> f64 {
            if idx >= 0 && (idx as usize) < cells {
                m[idx as usize] as f64
            } else {
                0.0
            }
        };
        for it in 0..iters {
            let last = it + 1 == iters;
            for i in 0..cells {
                let tx = self.tx[i];
                let ty = self.ty[i];
                let ma = sample(&self.m, self.a[i]);
                let mb = sample(&self.m, self.b[i]);
                let mc = sample(&self.m, self.c[i]);
                let md = sample(&self.m, self.d[i]);
                let mu = (ma * (1.0 - tx) + mb * tx) * (1.0 - ty)
                    + (mc * (1.0 - tx) + md * tx) * ty;
                if last {
                    self.rain[i] = (mu * self.rr[i]) as f32;
                } else {
                    self.mn[i] = (mu * self.rc[i] + self.evap[i] as f64) as f32;
                }
            }
            if last {
                break;
            }
            for y in 0..hu {
                let row = y * wu;
                let north = row.saturating_sub(wu);
                let south = (y + 1).min(hu - 1) * wu;
                for x in 0..wu {
                    let i = row + x;
                    let left = if x == 0 { row + wu - 1 } else { i - 1 };
                    let right = if x + 1 == wu { row } else { i + 1 };
                    let s = self.mn[left] as f64 + self.mn[right] as f64 + self.mn[north + x] as f64 + self.mn[south + x] as f64;
                    self.m[i] = (0.8 * self.mn[i] as f64 + 0.05 * s) as f32;
                }
            }
        }
    }
}

thread_local! {
    static ADVECT: RefCell<Advect> = RefCell::new(Advect::default());
}

/// 槽位：0=u 1=v 2=eC 3=T 4=rateB 5=background(入/出) 6=evap(入/出) 7=isLand
/// 8=cosLat(f64) 9..12=A/B/C/D(i32 出) 13=TX 14=TY 15=RR 16=RC(f64 出)
/// 17=M(f32，JS 以未折减的 evap 初始化) 18=Mn(f32) 19=rain(f32 出)
#[no_mangle]
pub extern "C" fn adv_prepare(width: u32, height: u32) -> u32 {
    ADVECT.with(|a| u32::from(a.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn adv_buffer(index: u32) -> usize {
    ADVECT.with(|a| {
        let mut a = a.borrow_mut();
        match index {
            0 => a.u.as_mut_ptr() as usize,
            1 => a.v.as_mut_ptr() as usize,
            2 => a.ec.as_mut_ptr() as usize,
            3 => a.t.as_mut_ptr() as usize,
            4 => a.rate_b.as_mut_ptr() as usize,
            5 => a.background.as_mut_ptr() as usize,
            6 => a.evap.as_mut_ptr() as usize,
            7 => a.is_land.as_mut_ptr() as usize,
            8 => a.cos_lat.as_mut_ptr() as usize,
            9 => a.a.as_mut_ptr() as usize,
            10 => a.b.as_mut_ptr() as usize,
            11 => a.c.as_mut_ptr() as usize,
            12 => a.d.as_mut_ptr() as usize,
            13 => a.tx.as_mut_ptr() as usize,
            14 => a.ty.as_mut_ptr() as usize,
            15 => a.rr.as_mut_ptr() as usize,
            16 => a.rc.as_mut_ptr() as usize,
            17 => a.m.as_mut_ptr() as usize,
            18 => a.mn.as_mut_ptr() as usize,
            19 => a.rain.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn adv_upstream(tau: f64, cell_km: f64) {
    ADVECT.with(|a| a.borrow_mut().upstream(tau, cell_km));
}

#[no_mangle]
pub extern "C" fn adv_iterate(iters: u32) {
    ADVECT.with(|a| a.borrow_mut().iterate(iters));
}
