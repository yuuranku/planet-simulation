use std::cell::RefCell;

// 风向海洋到达率（climate.js windMarine 的镜像）：陆格沿风场回溯至多 reachSteps 步，
// 记录途经海面权重（被山脊削减）占总权重的比例。cos 逐行与 decay 由 JS 预算传入。

#[derive(Default)]
struct WindMarine {
    w: usize,
    h: usize,
    out: Vec<f32>,
    is_land: Vec<u8>,
    height: Vec<f32>,
    u: Vec<f32>,
    v: Vec<f32>,
    cos_row: Vec<f64>,
    speed: Vec<f64>,
}

impl WindMarine {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.out.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.height.resize(cells, 0.0);
        self.u.resize(cells, 0.0);
        self.v.resize(cells, 0.0);
        self.cos_row.resize(h, 0.0);
        self.speed.resize(cells, 0.0);
        true
    }

    fn run(&mut self, decay: f64, reach_steps: u32) {
        let (w, h) = (self.w, self.h);
        for v_ in self.out.iter_mut() {
            *v_ = 0.0;
        }
        for y in 0..h {
            let cos = self.cos_row[y];
            for x in 0..w {
                let i = y * w + x;
                if self.is_land[i] == 0 {
                    self.out[i] = 1.0;
                    continue;
                }
                let ui = self.u[i] as f64;
                let vi = self.v[i] as f64;
                // JS Math.hypot 逐格预算传入（与 sqrt 的 1ulp 差会改变回溯轨迹）
                let speed = self.speed[i];
                if speed < 0.35 {
                    continue;
                }
                let hi = (self.height[i] as f64).max(0.0);
                let mut px = x as f64;
                let mut py = y as f64;
                let mut weight = 1.0f64;
                let mut sum = 0.0f64;
                let mut sea = 0.0f64;
                let mut crest = hi;
                for _ in 0..reach_steps {
                    px -= ui / speed / cos;
                    py += vi / speed;
                    if py < 0.0 || py > (h - 1) as f64 {
                        break;
                    }
                    let yy = (py + 0.5).min((h - 1) as f64) as usize;
                    let rx = (px + 0.5).floor() as i64;
                    let xx = rx.rem_euclid(w as i64) as usize;
                    let j = yy * w + xx;
                    crest = crest.max(self.height[j] as f64);
                    sum += weight;
                    if self.is_land[j] == 0 {
                        sea += weight / (1.0 + (crest - hi) / 650.0);
                    }
                    weight *= decay;
                }
                self.out[i] = if sum > 0.0 { (sea / sum) as f32 } else { 0.0 };
            }
        }
    }
}

thread_local! {
    static WIND_MARINE: RefCell<WindMarine> = RefCell::new(WindMarine::default());
}

/// slot 0=out(f32) 1=isLand(u8) 2=height(f32) 3=u 4=v 5=cosRow(f64,H) 6=speed(f64,N,JS hypot 预算)
#[no_mangle]
pub extern "C" fn windmarine_prepare(width: u32, height: u32) -> u32 {
    WIND_MARINE.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn windmarine_buffer(index: u32) -> usize {
    WIND_MARINE.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.out.as_mut_ptr() as usize,
            1 => s.is_land.as_mut_ptr() as usize,
            2 => s.height.as_mut_ptr() as usize,
            3 => s.u.as_mut_ptr() as usize,
            4 => s.v.as_mut_ptr() as usize,
            5 => s.cos_row.as_mut_ptr() as usize,
            6 => s.speed.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn windmarine_run(decay: f64, reach_steps: u32) {
    WIND_MARINE.with(|s| s.borrow_mut().run(decay, reach_steps));
}
