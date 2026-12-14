use std::cell::RefCell;

// 过境天气八向海洋暴露（climate.js transientFetch 的镜像）：每行每方向先算回溯偏移表
// （yy 按 JS Math.round 的 floor(x+.5) 规则进位），再逐格沿偏移累加被山脊打折的海面权重。
// decay 由 JS 预算传入；其余纯算术，逐位一致。

#[derive(Default)]
struct TFetch {
    w: usize,
    h: usize,
    fields: [Vec<f32>; 8],
    land: Vec<f32>,
    height: Vec<f32>,
    cos_lat: Vec<f32>,
}

fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

impl TFetch {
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
        self.height.resize(cells, 0.0);
        self.cos_lat.resize(h, 0.0);
        true
    }

    fn run(&mut self, km: f64, decay: f64) {
        let (w, h) = (self.w, self.h);
        const STEP: f64 = 190.0;
        const DIRS: [[i64; 2]; 8] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
        for f in self.fields.iter_mut() {
            for v in f.iter_mut() {
                *v = 0.0;
            }
        }
        for y in 0..h {
            for d in 0..8 {
                let dx = DIRS[d][0];
                let dy = DIRS[d][1];
                let len = ((dx * dx + dy * dy) as f64).sqrt();
                let mut offsets: Vec<(usize, i64, f64)> = Vec::new();
                let mut wgt = 1.0f64;
                for k in 1..=50i64 {
                    let yy_f = js_round(dy as f64 * k as f64 * STEP / (len * km));
                    let yy = y as i64 + yy_f as i64;
                    if yy < 0 || yy >= h as i64 {
                        break;
                    }
                    let cos_y = self.cos_lat[y] as f64;
                    let cos_yy = self.cos_lat[yy as usize] as f64;
                    let denom = len * km * ((cos_y + cos_yy) / 2.0).max(0.12);
                    let off = js_round(dx as f64 * k as f64 * STEP / denom) as i64;
                    offsets.push(((yy as usize) * w, off, wgt * (1.0 - decay)));
                    wgt *= decay;
                }
                for x in 0..w {
                    let i = y * w + x;
                    if self.land[i] < 0.01 {
                        continue;
                    }
                    let hi = self.height[i] as f64;
                    let mut crest = hi.max(0.0);
                    let mut value = 0.0f64;
                    for &(row, off, ow) in &offsets {
                        let xx = (x as i64 + off).rem_euclid(w as i64) as usize;
                        let j = row + xx;
                        crest = crest.max(self.height[j] as f64);
                        value += ow * (1.0 - self.land[j] as f64)
                            / (1.0 + (crest - hi).max(0.0) / 950.0);
                    }
                    self.fields[d][i] = value as f32;
                }
            }
        }
    }
}

thread_local! {
    static TFETCH: RefCell<TFetch> = RefCell::new(TFetch::default());
}

/// slot 0..7=八向场输出(f32) 8=land(f32) 9=height(f32) 10=cosLat(f32,H)
#[no_mangle]
pub extern "C" fn tfetch_prepare(width: u32, height: u32) -> u32 {
    TFETCH.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn tfetch_buffer(index: u32) -> usize {
    TFETCH.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.fields[0].as_mut_ptr() as usize,
            1 => s.fields[1].as_mut_ptr() as usize,
            2 => s.fields[2].as_mut_ptr() as usize,
            3 => s.fields[3].as_mut_ptr() as usize,
            4 => s.fields[4].as_mut_ptr() as usize,
            5 => s.fields[5].as_mut_ptr() as usize,
            6 => s.fields[6].as_mut_ptr() as usize,
            7 => s.fields[7].as_mut_ptr() as usize,
            8 => s.land.as_mut_ptr() as usize,
            9 => s.height.as_mut_ptr() as usize,
            10 => s.cos_lat.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn tfetch_run(km: f64, decay: f64) {
    TFETCH.with(|s| s.borrow_mut().run(km, decay));
}
