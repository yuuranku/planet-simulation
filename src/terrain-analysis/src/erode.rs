use std::cell::RefCell;

// 水滴侵蚀（planet.js erode 的镜像）：状态全在 elev 栅格里，随机流是 mulberry32，
// 由 JS 把当前状态喂进来（erode_prepare 的 state），Rust 内部续走，跑完把状态读回写回 JS。
// 存储按 Float32Array 语义：每存一格都先在 f64 里算好再舍回 f32，与 JS 的 TypedArray 存储一致。
// Math.hypot 在 JS 与 Rust 的 sqrt(x*x+y*y) 可能差最后 1 ulp，水滴方向归一化后可能走岔一格，
// 因此这里只承诺视觉等价（黄金测试用容差判定），不承诺逐位。

const S: f64 = 1.0 / 40000.0;
const INERTIA: f64 = 0.12;
const CAP_F: f64 = 5.0;
const MIN_CAP: f64 = 0.002;
const E_SPEED: f64 = 0.3;
const D_SPEED: f64 = 0.3;
const EVAP: f64 = 0.02;
const GRAV: f64 = 4.0;
const LIFE: usize = 48;

#[derive(Default)]
struct Erode {
    w: usize,
    h: usize,
    elev: Vec<f32>,
    locked: Vec<u8>,
    hgt: Vec<f32>,
    out: Vec<f32>,
    offs: Vec<(i32, i32)>,
    wts: Vec<f64>,
    rng: u32,
}

impl Erode {
    fn prepare(&mut self, w: usize, h: usize, state: u32) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 || w < 2 || h < 5 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.rng = state;
        self.elev.resize(cells, 0.0);
        self.locked.resize(cells, 0);
        self.hgt.resize(cells, 0.0);
        self.out.resize(cells, 0.0);
        // 沉积邻域：半径 2 的高斯权重（与 JS 同一构造顺序并归一化）
        self.offs.clear();
        self.wts.clear();
        let mut ws = 0.0f64;
        for dy in -2..=2 {
            for dx in -2..=2 {
                let d = ((dx * dx + dy * dy) as f64).sqrt();
                if d < 2.01 {
                    self.offs.push((dx, dy));
                    let wt = (1.0 - d / 2.5).max(0.01);
                    self.wts.push(wt);
                    ws += wt;
                }
            }
        }
        for wt in &mut self.wts {
            *wt /= ws;
        }
        true
    }

    fn next(&mut self) -> f64 {
        self.rng = self.rng.wrapping_add(0x6D2B79F5);
        let s = self.rng;
        let mut t = (s ^ (s >> 15)).wrapping_mul(1 | s);
        let m = (t ^ (t >> 7)).wrapping_mul(61 | t);
        t = t.wrapping_add(m) ^ t;
        ((t ^ (t >> 14)) as f64) / 4294967296.0
    }

    fn droplet(&mut self) {
        let (w, h) = (self.w as i64, self.h as i64);
        let wu = self.w;
        let mut px;
        let mut py;
        let mut tries = 0u32;
        loop {
            px = self.next() * w as f64;
            py = 2.0 + self.next() * (h - 4) as f64;
            tries += 1;
            let cell = self.hgt[(py as usize) * wu + (px as usize)];
            if !(cell <= 0.0 && tries < 6) {
                break;
            }
        }
        let start = (py as usize) * wu + (px as usize);
        if self.hgt[start] <= 0.0 || self.locked[start] != 0 {
            return;
        }
        let mut dx = 0.0f64;
        let mut dy = 0.0f64;
        let mut sp = 1.0f64;
        let mut wat = 1.0f64;
        let mut sed = 0.0f64;
        for _ in 0..LIFE {
            let xi = px as i64;
            let yi = py as i64;
            let cx = px - xi as f64;
            let cy = py - yi as f64;
            let xiu = xi as usize;
            let x1 = if xi + 1 == w { 0 } else { (xi + 1) as usize };
            let i00 = (yi as usize) * wu + xiu;
            let i10 = (yi as usize) * wu + x1;
            let i01 = i00 + wu;
            let i11 = i10 + wu;
            if self.locked[i00] != 0 || self.locked[i10] != 0 || self.locked[i01] != 0 || self.locked[i11] != 0 {
                break;
            }
            let a = self.hgt[i00] as f64;
            let b = self.hgt[i10] as f64;
            let c = self.hgt[i01] as f64;
            let e = self.hgt[i11] as f64;
            let gx = (b - a) * (1.0 - cy) + (e - c) * cy;
            let gy = (c - a) * (1.0 - cx) + (e - b) * cx;
            let ht = a * (1.0 - cx) * (1.0 - cy) + b * cx * (1.0 - cy) + c * (1.0 - cx) * cy + e * cx * cy;
            dx = dx * INERTIA - gx * (1.0 - INERTIA);
            dy = dy * INERTIA - gy * (1.0 - INERTIA);
            let len = (dx * dx + dy * dy).sqrt();
            if !(len > 1e-12) {
                break;
            }
            dx /= len;
            dy /= len;
            px += dx;
            py += dy;
            if px < 0.0 {
                px += w as f64;
            } else if px >= w as f64 {
                px -= w as f64;
            }
            // 极小负数加 w 舍入后可能等于 w（浮点），钉回 0 防下标越界
            if px >= w as f64 {
                px = 0.0;
            }
            if !(py >= 1.0 && py < (h - 2) as f64) {
                break;
            }
            let nx = px as i64;
            let ny = py as i64;
            let ncx = px - nx as f64;
            let ncy = py - ny as f64;
            let nx1 = if nx + 1 == w { 0usize } else { (nx + 1) as usize };
            let j00 = (ny as usize) * wu + nx as usize;
            let j10 = (ny as usize) * wu + nx1;
            let nh = self.hgt[j00] as f64 * (1.0 - ncx) * (1.0 - ncy)
                + self.hgt[j10] as f64 * ncx * (1.0 - ncy)
                + self.hgt[j00 + wu] as f64 * (1.0 - ncx) * ncy
                + self.hgt[j10 + wu] as f64 * ncx * ncy;
            let dh = nh - ht;
            if nh < 0.0 {
                let dep = sed * 0.5;
                let lim = -2.0 * S;
                let ws = [
                    (1.0 - ncx) * (1.0 - ncy),
                    ncx * (1.0 - ncy),
                    (1.0 - ncx) * ncy,
                    ncx * ncy,
                ];
                let js = [j00, j10, j00 + wu, j10 + wu];
                for k in 0..4 {
                    let idx = js[k];
                    if self.locked[idx] == 0 && (self.hgt[idx] as f64) < lim {
                        let nv = lim.min(self.hgt[idx] as f64 + dep * ws[k]);
                        self.hgt[idx] = nv as f32;
                    }
                }
                break;
            }
            let cap = (-dh * sp * wat * CAP_F).max(MIN_CAP);
            if sed > cap || dh > 0.0 {
                let amt = if dh > 0.0 { dh.min(sed) } else { (sed - cap) * D_SPEED };
                sed -= amt;
                let pairs = [(i00, (1.0 - cx) * (1.0 - cy)), (i10, cx * (1.0 - cy)), (i01, (1.0 - cx) * cy), (i11, cx * cy)];
                for (idx, wgt) in pairs {
                    self.hgt[idx] = (self.hgt[idx] as f64 + amt * wgt) as f32;
                }
            } else {
                let amt = ((cap - sed) * E_SPEED).min(-dh);
                for k in 0..self.offs.len() {
                    let (ox, oy) = self.offs[k];
                    let by = yi + oy as i64;
                    if by < 0 || by >= h {
                        continue;
                    }
                    let mut bx = xi + ox as i64;
                    if bx < 0 {
                        bx += w;
                    } else if bx >= w {
                        bx -= w;
                    }
                    let idx = (by as usize) * wu + bx as usize;
                    if self.locked[idx] != 0 {
                        continue;
                    }
                    let v = amt * self.wts[k];
                    self.hgt[idx] = (self.hgt[idx] as f64 - v) as f32;
                    sed += v;
                }
            }
            sp = (sp * sp - dh * GRAV).max(0.0).sqrt();
            wat *= 1.0 - EVAP;
        }
    }

    fn run(&mut self, drops: u32) {
        let Some(cells) = self.w.checked_mul(self.h) else {
            return;
        };
        if self.w < 2
            || self.h < 5
            || cells == 0
            || self.hgt.len() < cells
            || self.locked.len() < cells
            || self.offs.is_empty()
            || self.wts.len() != self.offs.len()
        {
            return;
        }
        // h 由 JS 在 prepare 后写入原始高程缩放值，这里同步成工作场
        for _ in 0..drops {
            self.droplet();
        }
    }

    fn finish(&mut self) {
        let n = self
            .hgt
            .len()
            .min(self.elev.len())
            .min(self.locked.len())
            .min(self.out.len());
        for i in 0..n {
            self.out[i] = if self.locked[i] != 0 {
                self.elev[i]
            } else {
                (self.hgt[i] as f64 / S) as f32
            };
        }
    }
}

