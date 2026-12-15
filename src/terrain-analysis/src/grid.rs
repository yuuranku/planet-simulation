use std::cell::RefCell;

// 可分离盒模糊：与 climate.js 的 blur 逐字对齐。
// 横向环绕（经度接缝）、纵向钳边；滑动窗口累加用 f64，输出先在 f64 里除以窗口宽
// 再存回 f32，和 JS 的 Float32Array 存储舍入一致。每遍：横 src->tmp，纵 tmp->src。

#[derive(Default)]
struct GridBlur {
    width: usize,
    height: usize,
    src: Vec<f32>,
    tmp: Vec<f32>,
}

impl GridBlur {
    fn prepare(&mut self, width: usize, height: usize) -> bool {
        let Some(cells) = width.checked_mul(height) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.width = width;
        self.height = height;
        self.src.resize(cells, 0.0);
        self.tmp.resize(cells, 0.0);
        true
    }

    fn run(&mut self, r: i32, passes: u32) {
        if self.width == 0
            || self.height == 0
            || r < 0
            || passes == 0
            || r > i32::MAX / 2 - 1
            || self.width > i32::MAX as usize
            || self.height > i32::MAX as usize
        {
            return;
        }
        let Some(cells) = self.width.checked_mul(self.height) else {
            return;
        };
        if cells > self.src.len() || cells > self.tmp.len() {
            return;
        }
        let (w, h) = (self.width as i32, self.height as i32);
        let w64 = w as i64;
        let r64 = r as i64;
        let width = self.width;
        let window = (2 * r64 + 1) as f64;
        for _ in 0..passes {
            for y in 0..h {
                let o = (y as usize) * width;
                let mut acc = 0.0f64;
                for k in -r64..=r64 {
                    acc += self.src[o + k.rem_euclid(w64) as usize] as f64;
                }
                for x in 0..w {
                    let xu = x as usize;
                    let x64 = x as i64;
                    self.tmp[o + xu] = (acc / window) as f32;
                    let add = self.src[o + (x64 + r64 + 1).rem_euclid(w64) as usize] as f64;
                    let sub = self.src[o + (x64 - r64).rem_euclid(w64) as usize] as f64;
                    acc += add - sub;
                }
            }
            for x in 0..self.width {
                let mut acc = 0.0f64;
                let h64 = h as i64;
                for k in -r64..=r64 {
                    let yy = k.clamp(0, h64 - 1) as usize;
                    acc += self.tmp[yy * width + x] as f64;
                }
                for y in 0..h {
                    let yu = y as usize;
                    let y64 = y as i64;
                    self.src[yu * width + x] = (acc / window) as f32;
                    let add = self.tmp[((y64 + r64 + 1).min(h64 - 1)) as usize * width + x] as f64;
                    let sub = self.tmp[((y64 - r64).max(0)) as usize * width + x] as f64;
                    acc += add - sub;
                }
            }
        }
    }
}

thread_local! {
    static BLUR: RefCell<GridBlur> = RefCell::new(GridBlur::default());
}

// 双线性升采样与块平均降采样：与 planet.js 的 upsample/downsample 对齐。
// 注意 TX 在 JS 里存进 Float32Array（先舍入成 f32 再用），TY 是 f64 局部值不舍入，两边须一致。
#[derive(Default)]
struct Resample {
    src: Vec<f32>,
    out: Vec<f32>,
}

impl Resample {
    fn prepare(&mut self, src_w: usize, src_h: usize, out_w: usize, out_h: usize) -> bool {
        let (Some(src_cells), Some(out_cells)) = (src_w.checked_mul(src_h), out_w.checked_mul(out_h)) else {
            return false;
        };
        if src_cells == 0 || out_cells == 0 || src_cells > isize::MAX as usize / 4 || out_cells > isize::MAX as usize / 4 {
            return false;
        }
        self.src.resize(src_cells, 0.0);
        self.out.resize(out_cells, 0.0);
        true
    }

