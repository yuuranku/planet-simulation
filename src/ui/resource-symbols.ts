// 与矿物图印共用居中的 24 × 24 画布。实色轮廓与纸色刻线分别供地图和图例着色。
declare var ResourceSymbols: {
    art(id: string, method: string): [string, string];
};
(function (G: typeof globalThis) {
    type Art = [shape: string, lines: string];
    const symbols = {
        freshwater: ['M0-11C-2-7-9-2-9 3A9 8 0 0 0 9 3C9-2 2-7 0-11Z',
            'M-9 3Q-5 0 0 3T9 3M-4 6Q-2 8 1 8'],
        rice: ['M-10-2Q-10-5-7-5Q-6-8-3-7Q0-10 3-7Q7-8 7-5Q10-5 10-2Q10 4 5 6L6 9H-6L-5 6Q-10 4-10-2Z',
            'M-10-2Q0 0 10-2M-5 6Q0 7 5 6M-3-5H-2M2-4H3'],
        wheat: ['M0-11Q4-8 3-4L7-6Q8-1 5 1L7 0Q8 6 1 8V11H-1V8Q-8 6-7 0L-5 1Q-8-1-7-6L-3-4Q-4-8 0-11Z',
            'M-4-5 0-2 4-5M-6 0 0 4 6 0M0-2V8'],
        millet: ['M-7 10Q-5 6-6 2L-10-4Q-6-3-5-1Q-5-9 2-10Q7-10 7-7Q11-7 10-3Q12 0 9 2Q9 6 5 6Q1 6 2 2Q-1 0 1-3Q2-6-1-5Q-5-3-3 5L-4 10Z',
            'M2-7 4-6M5-2 6-1M5 2H6'],
        bean: ['M-11 6Q-8 7-7 2Q-6-3-2-3Q0-8 5-7L10-10Q10 1 4 5Q-3 11-11 6Z',
            'M-7 4Q2 4 7-5M-4 0H-3M1-3H2'],
        tubers: ['M-10 3Q-10-3-4-5C1-7 4-11 8-6Q13 0 6 6Q2 10-4 9Q-10 9-10 3Z',
            'M-6 2Q-5-1-2-1M3-4H4M2 4H3M-4 6H-3'],
        cotton: ['M-7 3C-13-1-9-8-5-6C-4-12 4-12 5-6C10-8 13 0 7 3L10 2Q9 8 1 8V11H-1V8Q-9 8-10 2Z',
            'M-8 3Q-4 2 0 6Q4 2 8 3M-5-6Q-1-5-2 0M5-6Q1-5 2 0'],
        hemp: ['M-8-9 0-10 8-9 4-1V2L9 9Q0 11-9 9L-4 2V-1Z',
            'M-3-10-1-2M3-10 1-2M-5-1H5M-5 2H5M-1 3-3 10M1 3 3 10'],
        tea: ['M-1 10V4Q-10 4-11-6Q-3-6-1 0Q-2-9 10-10Q11 1 2 3L1 10Z',
            'M-7-3 0 4 7-7'],
        fruit: ['M0-5Q0-11 8-10Q7-5 2-5C8-7 12-3 9 5Q6 12 0 9Q-6 12-9 5C-12-4-6-7 0-5Z',
            'M-3-5Q0-2 4-5M-6 2Q-6 0-4-1'],
        timber: ['M-9-2 2-9C9-12 14 1 8 4L-3 10C-10 13-14 2-9-2Z',
            'M-9-2C-3-5 3 7-3 10M-7 2C-5 0-2 5-5 6Q-7 7-7 4ZM-3-3 6-8M0 2 10-4'],
        herbs: ['M-9 10-7 6Q-12-5 0-7Q6-8 10-11Q11 6 1 8Q-3 9-6 7L-7 11Z',
            'M0-4V4M-4 0H4M-7 7-4 4M5-4 8-7'],
        mushrooms: ['M-10 0C-9-11 9-13 10 0Q9 3 4 3L5 9Q0 11-5 9L-4 3Q-9 3-10 0Z',
            'M-10 0Q0-2 10 0M-4 3H4M-4-5H-3M2-6H3'],
        honey: ['M0-11 5-8V-2L10 1V7L5 10 0 7-5 10-10 7V1L-5-2V-8Z',
            'M-5-2 0 1 5-2M0 1V7M-2-6 0-7'],
        cattle: ['M-10-10Q-7-5-4-6Q0-8 4-6Q7-5 10-10Q11-4 7-3L11-2Q10 1 6 1L5 6Q6 10 0 10Q-6 10-5 6L-6 1Q-10 1-11-2L-7-3Q-11-4-10-10Z',
            'M-5 5Q0 2 5 5M-4-1H-3M3-1H4M-2 7H-1.8M2 7H1.8'],
        hides: ['M-4-10Q0-7 4-10L10-6Q5-1 7 3L10 6 5 10Q0 6-5 10L-10 6-7 3Q-5-1-10-6Z',
            'M-5-6Q-1 0-5 6M5-6Q1 0 5 6'],
        meat: ['M-10 5Q-11-2-5-6Q0-9 4-6L7-9Q11-12 10-7L7-4Q10 2 5 6Q0 11-6 9Q-10 8-10 5Z',
            'M4-6 7-4M-8 1C-5-4 3 1 1 5Q0 9-6 9M-5 4H-4'],
        milk: ['M-5-10H5V-7L4-6V-4Q8-1 8 2V9Q0 11-8 9V2Q-8-1-4-4V-6L-5-7Z',
            'M-5-6H5M-8 1Q0 3 8 1M-8 7Q0 9 8 7'],
        wool: ['M-10 0A10 10 0 1 0 10 0A10 10 0 1 0-10 0Z',
            'M-9-4Q0-3 4 9M-10 0Q-3 1 0 10M-4-9Q5-5 8 6M-1-6Q1-9 5-9M3-2Q6-6 9-5M7 2 10-1'],
        horses: ['M-4 10Q-4 6 0 2L-6 5-10 3-10 0-5-5-6-10-2-8 1-10 1-7Q10-5 10 6L9 10Z',
            'M0-5Q6-2 6 6M-4-2H-3M-8 1H-7'],
        fish: ['M-11 0Q-8-5-3-6L1-9 3-6Q6-5 8-2L11-6V6L8 2Q4 7-2 6L-5 9-6 5Q-10 3-11 0Z',
            'M-4-6Q0 0-4 6M-7-1H-6M2 0 5 1'],
        pearls: ['M-4 10-10 1Q-12-5-7-6Q-5-10-2-9Q0-11 2-9Q5-10 7-6Q12-5 10 1L4 10Z',
            'M-7-6-5 0M0-9V-5M7-6 5 0M-3 2A3 3 0 1 0 3 2A3 3 0 1 0-3 2ZM-6 7H6'],
        kelp: ['M-7 10Q-10 8-6 6C-5 2-11 1-9-6C-6-3-4-5-3 2C-5-5-1-10 3-11C6-6 0-5 1 3C3-2 8 0 9-6Q12 1 5 6Q10 8 7 10Z',
            'M-6 6Q-2 6 0 9Q1 6 5 6M-1 6Q-2 2 0-4']
    } satisfies Record<string, Art>;
    const methods: Record<string, Art> = {
        mine: ['M-10 1Q-4-8 3-7L6-10 9-7 6-4Q10 1 9 8L5 2 3 0-7 10-10 7 0-3Q-5-3-10 1Z', 'M0-3 3 0'],
        water: symbols.freshwater, crop: symbols.wheat, forest: symbols.timber,
        gather: symbols.tea, hunt: symbols.hides, herd: symbols.cattle, fish: symbols.fish
    };
    const parcel: Art = ['M-10-5 0-10 10-5V5L0 10-10 5Z', 'M-10-5 0 0 10-5M0 0V10M-5-7 5-2V2'];
    G.ResourceSymbols = {
        art(id, method) {
            if (Object.hasOwn(symbols, id)) return symbols[id as keyof typeof symbols];
            return Object.hasOwn(methods, method) ? methods[method] : parcel;
        }
    };
})(globalThis);
