use std::cell::RefCell;

mod adv;
mod cadv;
mod chamfer;
mod circ;
mod coast;
mod coastland;
mod cost;
mod dt;
mod erode;
mod evap;
mod itcz;
mod mexp;
mod ocean;
mod onshore;
mod swater;
mod tfetch;
mod grid;
mod path;
mod precip;
mod press;
mod priority_flood;
mod prox;
mod sd;
mod temp;
mod wind;
mod windmarine;

#[derive(Default)]
struct TerrainAnalysis {
    width: usize,
    terrain: Vec<f32>,
    fine_lakes: Vec<u8>,
    water: Vec<u8>,
    lake: Vec<u8>,
    comp: Vec<i32>,
    land_comp: Vec<i32>,
    stack: Vec<usize>,
    // Ocean ID, land cells, lake cells, land component count.
    stats: [u32; 4],
}

impl TerrainAnalysis {
    fn prepare(&mut self, width: usize, height: usize, has_fine_lakes: bool) -> bool {
        let Some(cells) = width.checked_mul(height) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 4 {
            return false;
        }

        self.width = width;
        self.terrain.resize(cells, 0.0);
        let fine_cells = if has_fine_lakes { cells * 4 } else { 0 };
        self.fine_lakes.resize(fine_cells, 0);
        self.water.resize(cells, 0);
        self.lake.resize(cells, 0);
        self.comp.resize(cells, 0);
        self.land_comp.resize(cells, 0);
        self.stack.clear();
        self.stack.reserve_exact(cells);
        true
    }

    fn run(&mut self) {
        let has_fine_lakes = !self.fine_lakes.is_empty();
        if has_fine_lakes {
            let fine_stride = self.width * 2;
            let rows = self.lake.chunks_exact_mut(self.width);
            for (row, fine_rows) in rows.zip(self.fine_lakes.chunks_exact(fine_stride * 2)) {
                let (top, bottom) = fine_rows.split_at(fine_stride);
                let samples = top.chunks_exact(2).zip(bottom.chunks_exact(2));
                for (lake, (top, bottom)) in row.iter_mut().zip(samples) {
                    let count = u8::from(top[0] != 0)
                        + u8::from(top[1] != 0)
                        + u8::from(bottom[0] != 0)
                        + u8::from(bottom[1] != 0);
                    *lake = u8::from(count >= 2);
                }
            }
        } else {
            self.lake.fill(0);
        }

        let mut land_cells = 0;
        for ((water, elevation), lake) in self.water.iter_mut().zip(&self.terrain).zip(&self.lake) {
            *water = u8::from(*elevation <= 0.0 || *lake != 0);
            land_cells += u32::from(*water == 0);
        }

        let grid = Grid {
            width: self.width,
            water: &self.water,
        };
        let (_, ocean) = grid.components::<false>(&self.lake, &mut self.comp, &mut self.stack);
        let (land_components, _) =
            grid.components::<true>(&self.lake, &mut self.land_comp, &mut self.stack);
        if !has_fine_lakes {
            for (lake, component) in self.lake.iter_mut().zip(&self.comp) {
                *lake = u8::from(*component != 0 && *component != ocean);
            }
        }
        let lake_cells = self.lake.iter().map(|&cell| u32::from(cell)).sum();
        self.stats = [ocean as u32, land_cells, lake_cells, land_components as u32];
    }
}

struct Grid<'a> {
    width: usize,
    water: &'a [u8],
}

impl Grid<'_> {
    fn components<const LAND: bool>(
        &self,
        lakes: &[u8],
        labels: &mut [i32],
        stack: &mut Vec<usize>,
    ) -> (i32, i32) {
        let target = u8::from(!LAND);
        let mut components = 0;
        let mut largest = 0;
        let mut largest_size = 0;
        labels.fill(0);

        // Row-major seeds preserve the IDs and first-component tie break.
        for seed in 0..self.water.len() {
            if self.water[seed] != target || labels[seed] != 0 {
                continue;
            }
            components += 1;
            labels[seed] = components;
            stack.push(seed);
            let mut size = 0;

            while let Some(cell) = stack.pop() {
                if !LAND {
                    // A cell painted as a lake contributes no weight to the ocean choice.
                    size += usize::from(lakes[cell] == 0);
                }

                let x = cell % self.width;
                let east = if x + 1 == self.width {
                    cell - x
                } else {
                    cell + 1
                };
                let west = if x == 0 {
                    cell + self.width - 1
                } else {
                    cell - 1
                };
                let mut visit = |neighbor| {
                    if self.water[neighbor] == target && labels[neighbor] == 0 {
                        labels[neighbor] = components;
                        stack.push(neighbor);
                    }
                };
                visit(east);
                visit(west);
                if cell + self.width < self.water.len() {
                    visit(cell + self.width);
                    if LAND {
                        visit(east + self.width);
                        visit(west + self.width);
                    }
                }
                if cell >= self.width {
                    visit(cell - self.width);
                    if LAND {
                        visit(east - self.width);
                        visit(west - self.width);
                    }
                }
            }

            if size > largest_size {
                largest_size = size;
                largest = components;
            }
        }

        (components, largest)
    }
}

thread_local! {
    static ANALYSIS: RefCell<TerrainAnalysis> = RefCell::new(TerrainAnalysis::default());
}

// Host views point into these buffers until the next prepare call. The host copies
// results out before sending them across the Worker boundary.
#[no_mangle]
pub extern "C" fn terrain_prepare(width: u32, height: u32, has_fine_lakes: u32) -> u32 {
    ANALYSIS.with(|analysis| {
        u32::from(analysis.borrow_mut().prepare(
            width as usize,
            height as usize,
            has_fine_lakes != 0,
        ))
    })
}

#[no_mangle]
pub extern "C" fn terrain_buffer(index: u32) -> usize {
    ANALYSIS.with(|analysis| {
        let mut analysis = analysis.borrow_mut();
        match index {
            0 => analysis.terrain.as_mut_ptr() as usize,
            1 => analysis.fine_lakes.as_mut_ptr() as usize,
            2 => analysis.water.as_mut_ptr() as usize,
            3 => analysis.lake.as_mut_ptr() as usize,
            4 => analysis.comp.as_mut_ptr() as usize,
            5 => analysis.land_comp.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn terrain_analyze() -> usize {
    ANALYSIS.with(|analysis| {
        let mut analysis = analysis.borrow_mut();
        analysis.run();
        analysis.stats.as_ptr() as usize
    })
}
