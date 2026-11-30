use std::cell::RefCell;

const CAP: f32 = 12.0;
const EPSILON: f64 = 1e-5;

#[derive(Default)]
struct CoastField {
    width: usize,
    height: usize,
    terrain: Vec<f32>,
    strength: Vec<u8>,
    precise: Vec<u8>,
    distance: Vec<f32>,
    hard: Vec<u8>,
}

impl CoastField {
    fn prepare(&mut self, width: usize, height: usize, flags: u32) -> bool {
        let Some(cells) = width.checked_mul(height) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }
        self.width = width;
        self.height = height;
        self.terrain.resize(cells, 0.0);
        self.strength.resize(if flags & 1 != 0 { cells } else { 0 }, 0);
        self.precise.resize(if flags & 2 != 0 { cells } else { 0 }, 0);
        self.distance.resize(cells, CAP);
        self.hard.resize(cells, 0);
        true
    }

    fn run(&mut self) {
        let width = self.width;
        let height = self.height;
        self.distance.fill(CAP);
        self.hard.fill(0);

        for y in 0..height {
            let row = y * width;
            for x in 0..width {
                let i = row + x;
                let west = row + if x == 0 { width - 1 } else { x - 1 };
                let east = row + if x + 1 == width { 0 } else { x + 1 };
                let neighbors = [
                    Some(east),
                    Some(west),
                    if y > 0 { Some(i - width) } else { None },
                    if y + 1 < height { Some(i + width) } else { None },
                ];
                let land = self.terrain[i] > 0.0;
                for j in neighbors.into_iter().flatten() {
                    if (self.terrain[j] > 0.0) == land {
                        continue;
                    }
                    self.distance[i] = 0.5;
                    let authored_edge = !self.strength.is_empty()
                        && (self.strength[i] == 0 || self.strength[j] == 0);
                    let fine_edge = !self.precise.is_empty()
                        && (partial_edge(self.precise[i]) || partial_edge(self.precise[j]));
                    if authored_edge || fine_edge {
                        self.hard[i] = 1;
                    }
                }
            }
        }

        for _ in 0..2 {
            for y in 0..height {
                let row = y * width;
                for x in 0..width {
                    let i = row + x;
                    let west = if x == 0 { width - 1 } else { x - 1 };
                    let east = if x + 1 == width { 0 } else { x + 1 };
                    self.relax(i, row + west, 1.0);
                    if y > 0 {
                        let above = row - width;
                        self.relax(i, above + x, 1.0);
                        self.relax(i, above + west, 1.414);
                        self.relax(i, above + east, 1.414);
                    }
                }
            }
            for y in (0..height).rev() {
                let row = y * width;
                for x in (0..width).rev() {
                    let i = row + x;
                    let west = if x == 0 { width - 1 } else { x - 1 };
                    let east = if x + 1 == width { 0 } else { x + 1 };
                    self.relax(i, row + east, 1.0);
                    if y + 1 < height {
                        let below = row + width;
                        self.relax(i, below + x, 1.0);
                        self.relax(i, below + west, 1.414);
                        self.relax(i, below + east, 1.414);
                    }
                }
            }
        }
        for (distance, elevation) in self.distance.iter_mut().zip(&self.terrain) {
            if !(*elevation > 0.0) {
                *distance = -*distance;
            }
        }
    }

    #[inline]
    fn relax(&mut self, i: usize, j: usize, step: f64) {
        // Match Number addition followed by assignment to the Float32Array.
        let candidate = f64::from(self.distance[j]) + step;
        let current = f64::from(self.distance[i]);
        if candidate < current - EPSILON {
            self.distance[i] = candidate as f32;
            self.hard[i] = self.hard[j];
        } else if (candidate - current).abs() < EPSILON && self.hard[j] != 0 {
            self.hard[i] = 1;
        }
    }
}

fn partial_edge(value: u8) -> bool {
    matches!(value & 3, 1 | 2)
}

thread_local! {
    static COAST: RefCell<CoastField> = RefCell::new(CoastField::default());
}

#[no_mangle]
pub extern "C" fn coast_prepare(width: u32, height: u32, flags: u32) -> u32 {
    COAST.with(|coast| u32::from(coast.borrow_mut().prepare(width as usize, height as usize, flags)))
}

#[no_mangle]
pub extern "C" fn coast_buffer(index: u32) -> usize {
    COAST.with(|coast| {
        let mut coast = coast.borrow_mut();
        match index {
            0 => coast.terrain.as_mut_ptr() as usize,
            1 => coast.strength.as_mut_ptr() as usize,
            2 => coast.precise.as_mut_ptr() as usize,
            3 => coast.distance.as_mut_ptr() as usize,
            4 => coast.hard.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn coast_run() {
    COAST.with(|coast| coast.borrow_mut().run());
}
