use std::cell::RefCell;

// 网格寻路：A* 与多源 Dijkstra，与 town-worker 的 astar/dijkstra 逐行对齐。
// 堆用平行数组 (key, f) 且比较与 JS 完全一致（push 等值不交换、pop 取较小子节点、
// 等值停），保证平局时选路与 JS 版一致。g 存 f32（读回时按 f64 参与运算），
// 与 JS 的 Float32Array 存储一致；A* 的 ng 不预舍入，Dijkstra 的 ng 先舍入成 f32 再比较。

#[derive(Default)]
struct PathWorkspace {
    cost: Vec<f32>,
    g: Vec<f32>,
    from: Vec<i32>,
    closed: Vec<u8>,
    path: Vec<i32>,
    sources: Vec<i32>,
    heap_keys: Vec<i32>,
    heap_vals: Vec<f64>,
}

const DI: [i32; 8] = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ: [i32; 8] = [0, 0, 1, -1, 1, -1, 1, -1];
const DIAG: f64 = 1.41421356;

impl PathWorkspace {
    fn prepare(&mut self, n: usize, source_count: usize) -> bool {
        let Some(cells) = n.checked_mul(n) else {
            return false;
        };
        if n == 0 || cells > isize::MAX as usize / 4 || source_count > isize::MAX as usize / 4 {
            return false;
        }
        self.cost.resize(cells, 0.0);
        self.g.resize(cells, f32::INFINITY);
        self.from.resize(cells, -1);
        self.closed.resize(cells, 0);
        self.path.resize(cells, 0);
        self.sources.resize(source_count, 0);
        true
    }

    fn push(&mut self, key: i32, val: f64) {
        self.heap_keys.push(key);
        self.heap_vals.push(val);
        let mut c = self.heap_keys.len() - 1;
        while c > 0 {
            let p = (c - 1) / 2;
            if self.heap_vals[p] <= self.heap_vals[c] {
                break;
            }
            self.heap_keys.swap(p, c);
            self.heap_vals.swap(p, c);
            c = p;
        }
    }

    fn pop(&mut self) -> i32 {
        let top = self.heap_keys[0];
        let lk = *self.heap_keys.last().unwrap();
        let lf = *self.heap_vals.last().unwrap();
        self.heap_keys.pop();
        self.heap_vals.pop();
        if !self.heap_keys.is_empty() {
            self.heap_keys[0] = lk;
            self.heap_vals[0] = lf;
            let mut c = 0usize;
            loop {
                let l = c * 2 + 1;
                let r = l + 1;
                let mut m = c;
                if l < self.heap_keys.len() && self.heap_vals[l] < self.heap_vals[m] {
                    m = l;
                }
                if r < self.heap_keys.len() && self.heap_vals[r] < self.heap_vals[m] {
                    m = r;
                }
                if m == c {
                    break;
                }
                self.heap_keys.swap(m, c);
                self.heap_vals.swap(m, c);
                c = m;
            }
        }
        top
    }

    fn astar(&mut self, n: i32, start: i32, goal: i32, h_scale: f64, max_expand: u32) -> i32 {
        if n <= 0 {
            return 0;
        }
        let Some(cells) = (n as usize).checked_mul(n as usize) else {
            return 0;
        };
        if cells == 0 || cells > self.cost.len() {
            return 0;
        }
        if start < 0 || goal < 0 || start as usize >= cells || goal as usize >= cells {
            return 0;
        }
        if !self.cost[start as usize].is_finite() || !self.cost[goal as usize].is_finite() {
            return 0;
        }
        self.g.fill(f32::INFINITY);
        self.from.fill(-1);
        self.closed.fill(0);
        self.heap_keys.clear();
        self.heap_vals.clear();
        let (gi, gj) = (goal % n, goal / n);
        let h = |k: i32| -> f64 {
            let (i, j) = (k % n, k / n);
            let (dx, dy) = ((i - gi).abs() as f64, (j - gj).abs() as f64);
            (dx.max(dy) + 0.41421356 * dx.min(dy)) * h_scale
        };
        self.g[start as usize] = 0.0;
        self.push(start, h(start));
        let mut expanded = 0u32;
        while !self.heap_keys.is_empty() {
            let k = self.pop();
            let ku = k as usize;
            if self.closed[ku] != 0 {
                continue;
            }
            self.closed[ku] = 1;
            if k == goal {
                break;
            }
            expanded += 1;
            if expanded > max_expand {
                return 0;
            }
            let (i, j) = (k % n, k / n);
            for d in 0..8usize {
                let (ii, jj) = (i + DI[d], j + DJ[d]);
                if ii < 0 || jj < 0 || ii >= n || jj >= n {
                    continue;
                }
                let q = (jj * n + ii) as usize;
                if self.closed[q] != 0 {
                    continue;
                }
                let cq = self.cost[q] as f64;
                if !cq.is_finite() {
                    continue;
                }
                if d >= 4
                    && (!self.cost[(j * n + ii) as usize].is_finite()
                        || !self.cost[(jj * n + i) as usize].is_finite())
                {
                    continue;
                }
                let step = if d >= 4 { DIAG } else { 1.0 };
                let ng = self.g[ku] as f64 + step * (self.cost[ku] as f64 + cq) * 0.5;
                if ng < self.g[q] as f64 {
                    self.g[q] = ng as f32;
                    self.from[q] = k;
                    self.push(q as i32, ng + h(q as i32));
                }
            }
        }
        if self.from[goal as usize] < 0 && goal != start {
            return 0;
        }
        let mut len = 0usize;
        let mut k = goal;
        loop {
            if len >= self.path.len() {
                return 0;
            }
            self.path[len] = k;
            len += 1;
            if k == start {
                break;
            }
            k = self.from[k as usize];
            if k < 0 {
                return 0;
            }
        }
        self.path[..len].reverse();
        len as i32
    }

