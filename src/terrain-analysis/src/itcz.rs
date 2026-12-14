use std::cell::RefCell;

// ITCZ 核（climate.js itczOf 的加权平均段镜像）：逐经度以 exp((T-tmax)/2.5)*cosLat 为权，
// 求热带带（|lat|<=32）加权平均纬度 lt 与陆地占比 land，输出 base + (0.3+0.7*land)*(lt-base)。
// 平滑与摆动尾段仍由 JS（itczTailJs）。exp 直算，容差验收。

#[derive(Default)]
struct Itcz {
    w: usize,
    h: usize,
    out: Vec<f32>,
    t: Vec<f32>,
    is_land: Vec<u8>,
    cos_lat: Vec<f32>,
    lat: Vec<f32>,
}

impl Itcz {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.out.resize(w, 0.0);
        self.t.resize(cells, 0.0);
        self.is_land.resize(cells, 0);
        self.cos_lat.resize(h, 0.0);
        self.lat.resize(h, 0.0);
        true
    }

    fn run(&mut self, base: f64) {
        let (w, h) = (self.w, self.h);
        for x in 0..w {
            let mut tmax = -1e9f64;
            for y in 0..h {
                if (self.lat[y] as f64).abs() <= 32.0 {
                    let t = self.t[y * w + x] as f64;
                    if t > tmax {
                        tmax = t;
                    }
                }
            }
            let (mut sw, mut sl, mut lw) = (0.0f64, 0.0f64, 0.0f64);
            for y in 0..h {
                let la = self.lat[y] as f64;
                if la.abs() > 32.0 {
                    continue;
                }
                let i = y * w + x;
                let wgt = ((self.t[i] as f64 - tmax) / 2.5).exp() * self.cos_lat[y] as f64;
                sw += wgt;
                sl += wgt * la;
                lw += wgt * self.is_land[i] as f64;
            }
            let (lt, land) = if sw > 0.0 { (sl / sw, lw / sw) } else { (base, 0.0) };
            self.out[x] = (base + (0.3 + 0.7 * land) * (lt - base)) as f32;
        }
    }
}

thread_local! {
    static ITCZ: RefCell<Itcz> = RefCell::new(Itcz::default());
}

/// slot 0=out(f32,W) 1=T(f32) 2=isLand(u8) 3=cosLat(f32,H) 4=lat(f32,H)
#[no_mangle]
pub extern "C" fn itcz_prepare(width: u32, height: u32) -> u32 {
    ITCZ.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn itcz_buffer(index: u32) -> usize {
    ITCZ.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.out.as_mut_ptr() as usize,
            1 => s.t.as_mut_ptr() as usize,
            2 => s.is_land.as_mut_ptr() as usize,
            3 => s.cos_lat.as_mut_ptr() as usize,
            4 => s.lat.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn itcz_run(base: f64) {
    ITCZ.with(|s| s.borrow_mut().run(base));
}
