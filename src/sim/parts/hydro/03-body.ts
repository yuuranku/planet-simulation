declare const PHyd: any;
declare const ClHyd: any;
declare const cfgHyd: any;
declare const progressHyd: any;
        const WHyd = PHyd.W, HHyd = PHyd.H, NHyd = WHyd * HHyd;
        let eHyd = PHyd.elev;
        const seed = PHyd.lakeSeed;
        const imported = PHyd.terrainImport, inputLakes = PHyd.editedLakes || (imported && imported.lakes);
        const surveyed = imported?.surveyed === true;
        // 编辑器画出的地形（创作底稿 → 高度图）：笔刷与量化留下的封闭小洼不是真实的内流盆地。水系按程序生成世界的规则处理——
        // 小洼填平、湿润洼地被流水切穿、干旱洼地成尾闾湖、有余水的成外流湖；不再把每个小坑都当作“只进不出”的终点（断头河）
        const editorTerrain = !!(imported && cfgHyd.creationTerrain), locked = imported && !editorTerrain && !surveyed && imported.lock;
        if (imported)
            G.TerrainImport.bind(PHyd);
        const nbHyd = neighborsOf(WHyd, HHyd);
        // 海平面以下但与世界海洋不连通的小洼地不是海：抬成近海平面的低平地（之后按填洼规则成湖或湿地），避免内陆出现零碎“海水”与断头河
        if (!imported && !PHyd.editedLakes) {
            const comp = new Int32Array(NHyd).fill(-1), minSea = Math.round(NHyd * 0.0012);
            let id = 0;
            for (let s0 = 0; s0 < NHyd; s0++) {
                if (eHyd[s0] > 0 || comp[s0] >= 0)
                    continue;
                const list = [s0];
                comp[s0] = id;
                for (let h = 0; h < list.length; h++)
                    for (let k = 0; k < 8; k++) {
                        const j = nbHyd(list[h], k);
                        if (j >= 0 && eHyd[j] <= 0 && comp[j] < 0) {
                            comp[j] = id;
                            list.push(j);
                        }
                    }
                if (list.length < minSea) {
                    let mn = 0;
                    for (const i of list)
                        mn = Math.min(mn, eHyd[i]);
                    for (const i of list)
                        eHyd[i] = 1 + 0.05 * (eHyd[i] - mn);
                }
                id++;
            }
        }
        // 之后的汇流在副本上计算：湖泊出口的下切只用于确定水流路径，不改写显示用的地形
        const eD = PHyd.elev; // 显示地表（河口、岸线几何都按它求）
        eHyd = Float32Array.from(PHyd.elev);
        const oceanHyd = new Uint8Array(NHyd);
        for (let i = 0; i < NHyd; i++)
            oceanHyd[i] = eHyd[i] <= 0 && !(inputLakes && inputLakes[i]) ? 1 : 0;
