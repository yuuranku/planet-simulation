use std::cell::RefCell;

const OUTSIDE_GRID: usize = usize::MAX;

#[derive(Clone, Copy)]
struct Entry {
    index: usize,
    level: f32,
}

#[derive(Default)]
struct PriorityFlood {
    width: usize,
    elevation: Vec<f32>,
    ocean: Vec<u8>,
    outlets: Vec<f32>,
    outlet_levels: Vec<f32>,
    outlet_mask: Vec<u8>,
    filled: Vec<f32>,
    from: Vec<i32>,
    order: Vec<i32>,
    visited: Vec<u8>,
    heap: Vec<Entry>,
}

impl PriorityFlood {
    fn prepare(&mut self, width: usize, height: usize, track: bool) -> bool {
        let Some(cells) = width.checked_mul(height) else {
            return false;
        };
        if cells == 0 || cells > isize::MAX as usize / 8 {
            return false;
        }
        self.width = width;
        self.elevation.resize(cells, 0.0);
        self.ocean.resize(cells, 0);
        self.outlets.resize(cells, f32::NAN);
        self.outlets.fill(f32::NAN);
        self.outlet_levels.resize(cells, 0.0);
        self.outlet_mask.resize(cells, 0);
        self.outlet_mask.fill(0);
        self.filled.resize(cells, 0.0);
        self.filled.fill(0.0);
        self.visited.resize(cells, 0);
        self.visited.fill(0);

        let tracked_cells = if track { cells } else { 0 };
        self.from.resize(tracked_cells, -1);
        self.from.fill(-1);
        self.order.resize(tracked_cells, 0);
        self.heap.clear();
        self.heap.reserve(cells.min(1 << 18));
        true
    }

    fn run(&mut self, drawn_shore: bool) -> usize {
        self.run_inner(drawn_shore, false)
    }

    fn run_inner(&mut self, drawn_shore: bool, masked: bool) -> usize {
        if self.width == 0 || self.elevation.is_empty() {
            return 0;
        }
        self.visited.fill(0);
        self.filled.fill(0.0);
        if !self.from.is_empty() {
            self.from.fill(-1);
        }
        self.heap.clear();
        let grid = Grid {
            width: self.width,
            cells: self.elevation.len(),
        };
        let tracked = !self.from.is_empty();
        for index in 0..self.elevation.len() {
            // Masked 模式：出口由 JS 按业务规则算成 levels+mask 两块数组整表传来，
            // 种子判定与堆入在本内核里做（原 JS 逐格回调写 WASM 内存的那圈到此为止）。
            // 极行格子例外保留：掩码为 0 也以自身高程为种子。
            let level = if masked {
                if self.outlet_mask[index] == 0 && !grid.is_pole(index) {
                    continue;
                }
                if self.outlet_mask[index] != 0 {
                    self.outlet_levels[index]
                } else {
                    self.elevation[index]
                }
            } else {
                let outlet = self.outlets[index];
                if outlet.is_nan() && !grid.is_pole(index) {
                    continue;
                }
                if outlet.is_nan() {
                    self.elevation[index]
                } else {
                    outlet
                }
            };
            self.filled[index] = level;
            self.visited[index] = 1;
            if self.ocean[index] == 0
                || grid
                    .neighbors(index)
                    .into_iter()
                    .any(|next| next != OUTSIDE_GRID && self.ocean[next] == 0)
            {
                push(&mut self.heap, Entry { index, level });
            }
        }

        let mut count = 0;
        while let Some(index) = pop(&mut self.heap) {
            if tracked {
                self.order[count] = index as i32;
                count += 1;
            }
            let level = self.filled[index];
            let neighbors = grid.neighbors(index);
            let elevation = self.elevation[index];
            for (direction, &next) in neighbors.iter().enumerate() {
                if next == OUTSIDE_GRID || self.visited[next] != 0 {
                    continue;
                }
                let next_elevation = self.elevation[next];
                // Paint tools join wet cells by their edges. A dry saddle
                // between diagonally touching wet cells must still be filled.
                if drawn_shore
                    && direction % 2 == 1
                    && elevation <= 0.0
                    && next_elevation <= 0.0
                    && (self.ocean[index] == 0 || self.ocean[next] == 0)
                    && self.elevation[neighbors[direction - 1]] > 0.0
                    && self.elevation[neighbors[(direction + 1) % 8]] > 0.0
                {
                    continue;
                }
                let next_level = max_height(next_elevation, level);
                self.visited[next] = 1;
                self.filled[next] = next_level;
                if tracked {
                    self.from[next] = index as i32;
                }
                push(
                    &mut self.heap,
                    Entry {
                        index: next,
                        level: next_level,
                    },
                );
            }
        }
        count
    }
}

