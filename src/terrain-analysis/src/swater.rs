use std::cell::RefCell;

// 季降水回收（climate.js seasonalWater 的镜像，含其调用的 waterYear 土壤水迭代）：
// 逐格由锋面估计补足季雨量，再按地表实际蒸散回收一小部分，固定点迭代至变化 <0.001。
// Ps 原地改写且每次写回都经 Float32 存储，与 JS 逐次存取一致；soil 分母（1-0.6**4）由 JS 传入。
// 纯算术，逐位一致。Math.max/min 的 NaN 传导语义用 jmax/jmin 复刻。

#[derive(Default)]
struct SWater {
    n: usize,
    ps: [Vec<f32>; 4],
    t0: [Vec<f32>; 4],
    fronts: [Vec<f32>; 4],
    weight: [Vec<f32>; 4],
    land: Vec<f32>,
    height: Vec<f32>,
}

fn jmax(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.max(b)
    }
}

fn jmin(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.min(b)
    }
}

fn smoothstep(start: f64, end: f64, x: f64) -> f64 {
    let t = jmax(0.0, jmin(1.0, (x - start) / (end - start)));
    t * t * (3.0 - 2.0 * t)
}

impl SWater {
    fn prepare(&mut self, n: usize) -> bool {
        if n == 0 || n > isize::MAX as usize / 4 {
            return false;
        }
        self.n = n;
        for f in self.ps.iter_mut() {
            f.resize(n, 0.0);
        }
        for f in self.t0.iter_mut() {
            f.resize(n, 0.0);
        }
        for f in self.fronts.iter_mut() {
            f.resize(n, 0.0);
        }
        for f in self.weight.iter_mut() {
            f.resize(n, 0.0);
        }
        self.land.resize(n, 0.0);
        self.height.resize(n, 0.0);
        true
    }

    fn water_year_et(&self, t0: &[f64; 4], ps: &[f64; 4], elevation: f64, soil_denom: f64) -> [f64; 4] {
        let lapse = 0.0065 * jmax(0.0, elevation);
        let mut liquid = [0.0f64; 4];
        let mut demand = [0.0f64; 4];
        let mut snow = 0.0f64;
        for s in 0..4 {
            let t = t0[s] - lapse;
            let p = jmax(0.0, ps[s]);
            let solid = p * jmax(0.0, jmin(1.0, (2.0 - t) / 4.0));
            let melt = 180.0 * jmax(0.0, t);
            snow = jmax(0.0, snow + solid - melt);
            liquid[s] = solid - melt;
            demand[s] = jmax(0.0, jmin(375.0, 13.75 * t + 95.0)) * 0.72;
        }
        let (capacity, retain) = (150.0f64, 0.60f64);
        let (mut low, mut high, mut offset) = (0.0f64, capacity, 0.0f64);
        for s in 0..4 {
            let next_snow = jmax(0.0, snow + liquid[s]);
            liquid[s] = jmax(0.0, ps[s] + snow - next_snow);
            snow = next_snow;
            let net = 0.88 * liquid[s] - demand[s];
            offset = retain * (offset + net);
            low = retain * jmax(0.0, jmin(capacity, low + net));
            high = retain * jmax(0.0, jmin(capacity, high + net));
        }
        let mut soil = jmin(high, jmax(low, offset / soil_denom));
        let mut et = [0.0f64; 4];
        for s in 0..4 {
            let supply = soil + 0.88 * liquid[s];
            let e = jmin(supply, demand[s]);
            let excess = supply - e;
            soil = retain * jmin(capacity, excess);
            et[s] = e;
        }
        et
    }

    fn run(&mut self, soil_denom: f64) {
        let n = self.n;
        for i in 0..n {
            if self.land[i] == 0.0 {
                continue;
            }
            let h = jmax(0.0, self.height[i] as f64);
            let humid = smoothstep(
                900.0,
                2000.0,
                ((self.ps[0][i] as f64 + self.ps[1][i] as f64) + self.ps[2][i] as f64) + self.ps[3][i] as f64,
            );
            let (mut base, mut share) = ([0.0f64; 4], [0.0f64; 4]);
            for s in 0..4 {
                let rain = self.ps[s][i] as f64;
                let wet = rain / (rain + 150.0);
                let missing = jmax(0.0, self.fronts[s][i] as f64 - rain);
                base[s] = rain + (self.land[i] as f64 * self.weight[s][i] as f64) * missing;
                let t = self.t0[s][i] as f64 - 0.0065 * h;
                share[s] = (0.13 + 0.20 * humid * smoothstep(20.0, 26.0, t))
                    * self.land[i] as f64 * wet * smoothstep(2.0, 22.0, t);
                self.ps[s][i] = base[s] as f32;
            }
            for _step in 0..8 {
                let t0 = [
                    self.t0[0][i] as f64,
                    self.t0[1][i] as f64,
                    self.t0[2][i] as f64,
                    self.t0[3][i] as f64,
                ];
                let ps_now = [
                    self.ps[0][i] as f64,
                    self.ps[1][i] as f64,
                    self.ps[2][i] as f64,
                    self.ps[3][i] as f64,
                ];
                let et = self.water_year_et(&t0, &ps_now, h, soil_denom);
                let mut change = 0.0f64;
                for s in 0..4 {
                    let next = base[s] + share[s] * et[s];
                    change = jmax(change, (self.ps[s][i] as f64 - next).abs());
                    self.ps[s][i] = next as f32;
                }
                if change < 0.001 {
                    break;
                }
            }
        }
    }
}

thread_local! {
    static SWATER: RefCell<SWater> = RefCell::new(SWater::default());
}

/// slot 0..3=Ps(输出,原地) 4..7=T0 8..11=fronts 12..15=weight 16=land 17=height（皆 f32,N 格）
#[no_mangle]
pub extern "C" fn swater_prepare(n: u32) -> u32 {
    SWATER.with(|s| u32::from(s.borrow_mut().prepare(n as usize)))
}

#[no_mangle]
pub extern "C" fn swater_buffer(index: u32) -> usize {
    SWATER.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.ps[0].as_mut_ptr() as usize,
            1 => s.ps[1].as_mut_ptr() as usize,
            2 => s.ps[2].as_mut_ptr() as usize,
            3 => s.ps[3].as_mut_ptr() as usize,
            4 => s.t0[0].as_mut_ptr() as usize,
            5 => s.t0[1].as_mut_ptr() as usize,
            6 => s.t0[2].as_mut_ptr() as usize,
            7 => s.t0[3].as_mut_ptr() as usize,
            8 => s.fronts[0].as_mut_ptr() as usize,
            9 => s.fronts[1].as_mut_ptr() as usize,
            10 => s.fronts[2].as_mut_ptr() as usize,
            11 => s.fronts[3].as_mut_ptr() as usize,
            12 => s.weight[0].as_mut_ptr() as usize,
            13 => s.weight[1].as_mut_ptr() as usize,
            14 => s.weight[2].as_mut_ptr() as usize,
            15 => s.weight[3].as_mut_ptr() as usize,
            16 => s.land.as_mut_ptr() as usize,
            17 => s.height.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn swater_run(soil_denom: f64) {
    SWATER.with(|s| s.borrow_mut().run(soil_denom));
}
