use std::cell::RefCell;

// 环流背景场（climate.js circulationContext 的镜像）：由区域陆 fraction 与高地模糊场，
// 沿风向偏移（nearEq/dx 逐行由 JS 预算传入）取七种邻域组合场。纯算术，逐位一致。

#[derive(Default)]
struct CircCtx {
    w: usize,
    h: usize,
    fields: [Vec<f32>; 7],
    land: Vec<f32>,
    highland: Vec<f32>,
    near_eq: Vec<i32>,
    pole: Vec<i32>,
    dx_row: Vec<i32>,
}

impl CircCtx {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        for f in self.fields.iter_mut() {
            f.resize(cells, 0.0);
        }
        self.land.resize(cells, 0.0);
        self.highland.resize(cells, 0.0);
        self.near_eq.resize(h, 0);
        self.pole.resize(h, 0);
        self.dx_row.resize(h, 0);
        true
    }

    fn run(&mut self) {
        let (w, h) = (self.w, self.h);
        if w == 0 || h == 0 {
            return;
        }
        let wi = w as i64;
        let max_y = (h - 1) as i32;
        for y in 0..h {
            let near_eq = self.near_eq[y].clamp(0, max_y) as usize;
            let pole = self.pole[y].clamp(0, max_y) as usize;
            let dx = self.dx_row[y] as i64;
            for x in 0..w {
                let i = y * w + x;
                let l = (x as i64 - dx).rem_euclid(wi) as usize;
                let r = (x as i64 + dx).rem_euclid(wi) as usize;
                let left = y * w + l;
                let right = y * w + r;
                let hh = self.highland[i] as f64;
                self.fields[0][i] = (1.0 - (self.land[near_eq * w + r] as f64 + self.land[right] as f64) / 2.0) as f32;
                self.fields[1][i] = (1.0 - (self.land[near_eq * w + l] as f64 + self.land[left] as f64) / 2.0) as f32;
                self.fields[2][i] = (1.0 - self.land[near_eq * w + x] as f64) as f32;
                self.fields[3][i] = ((self.land[pole * w + x] as f64 + self.land[pole * w + l] as f64 + self.land[pole * w + r] as f64) / 3.0) as f32;
                self.fields[4][i] = (((self.highland[pole * w + x] as f64 - hh) / 1600.0).clamp(0.0, 2.0)) as f32;
                let m5 = (self.highland[left] as f64).max(self.highland[near_eq * w + l] as f64);
                self.fields[5][i] = (((m5 - hh) / 1600.0).clamp(0.0, 2.0)) as f32;
                let m6 = (self.highland[right] as f64).max(self.highland[near_eq * w + r] as f64);
                self.fields[6][i] = (((m6 - hh) / 1600.0).clamp(0.0, 2.0)) as f32;
            }
        }
    }
}

thread_local! {
    static CIRC_CTX: RefCell<CircCtx> = RefCell::new(CircCtx::default());
}

/// slot 0..6=七场输出(f32) 7=land(入) 8=highland(入) 9=nearEq(i32,H) 10=pole(i32,H) 11=dxRow(i32,H)
#[no_mangle]
pub extern "C" fn circ_prepare(width: u32, height: u32) -> u32 {
    CIRC_CTX.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn circ_buffer(index: u32) -> usize {
    CIRC_CTX.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.fields[0].as_mut_ptr() as usize,
            1 => s.fields[1].as_mut_ptr() as usize,
            2 => s.fields[2].as_mut_ptr() as usize,
            3 => s.fields[3].as_mut_ptr() as usize,
            4 => s.fields[4].as_mut_ptr() as usize,
            5 => s.fields[5].as_mut_ptr() as usize,
            6 => s.fields[6].as_mut_ptr() as usize,
            7 => s.land.as_mut_ptr() as usize,
            8 => s.highland.as_mut_ptr() as usize,
            9 => s.near_eq.as_mut_ptr() as usize,
            10 => s.pole.as_mut_ptr() as usize,
            11 => s.dx_row.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn circ_run() {
    CIRC_CTX.with(|s| s.borrow_mut().run());
}
