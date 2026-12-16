use std::cell::RefCell;

// 季风陆向投影（climate.js seasonalOnshore 中圈的镜像）：由模糊陆比例的梯度方向，
// 把每季风相对年均风的偏差投影到陆侧单位方向（含 0.20 的防零分母）。纯算术 + sqrt，逐位一致。
// 前后两道 blur 仍由 JS 分发（既有 blur 内核）。

#[derive(Default)]
struct Onshore {
    w: usize,
    h: usize,
    fields: [Vec<f32>; 4],
    land: Vec<f32>,
    u: [Vec<f32>; 4],
    v: [Vec<f32>; 4],
    cos_lat: Vec<f32>,
}

impl Onshore {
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
        for f in self.u.iter_mut() {
            f.resize(cells, 0.0);
        }
        for f in self.v.iter_mut() {
            f.resize(cells, 0.0);
        }
        self.land.resize(cells, 0.0);
        self.cos_lat.resize(h, 0.0);
        true
    }

    fn run(&mut self, span: f64) {
        let (w, h) = (self.w, self.h);
        for y in 0..h {
            let row = y * w;
            let north = y.saturating_sub(1) * w;
            let south = (y + 1).min(h - 1) * w;
            let cos = (self.cos_lat[y] as f64).max(0.25);
            for x in 0..w {
                let i = row + x;
                let r = row + (x + 1) % w;
                let l = row + (x + w - 1) % w;
                let dx = (self.land[r] as f64 - self.land[l] as f64) * span / (2.0 * cos);
                let dy = (self.land[north + x] as f64 - self.land[south + x] as f64) * span / 2.0;
                let scale = 1.0 / (dx * dx + dy * dy + 0.2 * 0.2).sqrt();
                let u_mean = (((self.u[0][i] as f64 + self.u[1][i] as f64) + self.u[2][i] as f64)
                    + self.u[3][i] as f64) / 4.0;
                let v_mean = (((self.v[0][i] as f64 + self.v[1][i] as f64) + self.v[2][i] as f64)
                    + self.v[3][i] as f64) / 4.0;
                for s in 0..4 {
                    self.fields[s][i] = (((self.u[s][i] as f64 - u_mean) * dx
                        + (self.v[s][i] as f64 - v_mean) * dy) * scale) as f32;
                }
            }
        }
    }
}

thread_local! {
    static ONSHORE: RefCell<Onshore> = RefCell::new(Onshore::default());
}

/// slot 0..3=四季场输出(f32) 4=land(f32) 5..8=U0..3 9..12=V0..3 13=cosLat(f32,H)
#[no_mangle]
pub extern "C" fn onshore_prepare(width: u32, height: u32) -> u32 {
    ONSHORE.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn onshore_buffer(index: u32) -> usize {
    ONSHORE.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.fields[0].as_mut_ptr() as usize,
            1 => s.fields[1].as_mut_ptr() as usize,
            2 => s.fields[2].as_mut_ptr() as usize,
            3 => s.fields[3].as_mut_ptr() as usize,
            4 => s.land.as_mut_ptr() as usize,
            5 => s.u[0].as_mut_ptr() as usize,
            6 => s.u[1].as_mut_ptr() as usize,
            7 => s.u[2].as_mut_ptr() as usize,
            8 => s.u[3].as_mut_ptr() as usize,
            9 => s.v[0].as_mut_ptr() as usize,
            10 => s.v[1].as_mut_ptr() as usize,
            11 => s.v[2].as_mut_ptr() as usize,
            12 => s.v[3].as_mut_ptr() as usize,
            13 => s.cos_lat.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn onshore_run(span: f64) {
    ONSHORE.with(|s| s.borrow_mut().run(span));
}
