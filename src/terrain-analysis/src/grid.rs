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
        let (w, h) = (self.width as i32, self.height as i32);
        let width = self.width;
        let window = (2 * r + 1) as f64;
        for _ in 0..passes {
            for y in 0..h {
                let o = (y as usize) * width;
                let mut acc = 0.0f64;
                for k in -r..=r {
                    acc += self.src[o + (k + w).rem_euclid(w) as usize] as f64;
                }
                for x in 0..w {
                    let xu = x as usize;
                    self.tmp[o + xu] = (acc / window) as f32;
                    let add = self.src[o + (x + r + 1).rem_euclid(w) as usize] as f64;
                    let sub = self.src[o + (x - r + w).rem_euclid(w) as usize] as f64;
                    acc += add - sub;
                }
            }
            for x in 0..self.width {
                let mut acc = 0.0f64;
                for k in -r..=r {
                    let yy = k.clamp(0, h - 1) as usize;
                    acc += self.tmp[yy * width + x] as f64;
                }
                for y in 0..h {
                    let yu = y as usize;
                    self.src[yu * width + x] = (acc / window) as f32;
                    let add = self.tmp[((y + r + 1).min(h - 1)) as usize * width + x] as f64;
                    let sub = self.tmp[((y - r).max(0)) as usize * width + x] as f64;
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
        let fx = sw as f64 / w as f64;
        let fy = sh as f64 / h as f64;
        let mut x0s = vec![0usize; w];
        let mut x1s = vec![0usize; w];
        let mut txs = vec![0.0f32; w];
        for x in 0..w {
            let sx = (x as f64 + 0.5) * fx - 0.5;
            let mut x0 = sx.floor() as i64;
            txs[x] = (sx - x0 as f64) as f32;
            let mut x1 = x0 + 1;
            if x0 < 0 {
                x0 += sw as i64;
            }
            if x1 >= sw as i64 {
                x1 -= sw as i64;
            }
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
        let f = (w as f64 / sw as f64) as usize;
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
