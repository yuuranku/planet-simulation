// Render settings are scoped to a single terrain surface and its city visits.
// Only ModManifest-validated, canonical rules enter the world snapshot.
const SceneMods = (function () {
    'use strict';
    type Part = ['box' | 'hip' | 'spire' | 'drum' | 'cone', number, number, number, number, number, number, string];
    type Rules = Readonly<Record<string, string>>;
    const rgb = (ink: number): [number, number, number] => [
        (ink >> 16) / 255,
        ((ink >> 8) & 255) / 255,
        (ink & 255) / 255
    ];

    function create(rules?: Rules) {
        if (!rules || !Object.keys(rules).some((k) => k.startsWith('scene.'))) return;
        const value = (key: string) => rules['scene.' + key];
        const scale = (key: string) => Number(value(key) ?? 100) / 100;
        const ink = (key: string) => {
            const raw = value(key);
            return raw === undefined ? undefined : parseInt(raw.slice(1), 16);
        };
        const tint = (key: string): [number, number, number, number] => {
            const color = ink(key);
            return color === undefined ? [0, 0, 0, 0] : [...rgb(color), 0.64];
        };
        function architecture(id: string) {
            const key = 'arch.' + id + '.';
            return {
                home: pieces(key + 'home', 1 / 20),
                style: value(key + 'style') ?? id,
                roof: ink(key + 'roof'),
                wall: ink(key + 'wall'),
                height: scale(key + 'height'),
                pitch: scale(key + 'pitch')
            };
        }
        // Parse models once per world. The label and hit test share the exact
        // height of the mesh, even for a very low gateway or a tall spire.
        const models = new Map<string, { parts: Part[]; height: number }>();
        for (const [name, raw] of Object.entries(rules)) {
            if (!name.startsWith('scene.icon.') && !name.startsWith('scene.wonder.') && !name.endsWith('.home'))
                continue;
            const parts: Part[] = JSON.parse(raw);
            models.set(name.slice(6), { parts, height: Math.max(...parts.map((p) => p[3] + p[6])) });
        }
        function iconKey(town: ReliefTown) {
            if (town.age && town.age !== 'whole') return '';
            const site = town.wonder || town.landform;
            return site ? 'wonder.' + site : 'icon.' + (town.deep ?? town.fort ?? town.tradition + '.' + town.rank);
        }
        function iconHeight(town: ReliefTown) {
            return models.get(iconKey(town))?.height;
        }
        function pieces(key: string, unit: number) {
            return models.get(key)?.parts.map(([kind, x, y, z, w, d, h, paint]) => {
                const round = kind === 'drum' || kind === 'cone';
                const top = kind === 'spire' || kind === 'cone' ? 0.01 : 1;
                return {
                    x: x * unit,
                    y: y * unit,
                    z: z * unit,
                    w: w * unit,
                    d: d * unit,
                    h: h * unit,
                    color: parseInt(paint.slice(1), 16),
                    round,
                    topW: w * unit * (kind === 'hip' ? 0.57 : top),
                    topD: d * unit * (kind === 'hip' ? 0.07 : top)
                };
            });
        }
        const sun = scale('sun'),
            shadow = scale('shadow');
        // One linked program per existing pass. Pigments are uniforms, never shader source.
        function paint(gl: WebGL2RenderingContext, compile: CityProgram, key: string): CityProgram {
            const [r, g, b, mix] = tint(key === 'paper' ? 'trees' : key);
            const mask = key === 'shadow';
            if (mask ? shadow === 1 : !mix && sun === 1 && (key !== 'paper' || shadow === 1)) return compile;
            return (vs, fs) => {
                // 仅对声明了片元颜色输出 `out vec4 color` 的着色器注入调色/透明度，避免破坏纯深度遮挡通道（如 CityShadows.occluder）。
                if (!/\bout\s+vec4\s+color\b/.test(fs)) return compile(vs, fs);
                const start = fs.indexOf('\n', fs.indexOf('#version')) + 1;
                const p = compile(
                    vs,
                    fs.slice(0, start) +
                        '#define main sceneBase\n' +
                        fs.slice(start) +
                        '\n#undef main\nuniform vec4 scenePigment;\nuniform float sceneGain,sceneShadow;\nvoid main(){sceneBase();\n' +
                        (mask
                            ? 'color.a*=sceneGain;'
                            : (key === 'paper' ? 'if(shadow){color.a*=sceneShadow;return;}\n' : '') +
                              (key === 'scenery' ? 'if(mode==2.||mode==3.)return;\n' : '') +
                              (fs.includes('uniform bool castShadow') ? 'if(castShadow)return;\n' : '') +
                              'color.rgb=mix(color.rgb,scenePigment.rgb*(.38+.98*dot(color.rgb,vec3(.30,.55,.15))),scenePigment.a)*sceneGain;') +
                        '\n}'
                );
                gl.useProgram(p);
                if (key === 'paper') gl.uniform1f(gl.getUniformLocation(p, 'sceneShadow'), shadow);
                if (!mask) gl.uniform4f(gl.getUniformLocation(p, 'scenePigment'), r, g, b, mix);
                gl.uniform1f(gl.getUniformLocation(p, 'sceneGain'), mask ? shadow : sun);
                return p;
            };
        }
        return { scale, ink, tint, architecture, pieces, iconKey, iconHeight, paint, sun, shadow };
    }
    return { create };
})();
type SceneStyle = NonNullable<ReturnType<typeof SceneMods.create>>;
type SceneArchitecture = ReturnType<SceneStyle['architecture']>;
