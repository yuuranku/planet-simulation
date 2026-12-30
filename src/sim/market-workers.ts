/** 同一期的地区先各自分配，再按既定路线顺序调运。每个后台线程独占一个小批次。 */
interface MarketUse {
    index: number;
    i: number;
    j: number;
    weight: number;
    limit: number | undefined;
}
interface MarketFormula {
    localUses: MarketUse[];
    versatile: MarketUse[];
    substitutes: MarketUse[][];
    goods: { uses: MarketUse[] }[];
    useCount: number;
}
interface MarketRow {
    free: Float64Array;
    missing: Float64Array;
    localUse: Float64Array;
}
interface ProductionInput {
    summary: GeoRegionSummary;
    seed: number;
    species: readonly ResourceSpecies[] | undefined;
    goods: ProductionTable['goods'];
    fresh: readonly ResourceItem[];
    time: ResourceTiming;
    population: Float64Array;
    stages: ArrayLike<number>;
    farmBonus: ArrayLike<number> | undefined;
}
declare var MarketWorkers: {
    withPool(build: string, width: number, generate: () => void | Promise<void>): void | Promise<void>;
    run<T>(
        items: readonly ResourceItem[],
        formula: MarketFormula,
        population: ArrayLike<number>,
        prepare: (region: number, row: MarketRow) => T,
        consume: (region: number, stock: T) => void,
        regions?: readonly number[]
    ): boolean;
    workerCount(width: number): number;
    available(size: number): boolean;
    produce(input: ProductionInput): (() => Float64Array[] | undefined) | undefined;
};
(function (G: typeof globalThis) {
    'use strict';
    const name = 'regional-markets';
    const batchSize = 96;
    const batchTimeoutMs = 3000;
    const startTimeoutMs = 5000;
    interface Sheet {
        signal: Int32Array;
        done: Int32Array;
        regions: Int32Array;
        values: Float64Array;
        formula: MarketFormula;
    }
    interface Lane {
        worker: Worker;
        sheet: Sheet;
        rows: MarketRow[];
    }
    function rowsOf({ values, formula }: Pick<Sheet, 'values' | 'formula'>): MarketRow[] {
        const goods = formula.goods.length,
            needs = formula.substitutes.length;
        const stride = goods + needs + formula.useCount;
        return Array.from({ length: stride ? values.length / stride : 0 }, (_, i) => {
            const first = i * stride,
                supply = first + goods,
                demand = supply + needs;
            return {
                free: values.subarray(first, supply),
                missing: values.subarray(supply, demand),
                localUse: values.subarray(demand, first + stride)
            };
        });
    }

    function isSheet(value: unknown): value is Sheet {
        if (
            !value ||
            typeof value !== 'object' ||
            !('signal' in value) ||
            !(value.signal instanceof Int32Array) ||
            !('done' in value) ||
            !(value.done instanceof Int32Array) ||
            !('regions' in value) ||
            !(value.regions instanceof Int32Array) ||
            !('values' in value) ||
            !(value.values instanceof Float64Array) ||
            !('formula' in value)
        )
            return false;
        const plan = value.formula;
        return (
            !!plan &&
            typeof plan === 'object' &&
            'goods' in plan &&
            Array.isArray(plan.goods) &&
            'localUses' in plan &&
            Array.isArray(plan.localUses) &&
            'versatile' in plan &&
            Array.isArray(plan.versatile) &&
            'substitutes' in plan &&
            Array.isArray(plan.substitutes) &&
            'useCount' in plan &&
            Number.isInteger(plan.useCount)
        );
    }

    interface ProductionJob {
        table: ProductionTable;
        lane: number;
        count: number;
        signal: Int32Array;
    }
    function isProductionJob(data: unknown): data is ProductionJob {
        return (
            !!data &&
            typeof data === 'object' &&
            'table' in data &&
            !!data.table &&
            typeof data.table === 'object' &&
            'output' in data.table &&
            data.table.output instanceof Float64Array &&
            'signal' in data &&
            data.signal instanceof Int32Array &&
            'lane' in data &&
            typeof data.lane === 'number' &&
            'count' in data &&
            typeof data.count === 'number'
        );
    }
    // 与主推演线程使用同一套生产和分配算法，不载入世界或随机数流。
    if (typeof document === 'undefined' && 'name' in G && G.name === name) {
        const scope = G as typeof G & { importScripts(url: string): void };
        scope.importScripts('human-rules.js' + G.location.search);
        scope.importScripts('geology.js' + G.location.search);
        scope.importScripts('resource-rules.js' + G.location.search);
        scope.importScripts('resource-balance.js' + G.location.search);
        let produce: ((year: number) => void) | undefined;
        let productionSignal: Int32Array | null = null;
        let run: ((size: number) => void) | null = null;
        let activeSignal: Int32Array | null = null;
        let activeDone: Int32Array | null = null;
        const notify = (sig: Int32Array | null, done: Int32Array | null, state: number) => {
            if (sig) {
                Atomics.store(sig, 0, state);
                if (!done) Atomics.notify(sig, 0);
            }
            if (done) {
                Atomics.add(done, 0, 1);
                Atomics.notify(done, 0, 1);
            }
        };
        G.onmessage = ({ data }: MessageEvent<unknown>) => {
            if (typeof data === 'number') {
                if (!run) {
                    notify(activeSignal, activeDone, -1);
                    return;
                }
                run(data);
                return;
            }
            if (isProductionJob(data)) {
                productionSignal = data.signal;
                produce = undefined;
                try {
                    produce = G.ResourceBalance.productionSolver(data.table, data.lane, data.count);
                } catch (error) {
                    notify(productionSignal, null, -1);
                    throw error;
                }
                return;
            }
            if (data && typeof data === 'object' && 'year' in data && typeof data.year === 'number') {
                try {
                    if (!produce) throw Error('未收到地区产量表');
                    produce(data.year);
                    notify(productionSignal, null, 1);
                } catch (error) {
                    notify(productionSignal, null, -1);
                    throw error;
                }
                return;
            }
            if (!isSheet(data)) {
                notify(activeSignal, activeDone, -1);
                throw Error('地区分配表格式错误');
            }
            const { signal, done, formula } = data;
            activeSignal = signal;
            activeDone = done;
            run = null;
            try {
                const solve = G.ResourceBalance.localSolver(formula);
                const rows = rowsOf(data);
                const { regions } = data;
                run = (size) => {
                    try {
                        for (let i = 0; i < size; i++) solve(rows[regions[i]]);
                        notify(signal, done, 1);
                    } catch (error) {
                        notify(signal, done, -1);
                        throw error;
                    }
                };
            } catch (error) {
                notify(signal, done, -1);
                throw error;
            }
        };
        G.postMessage('ready');
        return;
    }

    // 浏览器要先交还事件循环才能启动子 Worker，不能在创建后立即阻塞等第一个批次。
    async function start(build: string, workers: Worker[]) {
        const worker = new Worker('market-workers.js?build=' + build, { name });
        workers.push(worker);
        return new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('分配线程启动超时')), startTimeoutMs);
            worker.onmessage = ({ data }: MessageEvent<unknown>) => {
                if (data !== 'ready') return;
                clearTimeout(timer);
                worker.onmessage = null;
                // 批次错误通过共享信号交回推演线程处理，不能再冒泡成整个世界生成失败。
                worker.onerror = (event) => event.preventDefault();
                // 退出 ready 的消息回调，浏览器才能继续向该线程投递首批数据。
                setTimeout(resolve, 0);
            };
            worker.onerror = (event) => {
                event.preventDefault();
                clearTimeout(timer);
                reject(Error(event.message));
            };
        });
    }
    // 按平台与硬件能力自适应决定子线程数：
    // - 非隔离/无 SharedArrayBuffer/无 Atomics.wait/低核/明确低内存(<=4GB) 一律平滑退回单线程；
    // - 移动端（大内存手机/平板）限制最多 2 线程，避免发热与杀后台；
    // - 辅助线程最多占一半逻辑处理器，至少为推演主线程和界面留出两个。桌面按图宽最多使用 5 个。
    function workerCount(width: number): number {
        if (
            typeof document !== 'undefined' ||
            !G.crossOriginIsolated ||
            typeof Worker !== 'function' ||
            typeof SharedArrayBuffer !== 'function' ||
            typeof Atomics !== 'object' ||
            typeof Atomics.wait !== 'function' ||
            typeof Atomics.notify !== 'function' ||
            typeof G.navigator === 'undefined' ||
            !(width >= 512)
        )
            return 0;
        const cores = Math.floor(G.navigator.hardwareConcurrency || 0);
        if (!Number.isFinite(cores) || cores < 4) return 0;
        const mem = (G.navigator as Navigator & { deviceMemory?: number }).deviceMemory;
        if (typeof mem === 'number' && Number.isFinite(mem) && mem <= 4) return 0;
        const ua = G.navigator.userAgent || '';
        const mobile = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua);
        const cap = mobile ? 2 : 5;
        const step = mobile ? 800 : 320;
        return Math.min(cap, Math.floor(cores / 2), Math.ceil(width / step));
    }
    const lanes: Lane[] = [];
    let sharedDone: Int32Array | null = null;
    let active: Worker[] = [];
    let catalog: readonly ResourceItem[] | undefined;
    let activePlan: MarketFormula | undefined;
    let production: ReturnType<typeof prepareProduction> | undefined;
    let poolToken = 0;
    function close(expectedToken?: number) {
        if (expectedToken !== undefined && expectedToken !== poolToken) return;
        for (const worker of active) worker.terminate();
        active = [];
        lanes.length = 0;
        sharedDone = null;
        catalog = undefined;
        activePlan = undefined;
        production = undefined;
    }
    function withPool(build: string, width: number, generate: () => void | Promise<void>) {
        const count = workerCount(width);
        if (count < 1) return generate();
        const myToken = ++poolToken;
        const workers: Worker[] = [];
        return Promise.all(Array.from({ length: count }, () => start(build, workers)))
            .catch((error: unknown) => {
                for (const worker of workers) worker.terminate();
                workers.length = 0;
                console.warn('未能启动地区分配线程', error);
            })
            .then(() => {
                if (myToken !== poolToken) {
                    for (const worker of workers) worker.terminate();
                    return generate();
                }
                if (active.length) close();
                active = workers;
                try {
                    return generate();
                } finally {
                    close(myToken);
                } // 生成后的快照异步写盘不再需要分配线程。
            });
    }
    function setup(items: readonly ResourceItem[], plan: MarketFormula, size: number) {
        lanes.length = 0;
        sharedDone = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
        const { localUses, versatile, substitutes, useCount } = plan;
        const goods = plan.goods.map(({ uses }) => ({ uses }));
        const formula = { localUses, versatile, substitutes, useCount, goods };
        const stride = goods.length + substitutes.length + useCount;
        // 每区独占一行。调运直接读取本轮余额，下一轮备货时才覆盖这些行。
        const values = sharedNumbers(size * stride);
        const rows = rowsOf({ values, formula });
        for (const worker of active) {
            const sheet: Sheet = {
                formula,
                signal: new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
                done: sharedDone,
                regions: new Int32Array(new SharedArrayBuffer(batchSize * Int32Array.BYTES_PER_ELEMENT)),
                values
            };
            lanes.push({ worker, sheet, rows });
            worker.postMessage(sheet);
        }
        catalog = items;
        activePlan = plan;
    }
    const nowMs = () =>
        typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    function unavailable(error: unknown) {
        close();
        console.warn('本次推演由主计算线程完成地区分配', error);
        return false;
    }
    const available = (size: number) => active.length > 0 && size >= batchSize * 3;
    const sharedNumbers = (size: number) =>
        new Float64Array(new SharedArrayBuffer(size * Float64Array.BYTES_PER_ELEMENT));
    // 表的生命周期与这次生成的线程池一致。固定条件只发一次，动态列逐期从世界账本复制。
    function prepareProduction({ summary, seed, species, goods, fresh, time, population }: ProductionInput) {
        const { stocks, water, land } = time;
        const sync: (() => void)[] = [];
        function mirror(read: () => Float64Array): Float64Array;
        function mirror(read: () => Float32Array): Float32Array;
        function mirror(read: () => Float64Array | Float32Array): Float32Array | Float64Array {
            const data = read();
            const buffer = new SharedArrayBuffer(data.byteLength);
            const column = data.BYTES_PER_ELEMENT === 8 ? new Float64Array(buffer) : new Float32Array(buffer);
            sync.push(() => column.set(read()));
            return column;
        }
        const supply: Record<string, ResourceYieldStock> = Object.create(null);
        if (stocks)
            for (const [id, stock] of Object.entries(stocks)) {
                supply[id] = {
                    remaining: mirror(() => stocks[id].remaining),
                    ...(stock.mineralRemaining && { mineralRemaining: mirror(() => stocks[id].mineralRemaining!) }),
                    ...(stock.realized && { realized: mirror(() => stocks[id].realized!) }),
                    ...(stock.bySource && {
                        bySource: stock.bySource.map((_, i) => mirror(() => stocks[id].bySource![i]))
                    })
                };
            }
        // 传播年份在整段历史中只读，所有线程共用一份。生产不需要矿床潜力和灾害频率表。
        const arrivals = new Map<string, Float64Array>();
        if (time.arrivals) for (const [id, years] of time.arrivals) {
            const shared = sharedNumbers(years.length);
            shared.set(years);
            arrivals.set(id, shared);
        }
        const { resPotential, shallowResShare, hazardFreq, hazardExposure, ...region } = summary;
        const size = population.length;
        const table: ProductionTable = {
            summary: region,
            seed,
            species: species ?? [],
            fresh,
            goods: goods.map(({ item, local, fresh }) => ({ item, local, fresh })),
            time: {
                year: time.year,
                stage: time.stage,
                ...(time.arrivals && { arrivals }),
                ...(stocks && { stocks: supply }),
                ...(water && { water: { drinkingFlow: mirror(() => water.drinkingFlow) } }),
                ...(land && { land: { paddy: mirror(() => land.paddy), rainfed: mirror(() => land.rainfed) } })
            },
            population: sharedNumbers(size),
            bonus: sharedNumbers(size),
            stages: sharedNumbers(size),
            output: sharedNumbers(size * goods.length)
        };
        const count = active.length + 1;
        const signals = active.map((worker, lane) => {
            const signal = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
            worker.postMessage({ table, lane, count, signal } satisfies ProductionJob);
            return signal;
        });
        const solve = G.ResourceBalance.productionSolver(table, active.length, count);
        const rows = Array.from({ length: size }, (_, r) =>
            table.output.subarray(r * goods.length, (r + 1) * goods.length)
        );
        return { table, rows, goods, species, summary, arrivals: time.arrivals, stocks, water, land, sync, signals, solve };
    }
    // 主线程计算一份，其余区块可与驻军和阶层并行。全部成功前不消费任何结果。
    function produce(input: ProductionInput) {
        const { summary, seed, species, goods, time, population, stages, farmBonus } = input;
        try {
            if (
                !production ||
                production.summary !== summary ||
                production.table.seed !== seed ||
                production.goods !== goods ||
                production.species !== species ||
                production.stocks !== time.stocks ||
                production.water !== time.water ||
                production.land !== time.land ||
                production.arrivals !== time.arrivals ||
                production.table.population.length !== population.length
            ) {
                production = prepareProduction(input);
            }
            const { table, signals, sync, rows, solve } = production;
            table.population.set(population);
            table.stages.set(stages);
            if (farmBonus?.length !== population.length) table.bonus.fill(0);
            if (farmBonus) table.bonus.set(farmBonus);
            for (const copy of sync) copy();
            for (let i = 0; i < active.length; i++) {
                Atomics.store(signals[i], 0, 0);
                active[i].postMessage({ year: time.year });
            }
            solve(time.year);
            return () => {
                try {
                    for (const signal of signals) {
                        if (Atomics.load(signal, 0) === 0) Atomics.wait(signal, 0, 0, batchTimeoutMs);
                        if (Atomics.load(signal, 0) !== 1) throw Error('地区产量未完成');
                    }
                    return rows;
                } catch (error) {
                    unavailable(error);
                    return;
                }
            };
        } catch (error) {
            unavailable(error);
            return;
        }
    }
    // 主线程准备专用矿额，与前批地区的库存分配并行。小地图直接就地结算。
    // 先完成的线程先接下一批。每个区在一次调用中只出现一次，完成顺序不参与结算。
    function run<T>(
        items: readonly ResourceItem[],
        plan: MarketFormula,
        population: ArrayLike<number>,
        prepare: (region: number, row: MarketRow) => T,
        consume: (region: number, stock: T) => void,
        regions?: readonly number[]
    ): boolean {
        if (!available(population.length) || (regions && regions.length < batchSize)) return false;
        if (
            catalog !== items ||
            activePlan !== plan ||
            lanes.length !== active.length ||
            lanes[0].rows.length !== population.length
        ) {
            try {
                setup(items, plan, population.length);
            } catch (error) {
                return unavailable(error);
            }
        }
        const doneCounter = sharedDone;
        if (!doneCounter) return unavailable('缺少完成同步槽');
        const laneCount = lanes.length;
        const pending: T[][] = lanes.map(() => []);
        const startedAt = new Float64Array(laneCount);
        const end = regions?.length ?? population.length;
        const batchLimit = regions ? Math.min(batchSize, Math.ceil(end / laneCount)) : batchSize;
        let r = regions ? 0 : 1,
            outstanding = 0;
        const dispatch = (idx: number): boolean => {
            const lane = lanes[idx];
            const batch = pending[idx];
            for (; r < end && batch.length < batchLimit; r++) {
                const region = regions ? regions[r] : r;
                if (!(population[region] > 0)) continue;
                lane.sheet.regions[batch.length] = region;
                batch.push(prepare(region, lane.rows[region]));
            }
            if (!batch.length) return true;
            Atomics.store(lane.sheet.signal, 0, 0);
            startedAt[idx] = nowMs();
            try {
                lane.worker.postMessage(batch.length);
            } catch (error) {
                return unavailable(error);
            }
            outstanding++;
            return true;
        };
        // 先向所有线程派发首批任务，再等结果。
        for (let i = 0; i < laneCount && r < end; i++) {
            if (!dispatch(i)) return false;
        }
        while (r < end || outstanding > 0) {
            // 先记录完成计数再扫描全部通道，杜绝任何唤醒丢失竞态。
            const seenDone = Atomics.load(doneCounter, 0);
            let progressed = false;
            for (let i = 0; i < laneCount; i++) {
                const batch = pending[i];
                if (!batch.length) continue;
                const state = Atomics.load(lanes[i].sheet.signal, 0);
                if (state === 0) continue;
                if (state !== 1) return unavailable('地区分配未完成');
                const doneRegions = lanes[i].sheet.regions;
                for (let j = 0; j < batch.length; j++) consume(doneRegions[j], batch[j]);
                batch.length = 0;
                startedAt[i] = 0;
                outstanding--;
                progressed = true;
                if (r < end && !dispatch(i)) return false;
            }
            if (progressed) continue;
            if (r < end) {
                for (let i = 0; i < laneCount && r < end; i++) {
                    if (pending[i].length === 0) {
                        if (!dispatch(i)) return false;
                        progressed = true;
                    }
                }
                if (progressed) continue;
            }
            if (!outstanding) break;
            // 共用完成计数，任意线程算完就能唤醒主计算线程，避免用短超时轮询。
            let oldestTime = Infinity;
            for (let i = 0; i < laneCount; i++) {
                if (pending[i].length && startedAt[i] < oldestTime) oldestTime = startedAt[i];
            }
            const remaining = batchTimeoutMs - (nowMs() - oldestTime);
            if (remaining <= 0) return unavailable('地区分配超时');
            try {
                if (Atomics.wait(doneCounter, 0, seenDone, remaining) === 'timed-out')
                    return unavailable('地区分配超时');
            } catch (error) {
                return unavailable(error);
            }
        }
        return true;
    }
    G.MarketWorkers = { withPool, run, workerCount, available, produce };
})(globalThis);