    fn upsample(&mut self, sw: usize, sh: usize, w: usize, h: usize) {
        if sw == 0 || sh == 0 || w == 0 || h == 0 {
            return;
        }
        let (Some(src_need), Some(out_need)) = (sw.checked_mul(sh), w.checked_mul(h)) else {
            return;
        };
        if src_need > self.src.len() || out_need > self.out.len() {
            return;
        }
        let fx = sw as f64 / w as f64;
        let fy = sh as f64 / h as f64;
        let sw64 = sw as i64;
        let mut x0s = vec![0usize; w];
        let mut x1s = vec![0usize; w];
        let mut txs = vec![0.0f32; w];
        for x in 0..w {
            let sx = (x as f64 + 0.5) * fx - 0.5;
            let xf = sx.floor() as i64;
            txs[x] = (sx - xf as f64) as f32;
            let x0 = xf.rem_euclid(sw64);
            let x1 = (x0 + 1) % sw64;
            x0s[x] = x0 as usize;
            x1s[x] = x1 as usize;
        }
        for y in 0..h {
            let sy = (y as f64 + 0.5) * fy - 0.5;
            let mut y0 = sy.floor() as i64;
            let mut ty = sy - y0 as f64;
            let mut y1 = y0 + 1;
            if y0 < 0 {
                y0 = 0;
                ty = 0.0;
            }
            if y1 > sh as i64 - 1 {
                y1 = sh as i64 - 1;
            }
            let r0 = y0 as usize * sw;
            let r1 = y1 as usize * sw;
            let o = y * w;
            for x in 0..w {
                let tx = txs[x] as f64;
                let a = self.src[r0 + x0s[x]] as f64;
                let b = self.src[r0 + x1s[x]] as f64;
                let c = self.src[r1 + x0s[x]] as f64;
                let d = self.src[r1 + x1s[x]] as f64;
                self.out[o + x] = ((a + (b - a) * tx) * (1.0 - ty) + (c + (d - c) * tx) * ty) as f32;
            }
        }
    }

    fn downsample(&mut self, w: usize, sw: usize, sh: usize, mode: u32) {
        if sw == 0 || sh == 0 || w < sw || w % sw != 0 {
            return;
        }
        let f = w / sw;
        let Some(need) = sh.checked_mul(f).and_then(|h| h.checked_mul(w)) else {
            return;
        };
        let Some(out_need) = sw.checked_mul(sh) else {
            return;
        };
        if need > self.src.len() || out_need > self.out.len() {
            return;
        }
        for y in 0..sh {
            for x in 0..sw {
                let mut s = 0.0f64;
                let mut n = 0usize;
                for dy in 0..f {
                    for dx in 0..f {
                        let v = self.src[(y * f + dy) * w + x * f + dx] as f64;
                        s += match mode {
                            1 => v.max(-200.0),
                            2 => {
                                if v > 0.0 {
                                    1.0
                                } else {
                                    0.0
                                }
                            }
                            _ => v,
                        };
                        n += 1;
                    }
                }
                self.out[y * sw + x] = (s / n as f64) as f32;
            }
        }
    }
}

thread_local! {
    static RESAMPLE: RefCell<Resample> = RefCell::new(Resample::default());
}

