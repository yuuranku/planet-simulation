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
