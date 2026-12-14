use std::cell::RefCell;

// 海岸热异常平流（climate.js simulate 的纬向+经向两遍扫描镜像）：
// 热量沿行/列从海洋格出发，在陆面按 keep 衰减并沿途给 coastalAnomaly 加 exposure*heat。
// 逐行 westerly 与两向 keep、经向 keepM 由 JS 预算（tanh/exp 留 JS），格点循环只有乘加，逐位一致。

#[derive(Default)]
struct CoastAdv {
    w: usize,
    h: usize,
    anomaly: Vec<f32>,
    coastal: Vec<f32>,
    is_land: Vec<u8>,
    westerly: Vec<f64>,
    keep_neg: Vec<f64>,
    keep_pos: Vec<f64>,
}

impl CoastAdv {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.anomaly.resize(cells, 0.0);
        self.coastal.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.westerly.resize(h, 0.0);
        self.keep_neg.resize(h, 0.0);
        self.keep_pos.resize(h, 0.0);
        true
    }

    fn run(&mut self, meridional_keep: f64) {
        let (wu, hu) = (self.w, self.h);
        for y in 0..hu {
            let row = y * wu;
            let westerly = self.westerly[y];
            for (step, keep) in [(-1.0f64, self.keep_neg[y]), (1.0f64, self.keep_pos[y])] {
                let exposure = 0.36 + step * 0.17 * westerly;
                let mut heat = 0.0f64;
                for pass in 0..2 {
                    for k in 0..wu {
                        let i = if step > 0.0 { row + k } else { row + (wu - 1 - k) };
                        heat = if self.is_land[i] != 0 {
                            heat * keep
                        } else {
                            self.anomaly[i] as f64
                        };
                        if pass == 1 && self.is_land[i] != 0 {
                            self.coastal[i] = (self.coastal[i] as f64 + exposure * heat) as f32;
                        }
                    }
                }
            }
        }
        for x in 0..wu {
            for step in [-1.0f64, 1.0] {
                let mut heat = 0.0f64;
                for k in 0..hu {
                    let i = (if step > 0.0 { k } else { hu - 1 - k }) * wu + x;
                    heat = if self.is_land[i] != 0 {
                        heat * meridional_keep
                    } else {
                        self.anomaly[i] as f64
                    };
                    if self.is_land[i] != 0 {
                        self.coastal[i] = (self.coastal[i] as f64 + 0.14 * heat) as f32;
                    }
                }
            }
        }
    }
}

thread_local! {
    static COAST_ADV: RefCell<CoastAdv> = RefCell::new(CoastAdv::default());
}

/// slot 0=anomaly(f32) 1=coastal(f32 入/出) 2=isLand(u8) 3=westerly(f64,逐行) 4=keepNeg(f64) 5=keepPos(f64)
#[no_mangle]
pub extern "C" fn cadv_prepare(width: u32, height: u32) -> u32 {
    COAST_ADV.with(|a| u32::from(a.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn cadv_buffer(index: u32) -> usize {
    COAST_ADV.with(|a| {
        let mut a = a.borrow_mut();
        match index {
            0 => a.anomaly.as_mut_ptr() as usize,
            1 => a.coastal.as_mut_ptr() as usize,
            2 => a.is_land.as_mut_ptr() as usize,
            3 => a.westerly.as_mut_ptr() as usize,
            4 => a.keep_neg.as_mut_ptr() as usize,
            5 => a.keep_pos.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn cadv_run(meridional_keep: f64) {
    COAST_ADV.with(|a| a.borrow_mut().run(meridional_keep));
}