#[no_mangle]
pub extern "C" fn blur_prepare(width: u32, height: u32) -> u32 {
    BLUR.with(|blur| u32::from(blur.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn blur_buffer(index: u32) -> usize {
    BLUR.with(|blur| {
        let mut blur = blur.borrow_mut();
        match index {
            0 => blur.src.as_mut_ptr() as usize,
            1 => blur.tmp.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn blur_run(radius: i32, passes: u32) {
    BLUR.with(|blur| blur.borrow_mut().run(radius, passes));
}

#[no_mangle]
pub extern "C" fn grid_prepare(src_w: u32, src_h: u32, out_w: u32, out_h: u32) -> u32 {
    RESAMPLE.with(|r| {
        u32::from(r.borrow_mut().prepare(
            src_w as usize,
            src_h as usize,
            out_w as usize,
            out_h as usize,
        ))
    })
}

#[no_mangle]
pub extern "C" fn grid_buffer(index: u32) -> usize {
    RESAMPLE.with(|r| {
        let mut r = r.borrow_mut();
        match index {
            0 => r.src.as_mut_ptr() as usize,
            1 => r.out.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn grid_upsample(sw: u32, sh: u32, w: u32, h: u32) {
    RESAMPLE.with(|r| r.borrow_mut().upsample(sw as usize, sh as usize, w as usize, h as usize));
}

#[no_mangle]
pub extern "C" fn grid_downsample(w: u32, sw: u32, sh: u32, mode: u32) {
    RESAMPLE.with(|r| r.borrow_mut().downsample(w as usize, sw as usize, sh as usize, mode));
}

// 径流累积：Kahn 拓扑序 + 沿序向下累加流量（含四季）+ 反向流域编号，
// 与 hydro.js 第 3 步逐行对齐（海洋格不入序、cut 格统计清零后不下传）。
#[derive(Default)]
struct Accumulate {
    down: Vec<i32>,
    ocean: Vec<u8>,
    cut: Vec<u8>,
    order: Vec<i32>,
    q: Vec<f32>,
    seasons: Vec<f32>,
    basin: Vec<i32>,
    indeg: Vec<i32>,
}

impl Accumulate {
    fn prepare(&mut self, n: usize, season_count: usize) -> bool {
        if n == 0 || n > isize::MAX as usize / 4 {
            return false;
        }
        let Some(season_cells) = n.checked_mul(season_count) else {
            return false;
        };
        if season_cells > isize::MAX as usize / 4 {
            return false;
        }
        self.down.resize(n, -1);
        self.ocean.resize(n, 0);
        self.cut.resize(n, 0);
        self.order.resize(n, 0);
        self.q.resize(n, 0.0);
        self.seasons.resize(season_cells, 0.0);
        self.basin.resize(n, -1);
        self.indeg.resize(n, 0);
        true
    }

    fn run(&mut self, season_count: usize) -> usize {
        let n = self.down.len();
        if n == 0 {
            return 0;
        }
        let Some(season_cells) = n.checked_mul(season_count) else {
            return 0;
        };
        if season_cells > self.seasons.len() {
            return 0;
        }
        // 下游下标来自 JS 侧整表，防御性限定在 [0,n)：越界值按无下游处理，与 JS 兜底对 n 外短路一致。
        let down_ok = |d: i32| d >= 0 && (d as usize) < n;
        self.indeg.fill(0);
        for i in 0..n {
            if down_ok(self.down[i]) {
                self.indeg[self.down[i] as usize] += 1;
            }
        }
        let mut ot = 0usize;
        for i in 0..n {
            if self.ocean[i] == 0 && self.indeg[i] == 0 {
                self.order[ot] = i as i32;
                ot += 1;
            }
        }
        let (mut oh, mut tail) = (0usize, ot);
        while oh < tail {
            let i = self.order[oh] as usize;
            oh += 1;
            let d = self.down[i];
            if down_ok(d) && self.ocean[d as usize] == 0 {
                self.indeg[d as usize] -= 1;
                if self.indeg[d as usize] == 0 {
                    self.order[tail] = d;
                    tail += 1;
                }
            }
        }
        let n_ord = tail;
        for k in 0..n_ord {
            let i = self.order[k] as usize;
            if self.cut[i] != 0 {
                self.q[i] = 0.0;
                continue;
            }
            let d = self.down[i];
            if down_ok(d) {
                self.q[d as usize] += self.q[i];
            }
        }
        for s in 0..season_count {
            let base = s * n;
            for k in 0..n_ord {
                let i = self.order[k] as usize;
                if self.cut[i] != 0 {
                    self.seasons[base + i] = 0.0;
                    continue;
                }
                let d = self.down[i];
                if down_ok(d) {
                    self.seasons[base + d as usize] += self.seasons[base + i];
                }
            }
        }
        self.basin.fill(-1);
        for k in (0..n_ord).rev() {
            let i = self.order[k] as usize;
            let d = self.down[i];
            self.basin[i] = if down_ok(d) && self.ocean[d as usize] == 0 {
                if self.basin[d as usize] >= 0 {
                    self.basin[d as usize]
                } else {
                    d
                }
            } else {
                i as i32
            };
        }
        n_ord
    }
}

thread_local! {
    static ACCUMULATE: RefCell<Accumulate> = RefCell::new(Accumulate::default());
}

#[no_mangle]
pub extern "C" fn accum_prepare(n: u32, season_count: u32) -> u32 {
    ACCUMULATE.with(|a| u32::from(a.borrow_mut().prepare(n as usize, season_count as usize)))
}

#[no_mangle]
pub extern "C" fn accum_buffer(index: u32) -> usize {
    ACCUMULATE.with(|a| {
        let mut a = a.borrow_mut();
        match index {
            0 => a.down.as_mut_ptr() as usize,
            1 => a.ocean.as_mut_ptr() as usize,
            2 => a.cut.as_mut_ptr() as usize,
            3 => a.order.as_mut_ptr() as usize,
            4 => a.q.as_mut_ptr() as usize,
            5 => a.seasons.as_mut_ptr() as usize,
            6 => a.basin.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn accum_run(season_count: u32) -> u32 {
    ACCUMULATE.with(|a| a.borrow_mut().run(season_count as usize) as u32)
}

// 时间线渐变层：粗格面积加权平均 + 双线性回全分辨率，与 timeline.js buildGradient 对齐。
// 算术全部 f64 中间量、存回 f32，和 JS Float32Array 存储一致；x 环绕、y 钳边同原式。
#[derive(Default)]
struct Gradient {
    reg: Vec<u32>,
    gr: Vec<f32>,
    gg: Vec<f32>,
    gb: Vec<f32>,
    ga: Vec<f32>,
    crisp: Vec<u8>,
    cr: Vec<f32>,
    cg: Vec<f32>,
    cb: Vec<f32>,
    ca: Vec<f32>,
    cn: Vec<f32>,
    out: Vec<f32>,
}

impl Gradient {
    fn prepare(&mut self, cells: usize, regions: usize, coarse: usize, out_cells: usize) -> bool {
        if cells == 0
            || regions == 0
            || coarse == 0
            || out_cells == 0
            || cells > isize::MAX as usize / 4
            || regions > isize::MAX as usize / 4
            || coarse > isize::MAX as usize / 4
            || out_cells > isize::MAX as usize / 4
        {
            return false;
        }
        self.reg.resize(cells, 0);
        self.gr.resize(regions, 0.0);
        self.gg.resize(regions, 0.0);
        self.gb.resize(regions, 0.0);
        self.ga.resize(regions, 0.0);
        self.crisp.resize(regions, 0);
        self.cr.resize(coarse, 0.0);
        self.cg.resize(coarse, 0.0);
        self.cb.resize(coarse, 0.0);
        self.ca.resize(coarse, 0.0);
        self.cn.resize(coarse, 0.0);
        self.out.resize(out_cells, 0.0);
        true
    }

    fn run(&mut self, w: usize, h: usize, gb: i32, cw: usize, ch: usize, own: f64) {
        if w == 0 || h == 0 || gb <= 0 || cw == 0 || ch == 0 {
            return;
        }
        let (Some(cells), Some(coarse)) = (w.checked_mul(h), cw.checked_mul(ch)) else {
            return;
        };
        let Some(out_need) = cells.checked_mul(4) else {
            return;
        };
        if cells > self.reg.len()
            || coarse > self.cn.len()
            || coarse > self.cr.len()
            || out_need > self.out.len()
            || self.ga.is_empty()
        {
            return;
        }
        let regions = self.ga.len();
        for v in [&mut self.cr, &mut self.cg, &mut self.cb, &mut self.ca] {
            v.fill(0.0);
        }
        for y in 0..h {
            let cy_idx = (y as i32 / gb) as usize;
            if cy_idx >= ch {
                continue;
            }
            let cy = cy_idx * cw;
            for x in 0..w {
                let i = y * w + x;
                let r = self.reg[i] as usize;
                if r == 0 || r >= regions {
                    continue;
                }
                let a = self.ga[r] as f64;
                if a == 0.0 {
                    continue;
                }
                let cx = (x as i32 / gb) as usize;
                if cx >= cw {
                    continue;
                }
                let k = cy + cx;
                self.cr[k] = (self.cr[k] as f64 + self.gr[r] as f64 * a) as f32;
                self.cg[k] = (self.cg[k] as f64 + self.gg[r] as f64 * a) as f32;
                self.cb[k] = (self.cb[k] as f64 + self.gb[r] as f64 * a) as f32;
                self.ca[k] = (self.ca[k] as f64 + a) as f32;
            }
        }
        for k in 0..self.cn.len() {
            if self.cn[k] != 0.0 {
                let d = self.cn[k] as f64;
                self.cr[k] = (self.cr[k] as f64 / d) as f32;
                self.cg[k] = (self.cg[k] as f64 / d) as f32;
                self.cb[k] = (self.cb[k] as f64 / d) as f32;
                self.ca[k] = (self.ca[k] as f64 / d) as f32;
            }
        }
        self.out.fill(0.0);
        for y in 0..h {
            let v = (y as f64 + 0.5) / gb as f64 - 0.5;
            let y0 = (v.floor() as i64).clamp(0, ch as i64 - 1) as usize;
            let y1 = (y0 + 1).min(ch - 1);
            let fy = (v - y0 as f64).clamp(0.0, 1.0);
            for x in 0..w {
                let i = y * w + x;
                let r = self.reg[i] as usize;
                if r == 0 || r >= regions || self.crisp[r] != 0 {
                    continue;
                }
                let u = (x as f64 + 0.5) / gb as f64 - 0.5;
                let xf = u.floor() as i64;
                let fx = u - xf as f64;
                let x0 = (xf.rem_euclid(cw as i64)) as usize;
                let x1 = (x0 + 1) % cw;
                let (mut sw, mut r0, mut g0, mut b0, mut a0) = (0.0f64, 0.0f64, 0.0f64, 0.0f64, 0.0f64);
                let acc = |k: usize, weight: f64, sw: &mut f64, r0: &mut f64, g0: &mut f64, b0: &mut f64, a0: &mut f64, cr: &[f32], cg: &[f32], cb: &[f32], ca: &[f32]| {
                    if self.cn[k] == 0.0 || weight == 0.0 {
                        return;
                    }
                    *sw += weight;
                    *r0 += cr[k] as f64 * weight;
                    *g0 += cg[k] as f64 * weight;
                    *b0 += cb[k] as f64 * weight;
                    *a0 += ca[k] as f64 * weight;
                };
                acc(y0 * cw + x0, (1.0 - fx) * (1.0 - fy), &mut sw, &mut r0, &mut g0, &mut b0, &mut a0, &self.cr, &self.cg, &self.cb, &self.ca);
                acc(y0 * cw + x1, fx * (1.0 - fy), &mut sw, &mut r0, &mut g0, &mut b0, &mut a0, &self.cr, &self.cg, &self.cb, &self.ca);
                acc(y1 * cw + x0, (1.0 - fx) * fy, &mut sw, &mut r0, &mut g0, &mut b0, &mut a0, &self.cr, &self.cg, &self.cb, &self.ca);
                acc(y1 * cw + x1, fx * fy, &mut sw, &mut r0, &mut g0, &mut b0, &mut a0, &self.cr, &self.cg, &self.cb, &self.ca);
                if sw == 0.0 || a0 <= 0.0 {
                    continue;
                }
                let al = a0 / sw * (1.0 - own) + self.ga[r] as f64 * own;
                let o = i * 4;
                self.out[o] = (r0 / a0 * (1.0 - own) + self.gr[r] as f64 * own) as f32;
                self.out[o + 1] = (g0 / a0 * (1.0 - own) + self.gg[r] as f64 * own) as f32;
                self.out[o + 2] = (b0 / a0 * (1.0 - own) + self.gb[r] as f64 * own) as f32;
                self.out[o + 3] = (al * 255.0) as f32;
            }
        }
    }
}

thread_local! {
    static GRADIENT: RefCell<Gradient> = RefCell::new(Gradient::default());
}

#[no_mangle]
pub extern "C" fn gradient_prepare(cells: u32, regions: u32, coarse: u32, out_cells: u32) -> u32 {
    GRADIENT.with(|g| {
        u32::from(g.borrow_mut().prepare(
            cells as usize,
            regions as usize,
            coarse as usize,
            out_cells as usize,
        ))
    })
}

#[no_mangle]
pub extern "C" fn gradient_buffer(index: u32) -> usize {
    GRADIENT.with(|g| {
        let mut g = g.borrow_mut();
        match index {
            0 => g.reg.as_mut_ptr() as usize,
            1 => g.gr.as_mut_ptr() as usize,
            2 => g.gg.as_mut_ptr() as usize,
            3 => g.gb.as_mut_ptr() as usize,
            4 => g.ga.as_mut_ptr() as usize,
            5 => g.crisp.as_mut_ptr() as usize,
            6 => g.cr.as_mut_ptr() as usize,
            7 => g.cg.as_mut_ptr() as usize,
            8 => g.cb.as_mut_ptr() as usize,
            9 => g.ca.as_mut_ptr() as usize,
            10 => g.cn.as_mut_ptr() as usize,
            11 => g.out.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn gradient_run(w: u32, h: u32, gb: i32, cw: u32, ch: u32, own: f64) {
    GRADIENT.with(|g| g.borrow_mut().run(w as usize, h as usize, gb, cw as usize, ch as usize, own));
}