struct Grid {
    width: usize,
    cells: usize,
}

impl Grid {
    fn is_pole(&self, index: usize) -> bool {
        index < self.width || index >= self.cells - self.width
    }

    fn neighbors(&self, index: usize) -> [usize; 8] {
        let x = index % self.width;
        let west = if x == 0 {
            index + self.width - 1
        } else {
            index - 1
        };
        let east = if x + 1 == self.width {
            index - x
        } else {
            index + 1
        };
        let mut cells = [
            east,
            OUTSIDE_GRID,
            OUTSIDE_GRID,
            OUTSIDE_GRID,
            west,
            OUTSIDE_GRID,
            OUTSIDE_GRID,
            OUTSIDE_GRID,
        ];
        if index < self.cells - self.width {
            cells[1] = east + self.width;
            cells[2] = index + self.width;
            cells[3] = west + self.width;
        }
        if index >= self.width {
            cells[5] = west - self.width;
            cells[6] = index - self.width;
            cells[7] = east - self.width;
        }
        cells
    }
}

fn max_height(a: f32, b: f32) -> f32 {
    if a > b {
        a
    } else if a < b {
        b
    } else if a == b {
        f32::from_bits(a.to_bits() & b.to_bits())
    } else {
        f32::NAN
    }
}

// Both comparison tie rules are significant because the chosen predecessor
// determines later runoff accumulation. Keep equal neighbors in traversal order.
fn push(heap: &mut Vec<Entry>, entry: Entry) {
    let mut index = heap.len();
    heap.push(entry);
    while index > 0 {
        let parent = (index - 1) / 2;
        if heap[parent].level <= entry.level {
            break;
        }
        heap[index] = heap[parent];
        index = parent;
    }
    heap[index] = entry;
}

fn pop(heap: &mut Vec<Entry>) -> Option<usize> {
    let first = heap.first()?.index;
    let last = heap.pop().unwrap();
    if !heap.is_empty() {
        let mut index = 0;
        loop {
            let mut child = index * 2 + 1;
            if child >= heap.len() {
                break;
            }
            if child + 1 < heap.len() && heap[child + 1].level < heap[child].level {
                child += 1;
            }
            if heap[child].level >= last.level {
                break;
            }
            heap[index] = heap[child];
            index = child;
        }
        heap[index] = last;
    }
    Some(first)
}

thread_local! {
    static FLOOD: RefCell<PriorityFlood> = RefCell::new(PriorityFlood::default());
}

#[no_mangle]
pub extern "C" fn flood_prepare(width: u32, height: u32, track: u32) -> u32 {
    FLOOD.with(|flood| {
        u32::from(
            flood
                .borrow_mut()
                .prepare(width as usize, height as usize, track != 0),
        )
    })
}

#[no_mangle]
pub extern "C" fn flood_buffer(slot: u32) -> usize {
    FLOOD.with(|flood| {
        let mut flood = flood.borrow_mut();
        match slot {
            0 => flood.elevation.as_mut_ptr() as usize,
            1 => flood.ocean.as_mut_ptr() as usize,
            2 => flood.outlets.as_mut_ptr() as usize,
            3 => flood.filled.as_mut_ptr() as usize,
            4 => flood.from.as_mut_ptr() as usize,
            5 => flood.order.as_mut_ptr() as usize,
            // 6/7 为掩码版出口（levels+mask），只增不改既有槽位编号。
            6 => flood.outlet_levels.as_mut_ptr() as usize,
            7 => flood.outlet_mask.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn flood_run(drawn_shore: u32) -> usize {
    FLOOD.with(|flood| flood.borrow_mut().run(drawn_shore != 0))
}

#[no_mangle]
pub extern "C" fn flood_run_masked(drawn_shore: u32) -> usize {
    FLOOD.with(|flood| flood.borrow_mut().run_inner(drawn_shore != 0, true))
}
