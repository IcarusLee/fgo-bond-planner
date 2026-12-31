(function (root) {
    function bondRange(record, curve) {
        if (!curve || record?.bondRank == null) return null;
        const rank = record.bondRank;
        const cap = record.bondCap;
        const lo = rank === 0 ? 0 : curve[rank - 1];
        if (lo === undefined) return null;
        const max = cap == null ? undefined : curve[cap - 1];
        const hi = cap != null && rank >= cap ? lo : (curve[rank] ?? lo + 1) - 1;
        const exact = Number.isSafeInteger(record.bondPoints) && record.bondPoints >= lo && record.bondPoints <= hi;
        return {lo:exact ? record.bondPoints : lo, hi:exact ? record.bondPoints : hi, max, curve};
    }

    function bondRank(curve, points) {
        return curve.filter(threshold => threshold <= points).length;
    }

    function advance(range, gain) {
        if (!range) return null;
        return {
            ...range,
            lo:Math.min(range.max ?? Infinity, range.lo + gain),
            hi:Math.min(range.max ?? Infinity, range.hi + gain),
        };
    }

    const api = {bondRange, bondRank, advance};
    root.RaidCore = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
