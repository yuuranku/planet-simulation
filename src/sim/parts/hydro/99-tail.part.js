        return {
            drawnChannels, riverWidthsByCell, riverEditsByCell, riverVertexWidths, nativeRiverWidths, irrigationReliability: irrigationReliabilityHyd,
            smallLakes: Float32Array.from(small), lakeSize, lakeSoft, lakeView, dispElev, lakeRel, lakeLv, lakeNear, lakeBedShift: bedShift,
            deltas, plume, wetland, wetSoft, deltaSoft, filled,
            down, lake: lakeHyd, q: qHyd, basinId, basinCount: topB.length, basinOutlets, lakeLandShare: landArea ? lakeArea / landArea : 0, qth: qthHyd,
            rejectedRiverEdits: edits?.rejected || [],
            rivers: { pts: Float32Array.from(outHyd), cells: Int32Array.from(outCells), offs: Int32Array.from(offs), tiers, stems,
                outlets: Int32Array.from(meta, m => m.cell ?? -1), ends: Uint8Array.from(meta, m => ({ ocean: 1, lake: 2, conf: 3 })[m.kind] || 0),
                fixedMouths: edits ? Uint8Array.from(meta, m => +!!m.fixedMouth) : null }, riverWraps,
            mouths, order: null, annualOnly, riverMeltShare,
            referenceDischarge: surveyed ? qs : null, referenceSnow: surveyed ? qSnowHyd : null
        };
    }
    // Metres on the ground; the symbol stays legible at atlas scale.
    function riverWidthPixels(metres, metresPerPixel) {
        return Math.max(metres / metresPerPixel, 0.55 + 0.84 * Math.log1p(metres / 25));
    }
    G.Hydro = { riverWidthPixels, riverVertexKey, riverCutCells, riverSourceKey, uniqueRiverEdits, simulate, runoffSeasons, riverBend, bendPhase, riverTerrain, constrainRiverBends, simpleRiverGuide, Heap: HeapHyd, mountainLakeSurface, bindLakeGeometry, authoredLakeSpills, authoredLakePreview, bindPriorityFlood, bindPriorityFloodFallback, floodToOutlets, floodToOutletsMasked, bindRunoff, bindRunoffFallback, accumulateRunoff };
})(typeof self !== 'undefined' ? self : this);
