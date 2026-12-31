(function (root) {
    // Ledger entries are completed batches only. Replaying them also accounts
    // for servants who return to the team after sitting out several batches.
    function progress(records, curves, history) {
        const ranges = new Map();
        for (const record of records) {
            const curve = curves[record.id];
            if (!Number.isInteger(record.bondRank) || !curve) continue;
            const range = RaidCore.bondRange(record, curve);
            const target = Math.min(record.bondCap ?? 9, 9);
            const stop = curve[target - 1];
            if (range && Number.isFinite(stop)) ranges.set(record.id, {...range, stop, target});
        }
        // A new capture is authoritative. Earlier batches still belong to the
        // undo stack, but their points are already included in the new file.
        for (const batch of history.slice(history.findLastIndex(batch => batch.snapshot) + 1)) {
            for (const member of batch.team.members) {
                const range = ranges.get(member.id);
                if (!range) continue;
                const moved = RaidCore.advance(range, batch.runs * member.gain);
                if (batch.reached?.includes(member.id)) {
                    moved.lo = Math.max(moved.lo, range.stop);
                    moved.hi = Math.max(moved.lo, moved.hi);
                }
                ranges.set(member.id, moved);
            }
        }
        return ranges;
    }

    function normalize(team) {
        const members = team.Servants.map((id, i) => ({
            id, diff:team.DiffChoice[i], gain:team.BondGains[i],
            row:team.FrontlineCount == null ? '' : i < team.FrontlineCount ? '前排' : '后排'
        }));
        if (members.some(m => !Number.isSafeInteger(m.gain) || m.gain < 0) ||
            members.reduce((n,m) => n + m.gain, 0) !== team.TotalBond) throw new Error('单人羁绊收益核对失败，请更新数据。');
        return {members, cost:team.TotalCost, total:team.TotalBond,
            own:team.CraftEssences.map(ce => ce.id), support:team.SupportCraftEssences.map(ce => ce.id)};
    }

    function deadline(range, gain) {
        if (!range || !Number.isSafeInteger(gain) || gain <= 0 || range.lo >= range.stop) return null;
        const remaining = range.stop - range.lo;
        return {target:range.target, remaining:range.lo === range.hi ? remaining : null,
            earliest:Math.max(1,Math.ceil((range.stop - range.hi) / gain)), latest:Math.ceil(remaining / gain)};
    }

    function plan(team, ranges, fixed) {
        const limits = [];
        for (const m of team.members) {
            if (fixed.has(m.id)) continue;
            const limit = deadline(ranges.get(m.id),m.gain);
            if (limit) limits.push({id:m.id,...limit});
        }
        if (!limits.length) return null;
        const runs = Math.min(...limits.map(l => l.latest));
        const earliest = Math.min(...limits.map(l => l.earliest));
        // An interval ending on this run does not prove a same-battle threshold.
        const reached = limits.filter(l => l.latest === runs).map(l => l.id);
        const together = limits.filter(l => l.target === 9 && l.earliest === runs && l.latest === runs).map(l => l.id);
        const uncertain = limits.filter(l => l.earliest < l.latest && l.earliest <= runs).map(l => l.id);
        return {team,runs,earliest,limits,reached,together,uncertain,estimated:uncertain.length > 0};
    }

    // Compare identities before positions: a retained member moving to the
    // front is a move, not a second fictitious replacement.
    function changes(before, after, hidden = new Set()) {
        const old = new Map(before.members.filter(m => !hidden.has(m.id)).map(m => [m.id,m]));
        const added = [], moved = [];
        for (const m of after.members) {
            if (hidden.has(m.id)) continue;
            const prev = old.get(m.id);
            if (!prev) added.push(m);
            else if (prev.diff !== m.diff || prev.row !== m.row) moved.push([prev,m]);
            old.delete(m.id);
        }
        const swaps = [];
        for (const m of old.values()) {
            const match = added.findIndex(n => n.row === m.row);
            swaps.push([m, added.splice(Math.max(0,match),1)[0]]);
        }
        added.forEach(m => swaps.push([null,m]));
        const equipment = key => {
            const out = before[key].filter(id => !after[key].includes(id));
            const into = after[key].filter(id => !before[key].includes(id));
            return Array.from({length:Math.max(out.length,into.length)}, (_,i) => [out[i],into[i]]);
        };
        return {swaps,moved,own:equipment('own'),support:equipment('support')};
    }

    function choose(teams, ranges, fixed, previous) {
        let best = null, score = Infinity, bestGroup = 0;
        for (const result of teams) {
            if (best && result.TotalBond < best.team.total) break;
            const candidate = plan(normalize(result),ranges,fixed);
            if (!candidate) continue;
            const delta = previous && changes(previous,candidate.team);
            const effort = delta ? delta.swaps.length * 20 + delta.moved.length + delta.own.length + delta.support.length : 0;
            // Only break ties on known same-run completions, never on overlapping ranges.
            const grouped = candidate.together.length > 1 && !candidate.estimated ? candidate.together.length : 0;
            if (grouped > bestGroup || (grouped === bestGroup && effort < score)) {
                best = candidate;
                score = effort;
                bestGroup = grouped;
            }
        }
        return best;
    }
    function signature(records) {
        return JSON.stringify(records.map(r => [r.id,r.bondRank,r.bondCap,r.bondPoints ?? null]).sort((a,b)=>a[0]-b[0]));
    }
    function exclusions(batch, fixed) {
        return batch.team.members.map(m=>m.id).filter(id => !fixed.has(id) && batch.reached.includes(id));
    }
    function rewind(history, target) {
        const keep = history.slice(0,target);
        const removed = history.slice(target);
        // Keep the newest real capture authoritative, even across multiple undos.
        if (keep.length && removed.some(batch => batch.snapshot)) {
            keep[keep.length - 1] = {...keep.at(-1),snapshot:true};
        }
        return {history:keep,restore:removed.flatMap(batch => batch.added || [])};
    }
    root.RotationCore = {deadline,rewind, signature, exclusions, progress, plan, changes, choose, normalize};
})(globalThis);
