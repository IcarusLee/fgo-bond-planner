// Pure account capture parser. Raw captures never leave the browser.
(function (root) {
    const integer = value => {
        if (typeof value !== 'number' && typeof value !== 'string') return null;
        if (value === '') return null;
        const n = Number(value);
        return Number.isSafeInteger(n) && n >= 0 ? n : null;
    };
    function captureProfile(text, catalogIds) {
        if (text.length > 25 * 1024 * 1024) throw new Error('文件过大，最多支持 25 MB');
        text = text.trim().replace(/^\uFEFF/, '');
        if (!text.startsWith('{')) {
            let encoded = text.replace(/\s/g, '');
            // Chaldea exports URL-encode Base64 padding (for example, "%3D").
            // Also accept data URLs and URL-safe Base64 so captures can be
            // imported without manually editing or renaming the exported file.
            if (/^data:[^,]*;base64,/i.test(encoded)) encoded = encoded.replace(/^data:[^,]*;base64,/i, '');
            if (/%[0-9A-Fa-f]{2}/.test(encoded)) {
                try { encoded = decodeURIComponent(encoded); }
                catch { throw new Error('URL 编码的 Base64 内容无法解码'); }
            }
            encoded = encoded.replace(/-/g, '+').replace(/_/g, '/');
            if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error('文件不是 JSON 或 Base64 抓包');
            const remainder = encoded.length % 4;
            if (remainder === 1) throw new Error('Base64 内容长度不正确');
            if (remainder) encoded += '='.repeat(4 - remainder);
            try {
                const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
                text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
            } catch { throw new Error('Base64 内容无法解码'); }
        }
        let data;
        try { data = JSON.parse(text); } catch { throw new Error('抓包内容不是有效 JSON'); }
        const cache = data?.cache?.replaced;
        if (!cache || !Array.isArray(cache.userSvt) || !Array.isArray(cache.userSvtCollection) || (cache.userSvtStorage !== undefined && !Array.isArray(cache.userSvtStorage))) {
            throw new Error('需要包含当前持有从者和羁绊记录的完整抓包；增量响应不能导入');
        }
        const known = new Set(catalogIds.map(Number));
        const collections = new Map(cache.userSvtCollection.map(item => [integer(item.svtId), item]));
        const owned = new Set([...cache.userSvt, ...(cache.userSvtStorage || [])].map(item => integer(item.svtId)).filter(id => known.has(id)));
        if (!owned.size) throw new Error('没有识别到可用从者，原名单未改变');
        const servants = [...owned].sort((a,b) => a-b).map(id => {
            const collection = collections.get(id);
            const rank = integer(collection?.friendshipRank);
            const exceed = integer(collection?.friendshipExceedCount);
            const cap = exceed === null ? null : (id === 800100 ? 5 : 10) + exceed;
            const points = integer(collection?.friendship);
            return {id, ...(points === null ? {} : {bondPoints:points}), bondRank: rank !== null && rank <= 30 ? rank : null, bondCap: cap !== null && cap <= 30 ? cap : null};
        });
        return {servants};
    }
    const parseCapture = (text, catalogIds) => captureProfile(text, catalogIds).servants;
    function eligible(servant, profile, mode, bondFilter, exemptBond = false) {
        const record = profile.servants.find(item => item.id === servant.id);
        if (mode === 'owned' && !record && !profile.extras.includes(servant.id)) return false;
        if (exemptBond) return true;
        if (record && record.bondRank !== null) {
            if (bondFilter === 'below9' && record.bondRank >= 9) return false;
            if (bondFilter === 'notFull' && record.bondCap !== null && record.bondRank >= record.bondCap) return false;
        }
        return true;
    }
    const api = {parseCapture, captureProfile, eligible};
    root.RosterCore = api;
    if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
