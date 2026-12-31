const CaptureLink = (() => {
    const byId = id => document.getElementById('capture-' + id);
    const scope = () => accountStorageKey('fgo-capture-v1');
    const linked = () => !!handle || localStorage.getItem(scope()) === 'linked';
    let handle, opening, pending, generation = 0;
    const status = text => { byId('status').textContent = text; };
    const db = () => opening ??= new Promise((resolve,reject) => {
        const request = indexedDB.open('fgo-public-file-links',1);
        request.onupgradeneeded = () => request.result.createObjectStore('links');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
    async function access(mode,value) {
        const store = (await db()).transaction('links',mode === 'get' ? 'readonly' : 'readwrite').objectStore('links');
        const request = mode === 'put' ? store.put(value,scope()) : store[mode](scope());
        return new Promise((resolve,reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    async function latest(source) {
        if (source.kind === 'file') return source.getFile();
        let file;
        for await (const item of source.values()) {
            if (item.kind !== 'file' || !/\.(json|txt|b64|base64|dat)$/i.test(item.name)) continue;
            const candidate = await item.getFile();
            if (!file || candidate.lastModified > file.lastModified) file = candidate;
        }
        if (!file) throw new Error('文件夹内没有 JSON、TXT、DAT 或 Base64 抓包文件');
        return file;
    }
    async function read(source,version,ask) {
        if (!source) return false;
        try {
            const permission = await (ask ? source.requestPermission({mode:'read'}) : source.queryPermission({mode:'read'}));
            if (version !== generation) return false;
            byId('grant').hidden = permission === 'granted';
            if (permission !== 'granted') throw new Error('请点「允许读取」恢复文件访问');
            const file = await latest(source);
            if (file.size > 25 * 1024 * 1024) throw new Error('文件大于 25 MB');
            const data = RosterCore.captureProfile(await file.text(),ALL_DATA.servants.map(s=>s.id));
            if (version !== generation || source !== handle) return false;
            if (!data.servants.some(r=>r.bondRank != null)) throw new Error('缺少有效羁绊记录');
            if (rosterPreview || rosterConflict) throw new Error('请先处理名单预览或同步冲突');
            const changed = RotationCore.signature(data.servants) !== RotationCore.signature(ACCOUNT_ROSTER.servants);
            if (changed) {
                ACCOUNT_ROSTER.servants = data.servants;
                ACCOUNT_ROSTER.importedAt = file.lastModified || Date.now();
                changeRoster();
            }
            status(file.name + ' · ' + new Date().toLocaleTimeString('zh-CN') + ' 已检查 · ' +
                (changed ? '已按最新羁绊重新配队' : '羁绊无变化') + ' · 优先使用本地抓包');
            return changed;
        } catch (error) {
            if (version === generation) status('抓包未更新，沿用现有进度。' + error.message);
            return false;
        }
    }
    function check(ask = false) {
        if (pending) return pending;
        const version = generation;
        pending = read(handle,version,ask).finally(() => { if (version === generation) pending = null; });
        return pending;
    }
    async function choose(directory) {
        try {
            const source = directory ? await showDirectoryPicker({mode:'read'}) : (await showOpenFilePicker({multiple:false}))[0];
            if (!source) return;
            handle = source;
            generation++; pending = null;
            byId('stop').hidden = false;
            localStorage.setItem(scope(),'linked');
            await check();
            try { await access('put',source); }
            catch { localStorage.removeItem(scope());status(byId('status').textContent + ' · 本次关联仅在当前页面有效'); }
        } catch (error) {
            if (error.name !== 'AbortError') status('无法关联，请使用 Edge 或 Chrome，或手动导入完整抓包。');
        }
    }
    async function disconnect() {
        ++generation; pending = null; handle = null;
        localStorage.removeItem(scope());
        byId('grant').hidden = byId('stop').hidden = true;
        status('已取消关联，本机名单和进度已保留。');
        try { await access('delete'); } catch {}
    }
    async function init() {
        byId('file').onclick = () => choose(false);
        byId('folder').onclick = () => choose(true);
        byId('stop').onclick = disconnect;
        byId('grant').onclick = () => check(true);
        byId('file').hidden = !window.showOpenFilePicker;
        byId('folder').hidden = !window.showDirectoryPicker;
        if (!window.showOpenFilePicker) status('当前浏览器仅支持手动导入。自动读取文件请用 Windows 版 Edge 或 Chrome 打开。');
        else status('打开页面时自动检查，之后点「更新当前情况」读取最新抓包。可关联单个文件，或选择只存抓包的文件夹读取最新文件。原始文件只在本机解析。');
        if (!linked()) return;
        byId('stop').hidden = false;
        try {
            handle = await access('get');
            if (!handle) throw new Error();
            await check();
        } catch {status('请重新关联抓包文件，或取消关联。');}
    }

    async function refresh() {
        if (linked()) {
            await check(!byId('grant').hidden);
            if (!handle) throw new Error('请重新关联抓包文件。');
            if (!byId('grant').hidden || byId('status').textContent.startsWith('抓包未更新')) {
                throw new Error(byId('status').textContent);
            }
            return;
        }
    }
    return {init,linked,refresh,disconnect,latest};
})();
