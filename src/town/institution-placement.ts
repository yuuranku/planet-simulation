type SitePoint = readonly [number, number];
type SitePolygon = ArrayLike<number>;

interface InstitutionCore {
    readonly polygon: number[];
    readonly front: SitePoint;
}

const enclosedInstitutions = new Set([
    "academy", "temple", "buddhist", "daoist", "church", "cathedral", "monastery",
    "jami", "masjid", "madrasa", "yamen", "townhall", "guildhall", "guild",
    "granary", "warehouse", "barracks", "arsenal", "caravanserai", "hospital", "hammam",
]);

function institutionNeedsRoof(role: string, purpose?: string, faithForm?: number) {
    return enclosedInstitutions.has(role) || (role === "shrine" && purpose !== "社稷坛" && faithForm !== 2);
}

function findInstitutionCore(
    parcel: SitePolygon,
    frontage: SitePoint | null,
    parcelAxis: SitePoint,
    accepts: (polygon: number[]) => boolean,
): InstitutionCore | null {
    const primary = frontage ?? parcelAxis;
    const alignments = [primary];
    if (frontage && Math.abs(frontage[0] * parcelAxis[0] + frontage[1] * parcelAxis[1]) < .96) {
        alignments.push(parcelAxis);
    }

    const bounds = alignments.map(front => {
        const fx = front[0], fy = front[1], rx = -fy, ry = fx;
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let i = 0; i < parcel.length; i += 2) {
            const u = parcel[i] * rx + parcel[i + 1] * ry;
            const v = parcel[i] * fx + parcel[i + 1] * fy;
            u0 = Math.min(u0, u);
            u1 = Math.max(u1, u);
            v0 = Math.min(v0, v);
            v1 = Math.max(v1, v);
        }
        return { front, fx, fy, rx, ry, u0, u1, v0, v1 };
    });

    const hallSizes = [[56, 38], [42, 29], [31, 20], [22, 14], [16, 10], [12, 8], [8, 6]];
    for (const [width, depth] of hallSizes) {
        for (const { front, fx, fy, rx, ry, u0, u1, v0, v1 } of bounds) {
            for (const [w, d] of [[width, depth], [depth, width]]) {
                const freeU = u1 - u0 - w - 2;
                const freeV = v1 - v0 - d - 2;
                if (freeU < 0 || freeV < 0) continue;
                const columns = Math.max(1, Math.min(30, Math.ceil(freeU / Math.min(10, w / 2))));
                const rows = Math.max(1, Math.min(30, Math.ceil(freeV / Math.min(10, d / 2))));
                const centerU = (u0 + u1) / 2;
                const centerV = (v0 + v1) / 2;
                let closest = Infinity;
                let candidate: number[] | null = null;
                for (let row = 0; row <= rows; row++) {
                    const v = v0 + 1 + freeV * row / rows;
                    for (let column = 0; column <= columns; column++) {
                        const u = u0 + 1 + freeU * column / columns;
                        const position = (u + w / 2 - centerU) ** 2 + (v + d / 2 - centerV) ** 2;
                        if (position >= closest) continue;
                        const at = (a: number, b: number) => [a * rx + b * fx, a * ry + b * fy];
                        const polygon = [...at(u, v), ...at(u, v + d), ...at(u + w, v + d), ...at(u + w, v)];
                        if (!accepts(polygon)) continue;
                        candidate = polygon;
                        closest = position;
                    }
                }
                if (candidate) return { polygon: candidate, front };
            }
        }
    }
    return null;
}

Object.defineProperty(globalThis, "TownInstitutionCore", {
    value: { requiresRoof: institutionNeedsRoof, find: findInstitutionCore },
});