    fn dijkstra(&mut self, n: i32, source_count: usize) {
        if n <= 0 {
            return;
        }
        let Some(cells) = (n as usize).checked_mul(n as usize) else {
            return;
        };
        if cells == 0 || cells > self.cost.len() {
            return;
        }
        self.g.fill(f32::INFINITY);
        self.heap_keys.clear();
        self.heap_vals.clear();
        let count = source_count.min(self.sources.len());
        let sources: Vec<i32> = self.sources[..count].to_vec();
        for s in sources {
            if s >= 0 && (s as usize) < cells && self.cost[s as usize].is_finite() {
                self.g[s as usize] = 0.0;
                self.push(s, 0.0);
            }
        }
        while !self.heap_keys.is_empty() {
            let f = self.heap_vals[0];
            let k = self.pop();
            let ku = k as usize;
            if f > self.g[ku] as f64 {
                continue;
            }
            let (i, j) = (k % n, k / n);
            for d in 0..8usize {
                let (ii, jj) = (i + DI[d], j + DJ[d]);
                if ii < 0 || jj < 0 || ii >= n || jj >= n {
                    continue;
                }
                let q = (jj * n + ii) as usize;
                let cq = self.cost[q] as f64;
                if !cq.is_finite() {
                    continue;
                }
                if d >= 4
                    && (!self.cost[(j * n + ii) as usize].is_finite()
                        || !self.cost[(jj * n + i) as usize].is_finite())
                {
                    continue;
                }
                let step = if d >= 4 { DIAG } else { 1.0 };
                let ng = (self.g[ku] as f64 + step * (self.cost[ku] as f64 + cq) * 0.5) as f32;
                if ng < self.g[q] {
                    self.g[q] = ng;
                    self.push(q as i32, ng as f64);
                }
            }
        }
    }
}

thread_local! {
    static PATH: RefCell<PathWorkspace> = RefCell::new(PathWorkspace::default());
}

#[no_mangle]
pub extern "C" fn path_prepare(n: u32, source_count: u32) -> u32 {
    PATH.with(|p| u32::from(p.borrow_mut().prepare(n as usize, source_count as usize)))
}

#[no_mangle]
pub extern "C" fn path_buffer(index: u32) -> usize {
    PATH.with(|p| {
        let mut p = p.borrow_mut();
        match index {
            0 => p.cost.as_mut_ptr() as usize,
            1 => p.g.as_mut_ptr() as usize,
            2 => p.from.as_mut_ptr() as usize,
            3 => p.closed.as_mut_ptr() as usize,
            4 => p.path.as_mut_ptr() as usize,
            5 => p.sources.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn path_astar(n: u32, start: i32, goal: i32, h_scale: f64, max_expand: u32) -> i32 {
    PATH.with(|p| p.borrow_mut().astar(n as i32, start, goal, h_scale, max_expand))
}

#[no_mangle]
pub extern "C" fn path_dijkstra(n: u32, source_count: u32) {
    PATH.with(|p| {
        p.borrow_mut().dijkstra(n as i32, source_count as usize);
    });
}
