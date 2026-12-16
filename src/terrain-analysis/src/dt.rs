use std::cell::RefCell;

// 分块精确海岸距离（noise.js buildCoastDT 后段的镜像）：亚采样种子（紧岸格按邻点线性插值
// 给到零线距）+ 两遍 Felzenszwalb 高斯 EDT（列 scale=1、行 scale=c²，c 由 JS 预算传入）。
// 内部全 f64，与 JS 的 Float64Array 运算逐位一致；输入 cv 为 Float32 采样场，输出 m×m 带号距离。

const INF20: f64 = 1e20;
const DT_RES: f64 = 4.0;
const DT_MARGIN: f64 = 2.5;
const DT_MAX: f64 = 2.4;

#[derive(Default)]
struct CoastDt {
    n: usize,
    cv: Vec<f32>,
    out: Vec<f32>,
    row_scale2: Vec<f64>,
    f: Vec<f64>,
    col: Vec<f64>,
    dd: Vec<f64>,
    v: Vec<i32>,
    z: Vec<f64>,
}

fn edt1(f: &[f64], n: usize, scale2: f64, d: &mut [f64], v: &mut [i32], z: &mut [f64]) {
    let mut k: i32 = 0;
    v[0] = 0;
    z[0] = f64::NEG_INFINITY;
    z[1] = f64::INFINITY;
    for q in 1..n {
        if f[q] >= INF20 {
            continue;
        }
        if f[v[k as usize] as usize] >= INF20 {
            v[k as usize] = q as i32;
            continue;
        }
        let mut s: f64;
        loop {
            let p = v[k as usize] as usize;
            s = ((f[q] + scale2 * q as f64 * q as f64) - (f[p] + scale2 * p as f64 * p as f64))
                / (2.0 * scale2 * (q as f64 - p as f64));
            if s <= z[k as usize] && k > 0 {
                k -= 1;
            } else {
                break;
            }
        }
        if s <= z[k as usize] {
            v[k as usize] = q as i32;
            continue;
        }
        k += 1;
        v[k as usize] = q as i32;
        z[k as usize] = s;
        z[k as usize + 1] = f64::INFINITY;
    }
    if f[v[0] as usize] >= INF20 {
        for q in 0..n {
            d[q] = INF20;
        }
        return;
    }
    k = 0;
    for q in 0..n {
        while z[k as usize + 1] < q as f64 {
            k += 1;
        }
        let p = v[k as usize] as usize;
        let dq = q as f64 - p as f64;
        d[q] = scale2 * dq * dq + f[p];
    }
}

impl CoastDt {
    fn prepare(&mut self, n: usize) -> bool {
        // n<20 时 tile_m 饱和截断（DT_TILE/DT_RES 口径），dt_run 会越界；拒绝小尺寸走 JS 兜底。
        if n < 20 || n > 4096 {
            return false;
        }
        self.n = n;
        self.cv.resize(n * n, 0.0);
        let m = tile_m(n);
        self.out.resize(m * m, 0.0);
        self.row_scale2.resize(n, 1.0);
        self.f.resize(n * n, 0.0);
        self.col.resize(n, 0.0);
        self.dd.resize(n, 0.0);
        self.v.resize(n, 0);
        self.z.resize(n + 1, 0.0);
        true
    }

    fn seed(&mut self, land: bool) {
        let n = self.n;
        for v in self.f.iter_mut() {
            *v = INF20;
        }
        for j in 0..n {
            for i in 0..n {
                let k = j * n + i;
                let a = self.cv[k] as f64;
                if (a > 0.0) != land {
                    continue;
                }
                let mut best = INF20;
                let nb = |b: f64, best: &mut f64| {
                    if (b > 0.0) == land {
                        return;
                    }
                    let t = a / (a - b);
                    if t * t < *best {
                        *best = t * t;
                    }
                };
                if i > 0 {
                    let b = self.cv[k - 1] as f64;
                    nb(b, &mut best);
                }
                if i < n - 1 {
                    let b = self.cv[k + 1] as f64;
                    nb(b, &mut best);
                }
                if j > 0 {
                    let b = self.cv[k - n] as f64;
                    nb(b, &mut best);
                }
                if j < n - 1 {
                    let b = self.cv[k + n] as f64;
                    nb(b, &mut best);
                }
                self.f[k] = best;
            }
        }
    }

    fn pass(&mut self) {
        let n = self.n;
        for i in 0..n {
            for j in 0..n {
                self.col[j] = self.f[j * n + i];
            }
            let col = std::mem::take(&mut self.col);
            let mut dd = std::mem::take(&mut self.dd);
            let mut v = std::mem::take(&mut self.v);
            let mut z = std::mem::take(&mut self.z);
            edt1(&col, n, 1.0, &mut dd, &mut v, &mut z);
            for j in 0..n {
                self.f[j * n + i] = dd[j];
            }
            self.col = col;
            self.dd = dd;
            self.v = v;
            self.z = z;
        }
        for j in 0..n {
            for i in 0..n {
                self.col[i] = self.f[j * n + i];
            }
            let col = std::mem::take(&mut self.col);
            let mut dd = std::mem::take(&mut self.dd);
            let mut v = std::mem::take(&mut self.v);
            let mut z = std::mem::take(&mut self.z);
            edt1(&col, n, self.row_scale2[j], &mut dd, &mut v, &mut z);
            for i in 0..n {
                self.f[j * n + i] = dd[i];
            }
            self.col = col;
            self.dd = dd;
            self.v = v;
            self.z = z;
        }
    }

    fn run(&mut self) {
        let n = self.n;
        if n < 20 || self.cv.len() < n * n {
            return;
        }
        let m = tile_m(n);
        let off = (DT_MARGIN * DT_RES - 1.0) as usize;
        if m == 0 || m + off > n || self.out.len() < m * m {
            return;
        }
        self.seed(true);
        self.pass();
        let to_sea = std::mem::take(&mut self.f);
        self.f = vec![0.0; n * n];
        self.seed(false);
        self.pass();
        let to_land = std::mem::take(&mut self.f);
        self.f = to_sea;
        let to_sea = &self.f;
        for j in 0..m {
            for i in 0..m {
                let k = (j + off) * n + i + off;
                let d = if self.cv[k] > 0.0 {
                    to_sea[k].sqrt()
                } else {
                    -to_land[k].sqrt()
                };
                self.out[j * m + i] = (d / DT_RES).clamp(-DT_MAX, DT_MAX) as f32;
            }
        }
    }
}

fn tile_m(n: usize) -> usize {
    // m = DT_TILE*DT_RES + 2；由 n = (DT_TILE + 2*DT_MARGIN)*DT_RES 反推保持一致
    ((n as f64 / DT_RES - 2.0 * DT_MARGIN) * DT_RES) as usize + 2
}

thread_local! {
    static COAST_DT: RefCell<CoastDt> = RefCell::new(CoastDt::default());
}

/// slot 0 = cv 输入（Float32）；slot 1 = 输出小块（Float32, m×m）；slot 2 = 行缩放²（Float64）。
#[no_mangle]
pub extern "C" fn dt_prepare(n: u32) -> u32 {
    COAST_DT.with(|d| u32::from(d.borrow_mut().prepare(n as usize)))
}

#[no_mangle]
pub extern "C" fn dt_buffer(index: u32) -> usize {
    COAST_DT.with(|d| {
        let mut d = d.borrow_mut();
        match index {
            0 => d.cv.as_mut_ptr() as usize,
            1 => d.out.as_mut_ptr() as usize,
            2 => d.row_scale2.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn dt_run() {
    COAST_DT.with(|d| d.borrow_mut().run());
}