thread_local! {
    static ERODE: RefCell<Erode> = RefCell::new(Erode::default());
}

/// slot 0 = 原始高程（Float32，JS 写入）；slot 1 = locked 掩码（Uint8）；slot 2 = 输出（Float32）。
#[no_mangle]
pub extern "C" fn erode_prepare(width: u32, height: u32, state: u32) -> u32 {
    ERODE.with(|e| u32::from(e.borrow_mut().prepare(width as usize, height as usize, state)))
}

#[no_mangle]
pub extern "C" fn erode_buffer(index: u32) -> usize {
    ERODE.with(|e| {
        let mut e = e.borrow_mut();
        match index {
            0 => e.elev.as_mut_ptr() as usize,
            1 => e.locked.as_mut_ptr() as usize,
            2 => e.out.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

/// 由 JS 在写入 slot 0 后调用一次：把工作场 h 初始化为 elev * S（Float32 存储舍入）。
#[no_mangle]
pub extern "C" fn erode_seed() {
    ERODE.with(|e| {
        let mut e = e.borrow_mut();
        let n = e.elev.len().min(e.hgt.len());
        for i in 0..n {
            e.hgt[i] = (e.elev[i] as f64 * S) as f32;
        }
    });
}

#[no_mangle]
pub extern "C" fn erode_run(drops: u32) {
    ERODE.with(|e| e.borrow_mut().run(drops));
}

#[no_mangle]
pub extern "C" fn erode_finish() {
    ERODE.with(|e| e.borrow_mut().finish());
}

#[no_mangle]
pub extern "C" fn erode_rng_state() -> u32 {
    ERODE.with(|e| e.borrow().rng)
}
