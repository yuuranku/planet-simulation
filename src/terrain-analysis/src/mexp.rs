use std::cell::RefCell;

// 海洋暴露四流场（climate.js marineExposure 的镜像）：纬向两遍环绕追踪 + 经向两支追踪混合。
// supply/ridge 为 f64 递推量，sea/lee 为 Float32 存储，步骤与 JS 逐条对应；
// 逐行 keep/ridgeKeep/recharge 与混合权重 w（smoothstep）由 JS 预算传入，格点无超越函数。

#[derive(Default)]
struct Mexp {
    w: usize,
    h: usize,
    east_sea: Vec<f32>,
    east_lee: Vec<f32>,
    west_sea: Vec<f32>,
    west_lee: Vec<f32>,
    eq_sea: Vec<f32>,
    eq_lee: Vec<f32>,
    eq_deep_sea: Vec<f32>,
    eq_deep_lee: Vec<f32>,
    south_sea: Vec<f32>,
    south_lee: Vec<f32>,
    north_sea: Vec<f32>,
    north_lee: Vec<f32>,
    land: Vec<u8>,
    elevation: Vec<f32>,
    keep_row: Vec<f64>,
    ridge_row: Vec<f64>,
    recharge_row: Vec<f64>,
    w_row: Vec<f64>,
}

