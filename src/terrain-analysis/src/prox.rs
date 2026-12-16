use std::cell::RefCell;

// 海岸邻近场 + 岸边反差梯度（noise.js coastProx / shoreGrade 的镜像）：
// prox = 海陆符号场 (±1) 做两遍 3x3 均值（纵向钳边跳行、经向环绕），f64 累加、f32 存储；
// grade = 在 |prox|<1 的岸边带上取中央差分梯度模，带外为 0。JS 原实现留兜底。

#[derive(Default)]
struct CoastProx {
    w: usize,
    h: usize,
    a: Vec<f32>,
    prox: Vec<f32>,
    grade: Vec<f32>,
    tmp: Vec<f32>,
}

impl CoastProx {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.a.resize(cells, 0.0);
        self.prox.resize(cells, 0.0);
        self.grade.resize(cells, 0.0);
        self.tmp.resize(cells, 0.0);
        true
    }

    fn blur3(&self, b: &[f32], c: &mut [f32]) {
        let (w, h) = (self.w, self.h);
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
                        let xx = (x as i64 + dx).rem_euclid(w as i64) as usize;
                        s2 += b[yy as usize * w + xx] as f64;
                        n += 1;
                    }
                }
                c[y * w + x] = (s2 / n as f64) as f32;
            }
        }
    }

    fn run_prox(&mut self) {
        for i in 0..self.prox.len() {
            self.prox[i] = if self.a[i] > 0.0 { 1.0 } else { -1.0 };
        }
        for _ in 0..2 {
            // prox -> tmp -> prox 两遍（借用拆开）
            let cur = std::mem::take(&mut self.prox);
            let mut next = std::mem::take(&mut self.tmp);
            self.blur3(&cur, &mut next);
            self.prox = next;
            self.tmp = cur;
        }
    }

    fn run_grade(&mut self) {
        let (w, h) = (self.w, self.h);
        for v in self.grade.iter_mut() {
            *v = 0.0;
        }
        for y in 0..h {
            let row = y * w;
            let north = y.saturating_sub(1) * w;
            let south = (y + 1).min(h - 1) * w;
            for x in 0..w {
                if self.prox[row + x].abs() >= 1.0 {
                    continue;
                }
                let xr = if x + 1 == w { 0 } else { x + 1 };
                let xl = if x == 0 { w - 1 } else { x - 1 };
                let dx = (self.a[row + xr] as f64 - self.a[row + xl] as f64) * 0.5;
                let dy = (self.a[south + x] as f64 - self.a[north + x] as f64) * 0.5;
                self.grade[row + x] = (dx * dx + dy * dy).sqrt() as f32;
            }
        }
    }
}

thread_local! {
    static COAST_PROX: RefCell<CoastProx> = RefCell::new(CoastProx::default());
}

/// slot 0 = 高程输入（Float32）；slot 1 = prox 输出；slot 2 = grade 输出。
#[no_mangle]
pub extern "C" fn prox_prepare(width: u32, height: u32) -> u32 {
    COAST_PROX.with(|p| u32::from(p.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn prox_buffer(index: u32) -> usize {
    COAST_PROX.with(|p| {
        let mut p = p.borrow_mut();
        match index {
            0 => p.a.as_mut_ptr() as usize,
            1 => p.prox.as_mut_ptr() as usize,
            2 => p.grade.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

/// grade=0：只算 prox；grade=1：prox 之后接着算 grade（两张输出表都填好）。
#[no_mangle]
pub extern "C" fn prox_run(grade: u32) {
    COAST_PROX.with(|p| {
        let mut p = p.borrow_mut();
        p.run_prox();
        if grade != 0 {
            p.run_grade();
        }
    });
}
