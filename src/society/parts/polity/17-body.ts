        // ---------- 神权：圣城为都、奉本教为国教的国家，可能由祭司掌权，政教合一 ----------
        function reviewTheocracy(y: number, alivePs: any, ptype: any) {
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || q.theo !== undefined || q.n === 0 || q.n > 14 || ptype[p] === 'pastoral' || q.republic)
                    continue;
                const f = holyOf[q.cap];
                if (f < 0 || rel[q.cap] !== f || sg[q.cap] < 4 || y - RELS[f].founded < 60)
                    continue;
                if (attemptTheocracy(q, f, RELS[f], y, polStyle(q), rndPol()))
                    ev(y, 'theocracy', { p, f, r: q.cap });
            }
        }
