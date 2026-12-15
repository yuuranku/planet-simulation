use std::cell::RefCell;

// 两遍倒角距离（climate.js chamfer 的镜像）：源格为 0、其余 1e9，正反两遍共两轮 Gauss-Seidel
// 传播（x 环绕），行距 dx 与对角 dg 由 JS 按行预算（hypot 留 JS）传入，格点只有加法与比较，逐位一致。
// 注意 JS 每行只用本行 dx/dg，即使邻居在相邻行也是如此，这里照抄。

#[derive(Default)]
struct Chamfer {
    w: usize,
    h: usize,
    cell_km: f64,
    mask: Vec<u8>,
    out: Vec<f32>,
    dx_row: Vec<f64>,
    dg_row: Vec<f64>,
}

impl Chamfer {
    fn prepare(&mut self, w: usize, h: usize) -> bool {
        let Some(cells) = w.checked_mul(h) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.w = w;
        self.h = h;
        self.mask.resize(cells, 0);
        self.out.resize(cells, 0.0);
        self.dx_row.resize(h, 0.0);
        self.dg_row.resize(h, 0.0);
        true
    }

    fn run(&mut self) {
        let (w, h) = (self.w, self.h);
        if w == 0 || h == 0 {
            return;
        }
        let cell_km = self.cell_km;
        for i in 0..self.out.len() {
            self.out[i] = if self.mask[i] != 0 { 0.0 } else { 1e9 };
        }
        for _rep in 0..2 {
            for y in 0..h {
                let dx = self.dx_row[y];
                let dg = self.dg_row[y];
                for x in 0..w {
                    let i = y * w + x;
                    let mut v = self.out[i] as f64;
                    let l = y * w + (x + w - 1) % w;
                    let t = self.out[l] as f64 + dx;
                    if t < v {
                        v = t;
                    }
                    if y > 0 {
                        let u = i - w;
                        let t = self.out[u] as f64 + cell_km;
                        if t < v {
                            v = t;
                        }
                        let ul = (y - 1) * w + (x + w - 1) % w;
                        let ur = (y - 1) * w + (x + 1) % w;
                        let t = self.out[ul] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                        let t = self.out[ur] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                    }
                    self.out[i] = v as f32;
                }
            }
            for y in (0..h).rev() {
                let dx = self.dx_row[y];
                let dg = self.dg_row[y];
                for x in (0..w).rev() {
                    let i = y * w + x;
                    let mut v = self.out[i] as f64;
                    let r = y * w + (x + 1) % w;
                    let t = self.out[r] as f64 + dx;
                    if t < v {
                        v = t;
                    }
                    if y < h - 1 {
                        let u = i + w;
                        let t = self.out[u] as f64 + cell_km;
                        if t < v {
                            v = t;
                        }
                        let dl = (y + 1) * w + (x + w - 1) % w;
                        let dr = (y + 1) * w + (x + 1) % w;
                        let t = self.out[dl] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                        let t = self.out[dr] as f64 + dg;
                        if t < v {
                            v = t;
                        }
                    }
                    self.out[i] = v as f32;
                }
            }
        }
    }
}

thread_local! {
    static CHAMFER: RefCell<Chamfer> = RefCell::new(Chamfer::default());
}

/// slot 0=源掩码(u8) 1=输出距离(f32) 2=dxRow(f64,H) 3=dgRow(f64,H)
#[no_mangle]
pub extern "C" fn chamfer_prepare(width: u32, height: u32, cell_km: f64) -> u32 {
    CHAMFER.with(|s| {
        let mut s = s.borrow_mut();
        if s.prepare(width as usize, height as usize) {
            s.cell_km = cell_km;
            1
        } else {
            0
        }
    })
}

#[no_mangle]
pub extern "C" fn chamfer_buffer(index: u32) -> usize {
    CHAMFER.with(|s| {
        let mut s = s.borrow_mut();
        match index {
            0 => s.mask.as_mut_ptr() as usize,
            1 => s.out.as_mut_ptr() as usize,
            2 => s.dx_row.as_mut_ptr() as usize,
            3 => s.dg_row.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn chamfer_run() {
    CHAMFER.with(|s| s.borrow_mut().run());
}
