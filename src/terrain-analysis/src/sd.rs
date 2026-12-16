use std::cell::RefCell;

// 带符号海岸距离场（noise.js coastSD 的镜像）：两遍倒角 EDT（先竖后横、经向环绕）
// 求海/陆两侧距离，组合成带号场（CAP=8 截顶）再 3x3 高斯模糊一次消折角。
// 全部存储按 Float32Array 语义：读出按 f64 运算、写回先算好再舍 f32，与 JS 逐位一致。

const INF: f64 = 1e9;
const CAP: f64 = 8.0;

#[derive(Default)]
struct CoastSd {
    w: usize,
    h: usize,
    global_h: f64,
    first_row: f64,
    a: Vec<f32>,
    out: Vec<f32>,
    d: Vec<f32>,
    ds: Vec<f32>,
    b: Vec<f32>,
}

impl CoastSd {
    fn prepare(&mut self, w: usize, h: usize, global_h: f64, first_row: f64) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.global_h = global_h;
        self.first_row = first_row;
        self.a.resize(cells, 0.0);
        self.out.resize(cells, 0.0);
        self.d.resize(cells, 0.0);
        self.ds.resize(cells, 0.0);
        self.b.resize(cells, 0.0);
        true
    }

    fn cx(&self, y: usize) -> f64 {
        // JS 里 cx 先存进 Float32Array 再读出，这里同样先舍到 f32
        let v = (0.5 - (self.first_row + y as f64 + 0.5) / self.global_h) * std::f64::consts::PI;
        (v.cos() as f32).max(0.15f32) as f64
    }

    // sea=true：源为海格（A<=0）；sea=false：源为陆格（A>0）。结果写入 self.d。
    fn edt(&mut self, sea: bool) {
        let (w, h) = (self.w, self.h);
        for i in 0..self.d.len() {
            let src = if sea { self.a[i] <= 0.0 } else { self.a[i] > 0.0 };
            self.d[i] = if src { 0.0 } else { INF as f32 };
        }
        let cx: Vec<f64> = (0..h).map(|y| self.cx(y)).collect();
        for pass in 0..2 {
            for k in 0..h {
                let y = if pass == 1 { h - 1 - k } else { k };
                let yy = if pass == 1 { y as i64 + 1 } else { y as i64 - 1 };
                let r = y * w;
                let ax = cx[y];
                let dg = (ax * ax + 1.0).sqrt();
                if yy >= 0 && yy < h as i64 {
                    let q = yy as usize * w;
                    for x in 0..w {
                        let xl = if x == 0 { w - 1 } else { x - 1 };
                        let xr = if x == w - 1 { 0 } else { x + 1 };
                        let mut v = self.d[r + x] as f64;
                        let t = self.d[q + x] as f64 + 1.0;
                        if t < v {
                            v = t;
                        }
                        let t = self.d[q + xl] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                        let t = self.d[q + xr] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                        self.d[r + x] = v as f32;
                    }
                }
                for j in 1..2 * w {
                    let x = j % w;
                    let p = (j - 1) % w;
                    let t = self.d[r + p] as f64 + ax;
                    if t < self.d[r + x] as f64 {
                        self.d[r + x] = t as f32;
                    }
                }
                let mut j = 2 * w - 2;
                loop {
                    let x = j % w;
                    let p = (j + 1) % w;
                    let t = self.d[r + p] as f64 + ax;
                    if t < self.d[r + x] as f64 {
                        self.d[r + x] = t as f32;
                    }
                    if j == 0 {
                        break;
                    }
                    j -= 1;
                }
            }
        }
    }

    fn run(&mut self) {
        let (w, h) = (self.w, self.h);
        self.edt(true);
        self.ds.copy_from_slice(&self.d);
        self.edt(false);
        for i in 0..self.d.len() {
            let v = if self.a[i] > 0.0 {
                (self.ds[i] as f64 - 0.5).min(CAP)
            } else {
                -(self.d[i] as f64 - 0.5).min(CAP)
            };
            self.b[i] = v as f32;
        }
        for y in 0..h {
            for x in 0..w {
                let mut s2 = 0.0f64;
                let mut n = 0i32;
                for dy in -1..=1i64 {
                    let yy = y as i64 + dy;
                    if yy < 0 || yy >= h as i64 {
                        continue;
                    }
                    for dx in -1..=1i64 {
                        let wgt = (if dx != 0 { 1 } else { 2 }) * (if dy != 0 { 1 } else { 2 });
                        let xx = (x as i64 + dx).rem_euclid(w as i64) as usize;
                        s2 += self.b[yy as usize * w + xx] as f64 * wgt as f64;
                        n += wgt;
                    }
                }
                self.out[y * w + x] = (s2 / n as f64) as f32;
            }
        }
    }
}

thread_local! {
    static COAST_SD: RefCell<CoastSd> = RefCell::new(CoastSd::default());
}

/// slot 0 = 高程输入（Float32）；slot 1 = 带符号距离输出（Float32）。
#[no_mangle]
pub extern "C" fn sd_prepare(width: u32, height: u32, global_h: f64, first_row: f64) -> u32 {
    COAST_SD.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize, global_h, first_row)))
}

#[no_mangle]
pub extern "C" fn sd_buffer(index: u32) -> usize {
    COAST_SD.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.a.as_mut_ptr() as usize,
            1 => s.out.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn sd_run() {
    COAST_SD.with(|s| s.borrow_mut().run());
}
