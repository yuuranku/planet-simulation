use std::cell::RefCell;

// 逐季气压场 Pp（climate.js simulate 季节循环的气压段镜像）：
// p0 = 1011 - 5*exp(-(ph/8)²) + 10*exp(-((|ph|-hE)/9)²) - 11*exp(-((|ph|-fE)/9)²) + 9*exp(-((|ph|-90)/14)²)，
// ph = lat[y] - (itczBase + itczArr[x]*itczMix[y])，再加 thB（JS 已模糊的热力异常）。
// exp 由 Rust 直接算：与 JS Math.exp 可能差 1 ulp，黄金测试以容差验收（视觉等价）。

#[derive(Default)]
struct Pressure {
    w: usize,
    h: usize,
    pp: Vec<f32>,
    th_b: Vec<f32>,
    lat: Vec<f32>,
    itcz_arr: Vec<f32>,
    itcz_mix: Vec<f32>,
}

impl Pressure {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.pp.resize(cells, 0.0);
        self.th_b.resize(cells, 0.0);
        self.lat.resize(h, 0.0);
        self.itcz_arr.resize(w, 0.0);
        self.itcz_mix.resize(h, 0.0);
        true
    }

    fn run(&mut self, h_e: f64, f_e: f64, itcz_base: f64) {
        for y in 0..self.h {
            let lat = self.lat[y] as f64;
            let mix = self.itcz_mix[y] as f64;
            for x in 0..self.w {
                let i = y * self.w + x;
                let ph = lat - (itcz_base + self.itcz_arr[x] as f64 * mix);
                let ap = ph.abs();
                let p0 = 1011.0
                    - 5.0 * (-(ph / 8.0) * (ph / 8.0)).exp()
                    + 10.0 * (-((ap - h_e) / 9.0) * ((ap - h_e) / 9.0)).exp()
                    - 11.0 * (-((ap - f_e) / 9.0) * ((ap - f_e) / 9.0)).exp()
                    + 9.0 * (-((ap - 90.0) / 14.0) * ((ap - 90.0) / 14.0)).exp();
                self.pp[i] = (p0 + self.th_b[i] as f64) as f32;
            }
        }
    }
}

thread_local! {
    static PRESSURE: RefCell<Pressure> = RefCell::new(Pressure::default());
}

/// slot 0=Pp(f32 出) 1=thB(f32) 2=lat(f32,H) 3=itczArr(f32,W) 4=itczMix(f32,H)
#[no_mangle]
pub extern "C" fn press_prepare(width: u32, height: u32) -> u32 {
    PRESSURE.with(|p| u32::from(p.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn press_buffer(index: u32) -> usize {
    PRESSURE.with(|p| {
        let mut p = p.borrow_mut();
        match index {
            0 => p.pp.as_mut_ptr() as usize,
            1 => p.th_b.as_mut_ptr() as usize,
            2 => p.lat.as_mut_ptr() as usize,
            3 => p.itcz_arr.as_mut_ptr() as usize,
            4 => p.itcz_mix.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn press_run(h_e: f64, f_e: f64, itcz_base: f64) {
    PRESSURE.with(|p| p.borrow_mut().run(h_e, f_e, itcz_base));
}
