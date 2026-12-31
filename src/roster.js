let ACCOUNT_ROSTER = {version:1, servants:[], extras:[], importedAt:0};
let rosterRevision = 0, rosterDirty = false, rosterSaving = false, rosterConflict = false, rosterReady = false;
let rosterEpoch = 0, rosterSerial = 0, rosterTimer, rosterPreview = null, rosterPreviewOwner = null, previewRegion = null;
const rosterEmpty = () => ({version:1, servants:[], extras:[], importedAt:0});
const rosterKey = () => accountStorageKey('roster');
function persistRoster() {
    localStorage.setItem(rosterKey(), JSON.stringify({profile:ACCOUNT_ROSTER, revision:rosterRevision, dirty:rosterDirty}));
}
function noFiveStarEnabled() {
    return document.getElementById('no-five-star').checked;
}
function isFiveStar(servant) {
    return Object.values(servant.diff).some(form => form.traits.includes(STAR_TRAITS[5]));
}
// Mandatory slots bypass rarity and bond limits but still require an available servant.
function eligibleForTeam(servant, profile, mode, bond, skipFive, mandatory) {
    return (mandatory || !skipFive || !isFiveStar(servant))
        && RosterCore.eligible(servant, profile, mode, bond, mandatory);
}
function getEligibleServants(forMandatoryPicker = false) {
    const skipFive = noFiveStarEnabled();
    const mode = document.getElementById('servant-pool').value;
    const bond = document.getElementById('bond-filter').value;
    return getActiveServants().filter(s => eligibleForTeam(s, ACCOUNT_ROSTER, mode, bond, skipFive,
        forMandatoryPicker || SELECTIONS.includeSvt.has(s.id)));
}
function appendRosterParameters(params, state, excluded) {
    const {servantPool:mode, bondFilter:bond} = state.config;
    if (mode === 'all' && bond === 'none' && !excluded.size && !state.config.noFiveStar) return;
    if (mode === 'owned' && !ACCOUNT_ROSTER.servants.length && !ACCOUNT_ROSTER.extras.length) throw new Error('请先导入账号从者或手动添加额外从者');
    const locked = new Set(state.selections.includeSvt.map(([id]) => id));
    const servants = getActiveServants(state.config.server);
    const eligible = servants.filter(s => eligibleForTeam(s, ACCOUNT_ROSTER, mode, bond, state.config.noFiveStar, locked.has(s.id))
        && (!excluded.has(s.id) || locked.has(s.id)));
    const ids = new Set(eligible.map(s => s.id));
    const conflicts = [...locked].filter(id => !ids.has(id));
    if (conflicts.length) throw new Error('必选从者不在当前从者范围，请将其加入手动额外名单或调整范围：' + conflicts.map(id => ALL_DATA.servants.find(s => s.id === id)?.name || id).join('、'));
    if (!eligible.length) throw new Error('当前筛选下没有可组队从者，请调整条件');
    servants.filter(s => !ids.has(s.id)).forEach(s => params.append('excludesvt', s.id));
}
function refreshRosterSummary() {
    updateBondControls();
    refreshSlotSummary();
    document.getElementById('results-no-five-star').checked = noFiveStarEnabled();
    document.getElementById('rarity-note').hidden = !noFiveStarEnabled();
    refreshResultBondLabels();
    const label = document.getElementById('roster-summary');
    if (!label) return;
    const sync = '保存在本机';
    document.getElementById('roster-manage').hidden = !ACCOUNT_ROSTER.servants.length;
    document.getElementById('welcome').hidden = !!ACCOUNT_ROSTER.servants.length;
    const imported = ACCOUNT_ROSTER.importedAt ? ' · 导入于 ' + new Date(ACCOUNT_ROSTER.importedAt).toLocaleString('zh-CN', {hour12:false}) : '';
    const withPoints = ACCOUNT_ROSTER.servants.filter(r => r.bondPoints != null).length;
    label.textContent = `持有 ${ACCOUNT_ROSTER.servants.length} 位 · 含羁绊点数 ${withPoints} 位 · 手动额外 ${ACCOUNT_ROSTER.extras.length} 位 · 当前可组队 ${getEligibleServants().length} 位 · ${sync}${imported}`;
    document.dispatchEvent(new Event('fgo-roster-update'));
}
function changeRoster() {
    rosterSerial++;
    rosterDirty = false;
    persistRoster(); refreshRosterSummary();
    cancelCalculation('名单已改变，请重新计算');
}
async function loadAccountRoster() {
    const epoch = ++rosterEpoch;
    clearTimeout(rosterTimer); rosterSaving = false; rosterConflict = false; rosterSerial = 0;
    ACCOUNT_ROSTER = rosterEmpty(); rosterRevision = 0; rosterDirty = false;
    rosterReady = false;
    try {
        const saved = JSON.parse(localStorage.getItem(rosterKey()));
        if (saved?.profile?.version === 1 && Array.isArray(saved.profile.servants) && Array.isArray(saved.profile.extras)) {
            ACCOUNT_ROSTER = saved.profile; rosterRevision = saved.revision || 0; rosterDirty = Boolean(false);
        }
    } catch {}
    refreshRosterSummary();
}
function renderRosterGrid() {
    const grid = document.getElementById('roster-grid'); grid.replaceChildren();
    const preview = Boolean(rosterPreview);
    const profile = preview ? { ...ACCOUNT_ROSTER, servants:rosterPreview } : ACCOUNT_ROSTER;
    const query = document.getElementById('roster-search').value.trim().toLowerCase();
    const className = document.getElementById('roster-class').value;
    const cls = CLASS_TRAITS.find(x => x.name === className);
    const traits = cls ? (Array.isArray(cls.trait) ? cls.trait : [cls.trait]) : [];
    const view = preview ? 'owned' : document.getElementById('roster-view').value;
    const records = new Map(profile.servants.map(r => [r.id, r]));
    const active = new Map(getActiveServants().map(s => [s.id,s]));
    const items = ALL_DATA.servants.map(s => {
        const servant = active.get(s.id) || s;
        const name = [servant.name, s.name].find(value => typeof value === 'string' && value.trim());
        return {...servant, name: name || `从者 ${s.id}`};
    });
    for (const servant of items) {
        const detail = servant.diff.default || Object.values(servant.diff)[0];
        if (!servant.name.toLowerCase().includes(query) || (traits.length && !detail.traits.some(t => traits.includes(t)))) continue;
        const record = records.get(servant.id);
        const extra = profile.extras.includes(servant.id);
        const eligible = active.has(servant.id) && eligibleForTeam(servant, profile,
            document.getElementById('servant-pool').value, document.getElementById('bond-filter').value,
            noFiveStarEnabled(), SELECTIONS.includeSvt.has(servant.id));
        if ((view === 'owned' && !record) || (view === 'extras' && !extra) || (view === 'eligible' && !eligible)) continue;
        const card = document.createElement('div'); card.className = 'roster-card';
        const img = document.createElement('img'); img.src = detail.img; img.alt = ''; img.loading = 'lazy';
        bindServantPortrait(img,servant,detail);
        const body = document.createElement('div');
        const name = document.createElement('strong'); name.textContent = servant.name;
        const info = document.createElement('small');
        const bond = record?.bondRank !== null && record?.bondRank !== undefined ? `${record.bondRank}/${record.bondCap ?? '?'}` : '未知';
        info.textContent = `${record ? '持有' : '未持有'} · 羁绊 ${bond}${!preview ? eligible ? ' · 可组队' : ' · 当前排除' : ''}`;
        if (record?.bondPoints != null) info.textContent += ' · 累计 ' + record.bondPoints.toLocaleString('zh-CN') + ' 点';
        body.append(name, info);
        if (!preview) {
            const label = document.createElement('label');
            const input = document.createElement('input'); input.type = 'checkbox'; input.checked = extra; input.disabled = Boolean(record) && !extra;
            input.onchange = () => {
                ACCOUNT_ROSTER.extras = input.checked ? [...new Set([...ACCOUNT_ROSTER.extras, servant.id])] : ACCOUNT_ROSTER.extras.filter(id => id !== servant.id);
                changeRoster(); renderRosterGrid();
            };
            label.append(input, record ? '已在持有名单' : '手动额外加入'); body.append(label);
        }
        card.append(img, body); grid.append(card);
    }
    if (!grid.childElementCount) grid.textContent = '没有符合条件的从者';
}
function openRosterManager() {
    rosterPreview = null;
    document.getElementById('roster-modal-title').textContent = '可组队从者名单';
    document.getElementById('roster-preview-summary').textContent = '额外名单供所有情况共用；新增从者仍遵守羁绊条件。';
    document.getElementById('roster-confirm').hidden = true;
    document.getElementById('roster-view').disabled = false;
    document.getElementById('roster-search').value = '';
    renderRosterGrid(); document.getElementById('roster-modal').showModal();
}
async function previewRosterImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
        await readImportFile(file);
    } catch (error) { showFlash('导入失败：' + error.message, 'error', 7000); }
    event.target.value = '';
}
function previewRecords(parsed, region) {
        if (!parsed.length) throw new Error('未找到可识别的持有从者。');
        rosterPreview = parsed; previewRegion = String(region).toUpperCase(); rosterPreviewOwner = rosterEpoch;
        document.getElementById('roster-modal-title').textContent = '核对导入的账号从者';
        const high = parsed.filter(r => r.bondRank !== null && r.bondRank >= 9).length;
        const full = parsed.filter(r => r.bondRank !== null && r.bondCap !== null && r.bondRank >= r.bondCap).length;
        const unknown = parsed.filter(r => r.bondRank === null || r.bondCap === null).length;
        document.getElementById('roster-preview-summary').textContent = `识别 ${parsed.length} 位持有从者 · 含羁绊点数 ${parsed.filter(r => r.bondPoints != null).length} 位 · 羁绊 ≥9：${high} 位 · 当前上限已满：${full} 位 · 羁绊信息不完整：${unknown} 位。确认后替换持有名单，保留手动额外名单；不会改变当前筛选开关。`;
        document.getElementById('roster-search').value = ''; document.getElementById('roster-class').value = '';
        document.getElementById('roster-view').disabled = true;
        document.getElementById('roster-confirm').hidden = false;
        renderRosterGrid(); document.getElementById('roster-modal').showModal();
}
const rosterOriginalApplyState = applyState;
applyState = function(state) { rosterOriginalApplyState(state); refreshRosterSummary(); };
const rosterOriginalInit = initApp;
initApp = async function() {
    await rosterOriginalInit();
    const cls = document.getElementById('roster-class');
    CLASS_TRAITS.forEach(item => { const option = document.createElement('option'); option.value = item.name; option.textContent = item.name; cls.append(option); });
    for (const id of ['servant-pool', 'bond-filter']) document.getElementById(id).addEventListener('change', () => { saveState(); refreshRosterSummary(); });
    for (const id of ['no-five-star','results-no-five-star']) {
        document.getElementById(id).addEventListener('change',event => {
            document.getElementById('no-five-star').checked = event.target.checked;
            document.getElementById('results-list').replaceChildren();
            saveState();
            if (document.getElementById('bond-filter').value !== 'below9' && id === 'results-no-five-star') calculate();
        });
    }
    document.getElementById('roster-file').addEventListener('change', previewRosterImport);
    document.getElementById('roster-manage').addEventListener('click', openRosterManager);
    for (const id of ['roster-search', 'roster-class', 'roster-view']) document.getElementById(id).addEventListener('input', renderRosterGrid);
    document.getElementById('server-select').addEventListener('change', refreshRosterSummary);
    document.getElementById('roster-confirm').addEventListener('click', () => {
        if (!rosterPreview || rosterPreviewOwner !== rosterEpoch) { showFlash('账号已切换，请重新导入', 'error'); return; }
        if (CaptureLink.linked()) CaptureLink.disconnect();
        ACCOUNT_ROSTER.servants = rosterPreview;
        const server = document.getElementById("server-select");
        if (["JP","CN"].includes(previewRegion) && server.value !== previewRegion) { server.value = previewRegion; server.dispatchEvent(new Event("change")); }
        ACCOUNT_ROSTER.importedAt = Date.now(); rosterPreview = null;
        changeRoster(); document.getElementById('roster-modal').close();
        document.getElementById('results-list').replaceChildren();
        document.getElementById('results-container').scrollIntoView({block:'start'});
         showFlash('持有从者已导入，筛选开关保持原设置。', 'success');
    });
    await loadAccountRoster();
};
document.addEventListener('DOMContentLoaded', () => document.getElementById('roster-modal').addEventListener('close', () => { rosterPreview = null; }));
