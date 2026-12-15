use std::cell::RefCell;

// 最近海岸陆格（climate.js nearestCoastLand 的镜像）：陆格自指；海格在 5x5 邻域（x 环绕）
// 按 dx²cos²+dy² 取最近陆格；距陆超过 2.5*cellKm 的海格不查（保持 -1）。纯比较，逐位一致。

#[derive(Default)]
struct CoastLand {
    w: usize,
    h: usize,
    out: Vec<i32>,
    land: Vec<u8>,
    distance: Vec<f32>,
    cos_lat: Vec<f32>,
}

impl CoastLand {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.out.resize(cells, -1);
        self.land.resize(cells, 0);
        self.distance.resize(cells, 0.0);
        self.cos_lat.resize(h, 0.0);
        true
    }

    fn run(&mut self, cell_km: f64) {
        let (w, h) = (self.w, self.h);
        for v in self.out.iter_mut() {
            *v = -1;
        }
        for y in 0..h {
            let cos = (self.cos_lat[y] as f64).max(0.12);
            for x in 0..w {
                let i = y * w + x;
                if self.land[i] != 0 {
                    self.out[i] = i as i32;
                    continue;
                }
                if self.distance[i] as f64 > 2.5 * cell_km {
                    continue;
                }
                let mut best = f64::INFINITY;
                for dy in -2i64..=2 {
                    let yy = y as i64 + dy;
                    if yy < 0 || yy >= h as i64 {
                        continue;
                    }
                    for dx in -2i64..=2 {
                        let j = (yy as usize) * w + (x as i64 + dx).rem_euclid(w as i64) as usize;
                        let d = dx as f64 * dx as f64 * cos * cos + dy as f64 * dy as f64;
                        if self.land[j] != 0 && d < best {
                            best = d;
                            self.out[i] = j as i32;
                        }
                    }
                }
            }
        }
    }
}

thread_local! {
    static COAST_LAND: RefCell<CoastLand> = RefCell::new(CoastLand::default());
}

/// slot 0=输出(Int32) 1=land(Uint8) 2=distance(Float32) 3=cosLat(Float32,H)
#[no_mangle]
pub extern "C" fn coastland_prepare(width: u32, height: u32) -> u32 {
    COAST_LAND.with(|s| u32::from(s.borrow_mut().prepare(width as usize, height as usize)))
}

#[no_mangle]
pub extern "C" fn coastland_buffer(index: u32) -> usize {
    COAST_LAND.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.out.as_mut_ptr() as usize,
            1 => s.land.as_mut_ptr() as usize,
            2 => s.distance.as_mut_ptr() as usize,
            3 => s.cos_lat.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn coastland_run(cell_km: f64) {
    COAST_LAND.with(|s| s.borrow_mut().run(cell_km));
}