impl Mexp {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.east_sea.resize(cells, 0.0);
        self.east_lee.resize(cells, 0.0);
        self.west_sea.resize(cells, 0.0);
        self.west_lee.resize(cells, 0.0);
        self.eq_sea.resize(cells, 0.0);
        self.eq_lee.resize(cells, 0.0);
        self.eq_deep_sea.resize(cells, 0.0);
        self.eq_deep_lee.resize(cells, 0.0);
        self.south_sea.resize(cells, 0.0);
        self.south_lee.resize(cells, 0.0);
        self.north_sea.resize(cells, 0.0);
        self.north_lee.resize(cells, 0.0);
        self.land.resize(cells, 0);
        self.elevation.resize(cells, 0.0);
        self.keep_row.resize(h, 0.0);
        self.ridge_row.resize(h, 0.0);
        self.recharge_row.resize(h, 0.0);
        self.w_row.resize(h, 0.0);
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn trace(&mut self, start: i64, stride: i64, length: usize, wrap: bool, keep: f64, ridge_keep: f64, recharge: f64, sea: &mut [f32], lee: &mut [f32]) {
        let mut supply = 0.0f64;
        let mut ridge = 0.0f64;
        let total = length * if wrap { 2 } else { 1 };
        for k in 0..total {
            let i = (start + stride * (k % length) as i64) as usize;
            if self.land[i] != 0 {
                let hh = (self.elevation[i] as f64).max(0.0);
                ridge = hh.max(ridge * ridge_keep);
                supply *= keep;
                sea[i] = (supply / (1.0 + (ridge - hh).max(0.0) / 650.0)) as f32;
                lee[i] = ((ridge - hh).max(0.0)) as f32;
            } else {
                supply = 1.0 - (1.0 - supply) * recharge;
                ridge *= ridge_keep;
                sea[i] = supply as f32;
                lee[i] = 0.0;
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn run(&mut self, retro: f64, vert_keep_a: f64, vert_keep_b: f64, ridge_cell: f64, recharge_a: f64, recharge_b: f64) {
        let (w, h) = (self.w, self.h);
        let n = w * h;
        for y in 0..h {
            let row = (y * w) as i64;
            let (keep, ridge_keep, recharge) = (self.keep_row[y], self.ridge_row[y], self.recharge_row[y]);
            // JS: retro>0 时正向(向东)写 west、反向写 east；retro<0 相反
            if retro > 0.0 {
                let (s1, l1) = (std::mem::take(&mut self.west_sea), std::mem::take(&mut self.west_lee));
                let mut s1 = s1;
                let mut l1 = l1;
                self.trace(row, 1, w, true, keep, ridge_keep, recharge, &mut s1, &mut l1);
                self.west_sea = s1;
                self.west_lee = l1;
                let mut s2 = std::mem::take(&mut self.east_sea);
                let mut l2 = std::mem::take(&mut self.east_lee);
                self.trace(row + w as i64 - 1, -1, w, true, keep, ridge_keep, recharge, &mut s2, &mut l2);
                self.east_sea = s2;
                self.east_lee = l2;
            } else {
                let mut s1 = std::mem::take(&mut self.east_sea);
                let mut l1 = std::mem::take(&mut self.east_lee);
                self.trace(row, 1, w, true, keep, ridge_keep, recharge, &mut s1, &mut l1);
                self.east_sea = s1;
                self.east_lee = l1;
                let mut s2 = std::mem::take(&mut self.west_sea);
                let mut l2 = std::mem::take(&mut self.west_lee);
                self.trace(row + w as i64 - 1, -1, w, true, keep, ridge_keep, recharge, &mut s2, &mut l2);
                self.west_sea = s2;
                self.west_lee = l2;
            }
        }
        for (field_idx, (vkeep, vrecharge)) in [(0usize, (vert_keep_a, recharge_a)), (1usize, (vert_keep_b, recharge_b))] {
            for x in 0..w {
                let mut ss = std::mem::take(&mut self.south_sea);
                let mut sl = std::mem::take(&mut self.south_lee);
                self.trace(((h - 1) * w + x) as i64, -(w as i64), h, false, vkeep, ridge_cell, vrecharge, &mut ss, &mut sl);
                self.south_sea = ss;
                self.south_lee = sl;
                let mut ns = std::mem::take(&mut self.north_sea);
                let mut nl = std::mem::take(&mut self.north_lee);
                self.trace(x as i64, w as i64, h, false, vkeep, ridge_cell, vrecharge, &mut ns, &mut nl);
                self.north_sea = ns;
                self.north_lee = nl;
            }
            let (out_sea, out_lee) = if field_idx == 0 {
                (&mut self.eq_sea, &mut self.eq_lee)
            } else {
                (&mut self.eq_deep_sea, &mut self.eq_deep_lee)
            };
            for y in 0..h {
                let wgt = self.w_row[y];
                for i in y * w..(y + 1) * w {
                    out_sea[i] = (wgt * self.south_sea[i] as f64 + (1.0 - wgt) * self.north_sea[i] as f64) as f32;
                    out_lee[i] = (wgt * self.south_lee[i] as f64 + (1.0 - wgt) * self.north_lee[i] as f64) as f32;
                }
            }
            let _ = n;
        }
    }
}

thread_local! {
    static MEXP: RefCell<Mexp> = RefCell::new(Mexp::default());
}

/// slot 0=eastSea 1=eastLee 2=westSea 3=westLee 4=eqSea 5=eqLee 6=eqDeepSea 7=eqDeepLee
/// 8=land(u8) 9=elevation(f32) 10=keepRow(f64,H) 11=ridgeRow(f64,H) 12=rechargeRow(f64,H) 13=wRow(f64,H)
#[no_mangle]
pub extern "C" fn mexp_prepare(width: u32, height: u32) -> u32 {
    MEXP.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn mexp_buffer(index: u32) -> usize {
    MEXP.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.east_sea.as_mut_ptr() as usize,
            1 => s.east_lee.as_mut_ptr() as usize,
            2 => s.west_sea.as_mut_ptr() as usize,
            3 => s.west_lee.as_mut_ptr() as usize,
            4 => s.eq_sea.as_mut_ptr() as usize,
            5 => s.eq_lee.as_mut_ptr() as usize,
            6 => s.eq_deep_sea.as_mut_ptr() as usize,
            7 => s.eq_deep_lee.as_mut_ptr() as usize,
            8 => s.land.as_mut_ptr() as usize,
            9 => s.elevation.as_mut_ptr() as usize,
            10 => s.keep_row.as_mut_ptr() as usize,
            11 => s.ridge_row.as_mut_ptr() as usize,
            12 => s.recharge_row.as_mut_ptr() as usize,
            13 => s.w_row.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn mexp_run(retro: f64, vert_keep_a: f64, vert_keep_b: f64, ridge_cell: f64, recharge_a: f64, recharge_b: f64) {
    MEXP.with(|s| s.borrow_mut().run(retro, vert_keep_a, vert_keep_b, ridge_cell, recharge_a, recharge_b));
}
