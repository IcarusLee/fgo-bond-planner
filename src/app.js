let ALL_DATA = { servants: [], craftEssences: [], traits: {} };
let SELECTIONS = {
    includeSvt: new Map(),
    bond15Svt: new Set(),
    excludeSvt: new Set(),
    includeCe: new Set(),
    excludeCe: new Set(),
    supportLockCe: new Set(),
    excludeSupportCe: new Set(),
    allowTraits: new Set(),
    selectedEvents: new Set()
};


function getActiveServants(server = document.getElementById('server-select')?.value) {
    if (server !== 'CN') {
        return ALL_DATA.servants;
    }
    const overrides = new Map((ALL_DATA.cnServants || []).map(servant => [servant.id, servant]));
    const unavailable = new Set(ALL_DATA.cnUnavailable || []);
    return ALL_DATA.servants
        .filter(servant => !unavailable.has(servant.id))
        .map(servant => overrides.get(servant.id) || servant);
}

function showFlash(message, type = 'info', duration = 4000) {
    const container = document.getElementById('flash-container');
    const flash = document.createElement('div');
    const icon = type === 'success' ? 'circle-check' : type === 'error' ? 'circle-alert' : 'info';
    flash.className = 'flash-message';
    flash.dataset.type = type;
    flash.setAttribute('role', type === 'error' ? 'alert' : 'status');
    flash.innerHTML = `<i data-lucide="${icon}"></i><span></span>`;
    flash.querySelector('span').textContent = message;

    const close = document.createElement('button');
    close.className = 'flash-close';
    close.type = 'button';
    close.title = '关闭';
    close.setAttribute('aria-label', '关闭通知');
    close.innerHTML = '<i data-lucide="x"></i>';
    flash.appendChild(close);
    container.appendChild(flash);
    refreshIcons();

    let removed = false;
    const remove = () => {
        if (removed) return;
        removed = true;
        flash.classList.add('is-leaving');
        flash.addEventListener('animationend', () => flash.remove(), {once: true});
    };
    close.onclick = remove;
    if (duration > 0) setTimeout(remove, duration);
}

const STAR_TRAITS = {
    0: 400, 1: 401, 2: 402, 3: 403, 4: 404, 5: 405
};

const CLASS_TRAITS = [
    { name: 'Saber', trait: 100 },
    { name: 'Archer', trait: 102 },
    { name: 'Lancer', trait: 101 },
    { name: 'Rider', trait: 103 },
    { name: 'Caster', trait: 104 },
    { name: 'Assassin', trait: 105 },
    { name: 'Berserker', trait: 106 },
    { name: 'Ruler', trait: 108 },
    { name: 'Avenger', trait: 110 },
    { name: 'MoonCancer', trait: 115 },
    { name: 'Shielder', trait: 107 },
    { name: 'Alterego', trait: 109 },
    { name: 'Foreigner', trait: 117 },
    { name: 'Pretender', trait: 120 },
    { name: 'Beast', trait: [132, 129, 124] }
];

let FILTER_STATE = {
    stars: new Set(),
    classes: new Set()
};
let EXCLUDE_SVT_CLASS_FILTER = new Set();

function accountStorageKey(key) { return "fgo-public-v1:" + key; }
const STORAGE_KEY = 'fgo-calc-state';
const SCENARIOS_STORAGE_KEY = 'fgo-calc-scenarios';
let SCENARIO_STORE = null;
const COLLAPSE_SECTION_CONFIG = {
    includeSvt: { containerId: 'include-svt-list', label: '必选从者' },
    excludeSvt: { containerId: 'exclude-svt-panel', label: '排除从者' },
    includeCe: { containerId: 'include-ce-list', label: '必选礼装' },
    excludeCe: { containerId: 'exclude-ce-list', label: '排除礼装' }
};
let UI_STATE = {
    collapsedSections: {
        includeSvt: false,
        excludeSvt: false,
        includeCe: false,
        excludeCe: false
    }
};

function applySectionCollapse(key) {
    const section = COLLAPSE_SECTION_CONFIG[key];
    if (!section) return;
    const container = document.getElementById(section.containerId);
    const toggle = document.querySelector(`.collapse-toggle[data-collapse-key="${key}"]`);
    if (!container || !toggle) return;

    const isCollapsed = !!UI_STATE.collapsedSections[key];
    container.classList.toggle('is-collapsed', isCollapsed);
    toggle.classList.toggle('is-collapsed', isCollapsed);
    toggle.setAttribute('aria-expanded', String(!isCollapsed));

    const actionText = isCollapsed ? '展开' : '收起';
    const tip = `${actionText}${section.label}`;
    toggle.title = tip;
    toggle.setAttribute('aria-label', tip);
}

function toggleSectionCollapse(key) {
    if (!(key in UI_STATE.collapsedSections)) return;
    UI_STATE.collapsedSections[key] = !UI_STATE.collapsedSections[key];
    applySectionCollapse(key);
    saveState();
}

function initCollapseToggles() {
    document.querySelectorAll('.collapse-toggle').forEach(toggle => {
        const key = toggle.dataset.collapseKey;
        if (!key || !(key in UI_STATE.collapsedSections)) return;
        toggle.addEventListener('click', () => toggleSectionCollapse(key));
        applySectionCollapse(key);
    });
}

function renderExcludeSvtClassFilters() {
    const container = document.getElementById('exclude-svt-class-filters');
    if (!container) return;
    container.innerHTML = '';

    const label = document.createElement('span');
    label.className = 'exclude-svt-filter-label';
    label.textContent = '职阶筛选:';
    container.appendChild(label);

    const bronzeAll = document.createElement('img');
    bronzeAll.src = portableIcon('铜卡All.png');
    bronzeAll.className = 'exclude-filter-icon-btn';
    bronzeAll.title = '全部取消';
    bronzeAll.onclick = () => {
        EXCLUDE_SVT_CLASS_FILTER.clear();
        renderExcludeSvtClassFilters();
        renderSelectionList('svt', 'exclude');
        saveState();
    };
    container.appendChild(bronzeAll);

    const goldAll = document.createElement('img');
    goldAll.src = portableIcon('金卡All.png');
    goldAll.className = 'exclude-filter-icon-btn';
    goldAll.title = '全选';
    goldAll.onclick = () => {
        CLASS_TRAITS.forEach(c => {
            if (Array.isArray(c.trait)) c.trait.forEach(t => EXCLUDE_SVT_CLASS_FILTER.add(t));
            else EXCLUDE_SVT_CLASS_FILTER.add(c.trait);
        });
        renderExcludeSvtClassFilters();
        renderSelectionList('svt', 'exclude');
        saveState();
    };
    container.appendChild(goldAll);

    CLASS_TRAITS.forEach(({name, trait}) => {
        const isSelected = Array.isArray(trait) ? trait.every(t => EXCLUDE_SVT_CLASS_FILTER.has(t)) : EXCLUDE_SVT_CLASS_FILTER.has(trait);
        const img = document.createElement('img');
        img.className = 'exclude-filter-icon-btn';
        img.src = portableIcon(`${isSelected ? '金卡' : '铜卡'}${name}.png`);
        img.title = name;
        img.onclick = () => {
            if (isSelected) {
                if (Array.isArray(trait)) trait.forEach(t => EXCLUDE_SVT_CLASS_FILTER.delete(t));
                else EXCLUDE_SVT_CLASS_FILTER.delete(trait);
            } else {
                if (Array.isArray(trait)) trait.forEach(t => EXCLUDE_SVT_CLASS_FILTER.add(t));
                else EXCLUDE_SVT_CLASS_FILTER.add(trait);
            }
            renderExcludeSvtClassFilters();
            renderSelectionList('svt', 'exclude');
            saveState();
        };
        container.appendChild(img);
    });
}

function getSupportLimitValue() {
    const raw = parseInt(document.getElementById('support-limit').value, 10);
    if (Number.isNaN(raw)) return 1;
    return Math.max(0, raw);
}

function isSupportCandidateCe(ce) {
    if (!ce) return false;
    const server = document.getElementById('server-select').value;
    if (ce.server === 'JP' && server !== 'JP') {
        return false;
    }
    if (ce.id === 9403520 || ce.id === 9401970) {
        return true;
    }
    const filters = ce.filters || [];
    return filters.some(f => {
        const effect = Array.isArray(f) ? f[1] : (f.effect ?? f.Effect);
        return Number(effect) >= 20;
    });
}

function refreshSupportLockLimitText() {
    const el = document.getElementById('support-lock-limit-text');
    if (!el) return;
    el.textContent = String(getSupportLimitValue());
}

function enforceSupportLockLimit(showAlert = false) {
    const limit = getSupportLimitValue();
    if (SELECTIONS.supportLockCe.size <= limit) return false;
    const ids = Array.from(SELECTIONS.supportLockCe);
    SELECTIONS.supportLockCe = new Set(ids.slice(0, limit));
    renderSelectionList('ce', 'supportLock');
    if (showAlert) {
        alert(`锁定助战礼装最多只能保留 ${limit} 个，已自动截断。`);
    }
    return true;
}

function isCeVisibleOnServer(ce) {
    if (!ce) return false;
    const server = document.getElementById('server-select').value;
    return ce.server !== 'JP' || server === 'JP';
}

function pruneInvalidSelectionsByServer() {
    let changed = false;
    const server = document.getElementById('server-select').value;

    for (const setKey of ['supportLockCe', 'excludeSupportCe', 'includeCe', 'excludeCe']) {
        for (const id of Array.from(SELECTIONS[setKey])) {
            const ce = ALL_DATA.craftEssences.find(item => item.id === id);
            if (!ce || (ce.server === 'JP' && server !== 'JP')) {
                SELECTIONS[setKey].delete(id);
                changed = true;
            }
        }
    }

    const availableServants = new Set(getActiveServants().map(servant => servant.id));
    for (const id of Array.from(SELECTIONS.includeSvt.keys())) {
        const servant = getActiveServants().find(item => item.id === id);
        const diffKey = SELECTIONS.includeSvt.get(id);
        if (!servant || !servant.diff[diffKey]) {
            SELECTIONS.includeSvt.delete(id);
            SELECTIONS.bond15Svt.delete(id);
            changed = true;
        }
    }
    for (const id of Array.from(SELECTIONS.excludeSvt)) {
        if (!availableServants.has(id)) {
            SELECTIONS.excludeSvt.delete(id);
            changed = true;
        }
    }

    if (changed) {
        renderSelectionList('ce', 'include');
        renderSelectionList('ce', 'exclude');
        renderSelectionList('ce', 'supportLock');
        renderSelectionList('ce', 'excludeSupport');
        renderSelectionList('svt', 'include');
        renderSelectionList('svt', 'exclude');
    }

    return changed;
}

function getSelectionKey(type, list) {
    if (type === 'ce' && list === 'supportLock') {
        return 'supportLockCe';
    }
    if (type === 'ce' && list === 'excludeSupport') {
        return 'excludeSupportCe';
    }
    return `${list}${type.charAt(0).toUpperCase() + type.slice(1)}`;
}

function getSelectionContainerId(type, list) {
    if (type === 'ce' && list === 'supportLock') {
        return 'support-lock-ce-list';
    }
    if (type === 'ce' && list === 'excludeSupport') {
        return 'exclude-support-ce-list';
    }
    return `${list}-${type}-list`;
}

function buildState() {
    return {
        config: {
            costLimit: document.getElementById('cost-limit').value,
            svtLimit: document.getElementById('svt-limit').value,
            ceLimit: document.getElementById('ce-limit').value,
            supportLimit: document.getElementById('support-limit').value,
            baseBond: document.getElementById('base-bond').value,
            server: document.getElementById('server-select').value,
            enableEventBonus: document.getElementById('enable-event-bonus').checked,
            frontMode: document.getElementById('front-mode').value,
            frontLock: document.getElementById('front-lock').checked,
            servantPool: document.getElementById('servant-pool').value,
            noFiveStar: document.getElementById('no-five-star').checked,
            bondFilter: document.getElementById('bond-filter').value,
        },
        selections: {
            includeSvt: Array.from(SELECTIONS.includeSvt.entries()),
            bond15Svt: Array.from(SELECTIONS.bond15Svt).filter(id => SELECTIONS.includeSvt.has(id)),
            excludeSvt: Array.from(SELECTIONS.excludeSvt),
            includeCe: Array.from(SELECTIONS.includeCe),
            excludeCe: Array.from(SELECTIONS.excludeCe),
            supportLockCe: Array.from(SELECTIONS.supportLockCe),
            excludeSupportCe: Array.from(SELECTIONS.excludeSupportCe),
            allowTraits: Array.from(SELECTIONS.allowTraits),
            selectedEvents: Array.from(SELECTIONS.selectedEvents),
        },
        ui: {
            collapsedSections: { ...UI_STATE.collapsedSections },
            excludeSvtClassFilters: Array.from(EXCLUDE_SVT_CLASS_FILTER)
        }
    };
}

function makeScenarioId() {
    return `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createScenarioStore(initialState) {
    const id = makeScenarioId();
    return {
        version: 1,
        activeId: id,
        scenarios: [{ id, name: '情况 1', state: initialState, updatedAt: Date.now() }]
    };
}

function initializeScenarioStore() {
    if (SCENARIO_STORE) return;
    try {
        const saved = JSON.parse(localStorage.getItem(accountStorageKey(SCENARIOS_STORAGE_KEY)));
        if (saved && Array.isArray(saved.scenarios) && saved.scenarios.length > 0) {
            SCENARIO_STORE = saved;
            if (!SCENARIO_STORE.scenarios.some(scenario => scenario.id === SCENARIO_STORE.activeId)) {
                SCENARIO_STORE.activeId = SCENARIO_STORE.scenarios[0].id;
            }
            return;
        }
    } catch (error) {
        console.error('Failed to load saved scenarios:', error);
    }

    let legacyState = null;
    try { legacyState = JSON.parse(localStorage.getItem(accountStorageKey(STORAGE_KEY))); } catch (error) {}
    SCENARIO_STORE = createScenarioStore(legacyState || buildState());
    localStorage.setItem(accountStorageKey(SCENARIOS_STORAGE_KEY), JSON.stringify(SCENARIO_STORE));
}

function getActiveScenario() {
    initializeScenarioStore();
    return SCENARIO_STORE.scenarios.find(scenario => scenario.id === SCENARIO_STORE.activeId) || SCENARIO_STORE.scenarios[0];
}

function persistScenarioStore() {
    localStorage.setItem(accountStorageKey(SCENARIOS_STORAGE_KEY), JSON.stringify(SCENARIO_STORE));
}

function saveState() {
    cancelCalculation("条件已改变，请重新计算");
    refreshRosterSummary();
    initializeScenarioStore();
    const state = buildState();
    if (LAST_RESULT_STATE && (LAST_RESULT_STATE.config?.svtLimit !== state.config.svtLimit ||
        ['includeSvt','excludeSvt','bond15Svt'].some(key =>
            JSON.stringify(LAST_RESULT_STATE.selections?.[key]) !== JSON.stringify(state.selections[key])))) {
        document.getElementById('results-list').replaceChildren();
        LAST_RESULT_STATE = null;
    }
    const activeScenario = getActiveScenario();
    activeScenario.state = state;
    activeScenario.updatedAt = Date.now();
    persistScenarioStore();

    localStorage.setItem(accountStorageKey(STORAGE_KEY), JSON.stringify(state));
    document.dispatchEvent(new Event('fgo-calculator-settings'));
}

function applyState(state) {
    cancelCalculation("情况已切换，请重新计算");
    document.dispatchEvent(new Event('fgo-calculator-settings'));
    if (!state) return;
    try {
        document.getElementById('servant-pool').value = ['all','owned'].includes(state.config?.servantPool) ? state.config.servantPool : 'all';
        document.getElementById('no-five-star').checked = state.config?.noFiveStar === true;
        document.getElementById('bond-filter').value = ['none','below9','notFull'].includes(state.config?.bondFilter) ? state.config.bondFilter : 'none';
        document.getElementById('front-mode').value = ['supportFront','supportBack','off'].includes(state.config?.frontMode) ? state.config.frontMode : 'supportFront';
        document.getElementById('front-lock').checked = Boolean(state.config?.frontLock);
        if (state.config) {
            if (state.config.costLimit !== undefined) document.getElementById('cost-limit').value = state.config.costLimit;
            if (state.config.svtLimit !== undefined) document.getElementById('svt-limit').value = state.config.svtLimit;
            if (state.config.ceLimit !== undefined) document.getElementById('ce-limit').value = state.config.ceLimit;
            if (state.config.supportLimit !== undefined) document.getElementById('support-limit').value = state.config.supportLimit;
            if (state.config.baseBond !== undefined) document.getElementById('base-bond').value = state.config.baseBond;
            if (state.config.server !== undefined) document.getElementById('server-select').value = state.config.server;
            if (state.config.enableEventBonus !== undefined) document.getElementById('enable-event-bonus').checked = state.config.enableEventBonus;
        }
        if (state.selections) {
            if (state.selections.includeSvt) SELECTIONS.includeSvt = new Map(state.selections.includeSvt);
            SELECTIONS.bond15Svt = new Set((state.selections.bond15Svt || []).filter(id => SELECTIONS.includeSvt.has(id)));
            if (state.selections.excludeSvt) SELECTIONS.excludeSvt = new Set(state.selections.excludeSvt);
            if (state.selections.includeCe) SELECTIONS.includeCe = new Set(state.selections.includeCe);
            if (state.selections.excludeCe) SELECTIONS.excludeCe = new Set(state.selections.excludeCe);
            if (state.selections.supportLockCe) SELECTIONS.supportLockCe = new Set(state.selections.supportLockCe);
            if (state.selections.excludeSupportCe) SELECTIONS.excludeSupportCe = new Set(state.selections.excludeSupportCe);
            if (state.selections.allowTraits) SELECTIONS.allowTraits = new Set(state.selections.allowTraits);
            if (state.selections.selectedEvents) SELECTIONS.selectedEvents = new Set(state.selections.selectedEvents);

            renderMainClassFilters();
            renderSelectionList('svt', 'include');
            renderSelectionList('svt', 'exclude');
            renderSelectionList('ce', 'include');
            renderSelectionList('ce', 'exclude');
            renderSelectionList('ce', 'supportLock');
            renderSelectionList('ce', 'excludeSupport');
            renderEventSelection();
        }
        if (state.ui && state.ui.collapsedSections && typeof state.ui.collapsedSections === 'object') {
            Object.keys(UI_STATE.collapsedSections).forEach(key => {
                if (typeof state.ui.collapsedSections[key] === 'boolean') {
                    UI_STATE.collapsedSections[key] = state.ui.collapsedSections[key];
                }
            });
        }
        if (state.ui && Array.isArray(state.ui.excludeSvtClassFilters)) {
            EXCLUDE_SVT_CLASS_FILTER = new Set(
                state.ui.excludeSvtClassFilters.filter(t => Number.isInteger(t))
            );
        }
        renderExcludeSvtClassFilters();
        try { renderSelectionList('svt', 'exclude'); } catch(e){}
        Object.keys(UI_STATE.collapsedSections).forEach(applySectionCollapse);
    } catch (e) {
        console.error('Failed to load state:', e);
    }
}

function loadState() {
    initializeScenarioStore();
    applyState(getActiveScenario().state);

}

async function initApp() {
    lucide.createIcons();
    initCollapseToggles();
    renderExcludeSvtClassFilters();

    // 为所有基础配置输入添加自动保存
    ['cost-limit', 'svt-limit', 'ce-limit', 'support-limit', 'base-bond', 'server-select', 'enable-event-bonus', 'front-mode', 'front-lock'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', () => {
                if (id === 'server-select') {
                    SELECTIONS.selectedEvents.clear();
                    renderEventSelection(true);
                    if (pruneInvalidSelectionsByServer()) {
                        saveState();
                    }
                } else if (id === 'enable-event-bonus') {
                    renderEventSelection(el.checked);
                } else if (id === 'support-limit') {
                    refreshSupportLockLimitText();
                    enforceSupportLockLimit(true);
                }
                // Update bonus display
                try { renderSelectionList('svt', 'include'); } catch(e){}
                try { renderSelectionList('svt', 'exclude'); } catch(e){}
                saveState();
            });
            if (el.type === 'number' || el.type === 'text') {
                el.addEventListener('input', saveState);
                if (id === 'support-limit') {
                    el.addEventListener('input', refreshSupportLockLimitText);
                }
            }
        }
    });

    initializeScenarioStore();
    try {
        ALL_DATA = withPortraits(resources.catalog);
        if (ALL_DATA.dataUpdatedAt > 0) {
            const updatedAt = new Date(ALL_DATA.dataUpdatedAt * 1000);
            const label = document.getElementById('data-updated-at');
            label.textContent = `数据源更新于 ${updatedAt.toLocaleString('zh-CN', {hour12: false})}`;
            label.hidden = false;
        }
        ALL_DATA.servants.sort((a, b) => a.id - b.id);
        ALL_DATA.cnServants = ALL_DATA.cnServants || [];
        ALL_DATA.cnServants.sort((a, b) => a.id - b.id);
        ALL_DATA.craftEssences.sort((a, b) => a.id - b.id);

       // 加载持久化状态
       loadState();
       refreshSupportLockLimitText();
       const lockChanged = pruneInvalidSelectionsByServer() || enforceSupportLockLimit();
       if (lockChanged) {
           saveState();
       }

       renderMainClassFilters();
       renderEventSelection();
    } catch (error) {
        console.error('Failed to load data:', error);
        showFlash('数据加载失败，请重新下载完整的 HTML。', 'error', 6000);
    }
}

function hideAppLoading() {
    const loading = document.getElementById('app-loading');
    if (!loading) return;
    loading.classList.add('is-leaving');
    setTimeout(() => loading.remove(), 200);
}

document.addEventListener('DOMContentLoaded', () => {
    initApp().catch(error => {
        console.error('Failed to initialize app:', error);
        showFlash('页面初始化失败，请刷新后重试。', 'error', 6000);
    }).finally(hideAppLoading);
});

// --- 职阶筛选逻辑 ---
function toggleEventSelection() {
    const enabled = document.getElementById('enable-event-bonus').checked;
    const details = document.getElementById('event-selection-details');
    details.style.display = enabled ? 'block' : 'none';
    if (enabled) {
        renderEventSelection(true);
    }
}

function renderEventSelection(autoSelect = false) {
    const enabled = document.getElementById('enable-event-bonus').checked;
    const server = document.getElementById('server-select').value;
    const details = document.getElementById('event-selection-details');
    const container = document.getElementById('event-checkboxes-container');

    details.style.display = enabled ? 'block' : 'none';
    if (!enabled) return;

    // Extract unique events for current server
    const eventsMap = new Map();
    getActiveServants().forEach(svt => {
        const bonuses = svt.event_bonuses ? svt.event_bonuses[server] : [];
        const extraBonuses = svt.event_extra_bonuses ? svt.event_extra_bonuses[server] : [];
        [...bonuses, ...extraBonuses].forEach(b => {
            eventsMap.set(b.id, b.name);
        });
    });

    container.innerHTML = '';
    if (eventsMap.size === 0) {
        container.innerHTML = '<p style="font-size: 0.8rem; color: var(--pico-muted-color); margin: 0;">当前服务器无进行中的活动数据。</p>';
        return;
    }

    // Check if we need to auto-select all
    const hasHistory = localStorage.getItem(accountStorageKey(STORAGE_KEY)) !== null;
    if ((autoSelect || !hasHistory) && SELECTIONS.selectedEvents.size === 0) {
        eventsMap.forEach((_, id) => SELECTIONS.selectedEvents.add(id));
    }

    // Controls
    const controls = document.createElement('div');
    controls.style.gridColumn = '1 / -1';
    controls.style.marginBottom = '0.5rem';
    controls.style.display = 'flex';
    controls.style.gap = '8px';

    const btnAll = document.createElement('button');
    btnAll.className = 'outline secondary';
    btnAll.style.padding = '2px 8px';
    btnAll.style.fontSize = '0.75rem';
    btnAll.textContent = '全选';
    btnAll.onclick = (e) => {
        e.preventDefault();
        eventsMap.forEach((_, id) => SELECTIONS.selectedEvents.add(id));
        renderEventSelection();
        try { renderSelectionList('svt', 'include'); } catch(e){}
        try { renderSelectionList('svt', 'exclude'); } catch(e){}
        saveState();
    };

    const btnNone = document.createElement('button');
    btnNone.className = 'outline secondary';
    btnNone.style.padding = '2px 8px';
    btnNone.style.fontSize = '0.75rem';
    btnNone.textContent = '全不选';
    btnNone.onclick = (e) => {
        e.preventDefault();
        SELECTIONS.selectedEvents.clear();
        renderEventSelection();
        try { renderSelectionList('svt', 'include'); } catch(e){}
        try { renderSelectionList('svt', 'exclude'); } catch(e){}
        saveState();
    };

    controls.appendChild(btnAll);
    controls.appendChild(btnNone);
    container.appendChild(controls);

    const sortedEvents = Array.from(eventsMap.entries()).sort((a, b) => b[0] - a[0]);

    sortedEvents.forEach(([id, name]) => {
        const label = document.createElement('label');
        label.style.display = 'flex';
        label.style.alignItems = 'center';
        label.style.gap = '8px';
        // label.style.marginBottom = '0';
        label.style.fontSize = '0.75rem';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = SELECTIONS.selectedEvents.has(id);

        input.onchange = (e) => {
            if (e.target.checked) SELECTIONS.selectedEvents.add(id);
            else SELECTIONS.selectedEvents.delete(id);
            saveState();
            // Update bonus display if needed
            try { renderSelectionList('svt', 'include'); } catch(e){}
            try { renderSelectionList('svt', 'exclude'); } catch(e){}
        };

        label.appendChild(input);
        const nameSpan = document.createElement('span');
        nameSpan.textContent = name;
        nameSpan.style.whiteSpace = 'nowrap';
        nameSpan.style.overflow = 'hidden';
        nameSpan.style.textOverflow = 'ellipsis';
        label.appendChild(nameSpan);
        container.appendChild(label);
    });
}

function renderMainClassFilters() {
    const container = document.getElementById('main-class-filters');
    if (!container) return;
    container.innerHTML = '';

    // Bronze All (Clear)
    const bronzeAll = document.createElement('img');
    bronzeAll.src = portableIcon('铜卡All.png');
    bronzeAll.className = 'class-icon-btn';
    bronzeAll.title = '全部取消';
    bronzeAll.onclick = () => {
        SELECTIONS.allowTraits.clear();
        renderMainClassFilters();
        saveState();
    };
    container.appendChild(bronzeAll);

    // Gold All (Select All)
    const goldAll = document.createElement('img');
    goldAll.src = portableIcon('金卡All.png');
    goldAll.className = 'class-icon-btn';
    goldAll.title = '全选';
    goldAll.onclick = () => {
        CLASS_TRAITS.forEach(c => {
            if (Array.isArray(c.trait)) c.trait.forEach(t => SELECTIONS.allowTraits.add(t));
            else SELECTIONS.allowTraits.add(c.trait);
        });
        renderMainClassFilters();
        saveState();
    };
    container.appendChild(goldAll);

    // Individual classes
    CLASS_TRAITS.forEach(({name, trait}) => {
        const isSelected = Array.isArray(trait) ? trait.every(t => SELECTIONS.allowTraits.has(t)) : SELECTIONS.allowTraits.has(trait);
        const img = document.createElement('img');
        img.className = 'class-icon-btn';
        img.src = portableIcon(`${isSelected ? '金卡' : '铜卡'}${name}.png`);
        img.title = name;
        img.onclick = () => {
            if (isSelected) {
                if (Array.isArray(trait)) trait.forEach(t => SELECTIONS.allowTraits.delete(t));
                else SELECTIONS.allowTraits.delete(trait);
            } else {
                if (Array.isArray(trait)) trait.forEach(t => SELECTIONS.allowTraits.add(t));
                else SELECTIONS.allowTraits.add(trait);
            }
            renderMainClassFilters();
            saveState();
        };
        container.appendChild(img);
    });
}

function openSvtDiffModal(svt) {
    const grid = document.getElementById('svt-diff-modal-grid');
    grid.innerHTML = '';
    document.getElementById('svt-diff-modal-title').textContent = `为 ${svt.name} 选择形态`;

    const baseEntry = svt.diff.default
        ? ['default', svt.diff.default]
        : Object.entries(svt.diff)[0];
    const baseTraits = new Set(baseEntry?.[1]?.traits || []);

    for (const [diffKey, detail] of Object.entries(svt.diff)) {
        const name = detail.name === '默认' ? svt.name : `${svt.name} (${detail.name})`;
        const div = createAvatar(svt.id, name, detail.img, () => {
            addSvtWithDiff(svt.id, diffKey);
        });
        div.appendChild(createSvtTraitDiff(detail.traits || [], baseTraits, diffKey === baseEntry?.[0]));
        addServantChoice(div,svt,detail,'选择形态');
        grid.appendChild(div);
    }
    refreshIcons();
    document.getElementById('svt-diff-modal').showModal();
}

function createSvtTraitDiff(traits, baseTraits, isBase) {
    const container = document.createElement('div');
    container.className = 'svt-trait-diff';
    if (isBase) {
        const text = document.createElement('span');
        text.className = 'svt-trait-diff-empty';
        text.textContent = '基准形态';
        container.appendChild(text);
        return container;
    }

    const traitSet = new Set(traits);
    const added = traits.filter(id => !baseTraits.has(id));
    const removed = [...baseTraits].filter(id => !traitSet.has(id));
    if (added.length === 0 && removed.length === 0) {
        const text = document.createElement('span');
        text.className = 'svt-trait-diff-empty';
        text.textContent = '特性无变化';
        container.appendChild(text);
        return container;
    }

    appendSvtTraitDiffRow(container, '新增', added, 'is-added');
    appendSvtTraitDiffRow(container, '缺少', removed, 'is-removed');
    return container;
}

function appendSvtTraitDiffRow(container, labelText, traitIds, className) {
    if (traitIds.length === 0) return;
    const row = document.createElement('div');
    row.className = 'svt-trait-diff-row';
    const label = document.createElement('span');
    label.className = 'svt-trait-diff-label';
    label.textContent = `${labelText}:`;
    row.appendChild(label);

    traitIds.map(id => ALL_DATA.traits[id] || `特性 ${id}`)
        .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
        .forEach(name => {
            const tag = document.createElement('span');
            tag.className = `svt-trait-diff-tag ${className}`;
            tag.textContent = name;
            row.appendChild(tag);
        });
    container.appendChild(row);
}

function closeSvtDiffModal() {
    document.getElementById('svt-diff-modal').close();
}


function servantIdentity(servant, detail) {
    const traits = detail?.traits || [];
    const stars = Object.keys(STAR_TRAITS).filter(n => traits.includes(STAR_TRAITS[n]));
    const cls = CLASS_TRAITS.find(c => [c.trait].flat().some(t => traits.includes(t)))?.name
        || traits.map(t => ALL_DATA.traits?.[t]).find(label => label?.startsWith('职阶:'))?.slice(3);
    return {name:servant.name, stars, cls};
}

function showServantInfo(servant, detail) {
    const {name, stars, cls} = servantIdentity(servant,detail);
    document.getElementById('servant-info-name').textContent = name;
    document.getElementById('servant-info-stars').textContent = stars.length ? stars.map(n => '★' + n).join(' / ') : '未知';
    document.getElementById('servant-info-class').textContent = cls || '未知';
    document.getElementById('servant-info').showModal();
}

function bindServantPortrait(node, servant, detail) {
    node.classList.add('servant-portrait');
    node.tabIndex = 0;
    node.setAttribute('role','button');
    node.setAttribute('aria-label','查看' + servant.name + '的星级和职阶');
    node.setAttribute('aria-haspopup','dialog');
    node.onclick = event => {
        event.stopPropagation();
        showServantInfo(servant,detail);
    };
    node.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) node.click();
        }
    };
}

function addServantChoice(card, servant, detail, label) {
    bindServantPortrait(card.querySelector('img'),servant,detail);
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'outline choose-servant';
    select.textContent = label;
    select.setAttribute('aria-label',label + ' · ' + servant.name);
    // The button and name use the existing card action. The portrait only opens details.
    card.append(select);
    return select;
}

// --- 列表管理 ---
function setServantRule(id, list, diff = 'default') {
    if (list === 'include') {
        if (SELECTIONS.excludeSvt.delete(id)) renderSelectionList('svt','exclude');
        SELECTIONS.includeSvt.set(id, diff);
    } else {
        SELECTIONS.bond15Svt.delete(id);
        if (SELECTIONS.includeSvt.delete(id)) renderSelectionList('svt','include');
        SELECTIONS.excludeSvt.add(id);
    }
    document.dispatchEvent(new CustomEvent('fgo-servant-rule',{detail:id}));
    renderSelectionList('svt', list);
    saveState();
}

function addSvtWithDiff(id, diffKey) {
    setServantRule(id, 'include', diffKey);
    closeSvtDiffModal();
    populateModalGrid(document.getElementById('modal-search').value);
}

function removeItem(type, list, id) {
    const key = getSelectionKey(type, list);
    if (type === 'svt' && list === 'include') {
        SELECTIONS.includeSvt.delete(id);
        SELECTIONS.bond15Svt.delete(id);
    } else {
        SELECTIONS[key].delete(id);
    }
    renderSelectionList(type, list);
    saveState();
}

function setBond15(id, enabled) {
    if (enabled && SELECTIONS.includeSvt.has(id)) {
        SELECTIONS.bond15Svt.add(id);
        SELECTIONS.excludeSvt.delete(id);
        renderSelectionList('svt', 'exclude');
    } else SELECTIONS.bond15Svt.delete(id);
    renderSelectionList('svt', 'include');
    saveState();
}
function importedBond15() {
    const known = new Set(ACCOUNT_ROSTER.servants.filter(r => r.bondRank === 15 && (r.bondCap === 15 || r.bondCap == null)).map(r => r.id));
    return [...SELECTIONS.includeSvt.keys()].filter(id => known.has(id) && !SELECTIONS.bond15Svt.has(id));
}
function updateBondControls() {
    document.getElementById('mark-15').hidden = !importedBond15().length;
    document.getElementById('bond15-help').hidden = !SELECTIONS.includeSvt.size;
}
function markImportedBond15() {
    const ids = importedBond15();
    if (!ids.length) { showFlash('当前必选从者中没有已导入的满15绊记录', 'info'); return; }
    for (const id of ids) { SELECTIONS.bond15Svt.add(id); SELECTIONS.excludeSvt.delete(id); }
    renderSelectionList('svt', 'include');
    renderSelectionList('svt', 'exclude');
    saveState();
}
function renderSelectionList(type, list) {
    if (type === "svt" && list === "include") updateBondControls();
    const key = getSelectionKey(type, list);
    const container = document.getElementById(getSelectionContainerId(type, list));
    if (!container) return;
    container.innerHTML = '';
    const items = type === 'svt' ? getActiveServants() : ALL_DATA.craftEssences;

    const selection = (type === 'svt' && list === 'include') ?
        Array.from(SELECTIONS.includeSvt.keys()) :
        SELECTIONS[key];

    selection.forEach(id => {
        const item = items.find(i => i.id === id);
        if (item) {
            if (type === 'svt' && list === 'exclude' && EXCLUDE_SVT_CLASS_FILTER.size > 0) {
                const detail = item.diff.default || Object.values(item.diff)[0];
                if (!detail || !detail.traits || !detail.traits.some(t => EXCLUDE_SVT_CLASS_FILTER.has(t))) {
                    return;
                }
            }
            let img, name;
            if (type === 'svt' && list === 'include') {
                const diffKey = SELECTIONS.includeSvt.get(id);
                const detail = item.diff[diffKey];
                img = detail.img;
                name = detail.name === '默认' ? item.name : `${item.name} (${detail.name})`;
            } else {
                img = type === 'svt' ? item.diff.default.img : item.img;
                name = item.name;
            }
            const div = createAvatar(id, name, img, null, () => removeItem(type, list, id), type === 'ce');
            if (type === 'svt' && list === 'include') {
                const remove = div.querySelector('.remove-btn');
                remove.title = '取消必选';
                remove.setAttribute('aria-label',name + ' · 取消必选从者');
            }
            if (type === 'svt') {
                const form = list === 'include' ? SELECTIONS.includeSvt.get(id) : 'default';
                bindServantPortrait(div.querySelector('img'),item,item.diff[form] || item.diff.default);
                renderEventBonuses(div, item);
                if (list === 'include') {
                    const label = document.createElement('label');
                    label.className = 'bond15-control';
                    const check = document.createElement('input');
                    check.type = 'checkbox'; check.checked = SELECTIONS.bond15Svt.has(id);
                    check.setAttribute('aria-label', '将' + item.name + '标记为满15绊');
                    check.onchange = () => setBond15(id, check.checked);
                    label.append(check, '15绊 +25%');
                    div.appendChild(label);
                }
            }
            container.appendChild(div);
        }
    });
    refreshIcons();
}

// --- 计算逻辑 ---
function buildCalculationParameters(state, excluded = new Set()) {
    const params = new URLSearchParams();
    appendRosterParameters(params, state, excluded);
    params.append('costlimit', state.config.costLimit);
    params.append('svtlimit', state.config.svtLimit);
    params.append('celimit', state.config.ceLimit);
    params.append('supportlimit', state.config.supportLimit);
    params.append('basebond', state.config.baseBond);
    params.append('server', state.config.server);
    params.append('enable_event_bonus', state.config.enableEventBonus);
    params.append('frontmode', state.config.frontMode || 'supportFront');
    params.append('frontlock', Boolean(state.config.frontLock));
    state.selections.selectedEvents.forEach(id => params.append('selected_events', id));

    state.selections.allowTraits.forEach(id => params.append('allowtraits', id));
    state.selections.includeSvt.forEach(([id, diff]) => {
        params.append('includesvt', id);
        params.append('includesvtdiff', diff);
    });
    const requiredIds = new Set(state.selections.includeSvt.map(([id]) => id));
    (state.selections.bond15Svt || []).filter(id => requiredIds.has(id)).forEach(id => params.append('bond15svt', id));
    state.selections.excludeSvt.forEach(id => params.append('excludesvt', id));
    state.selections.includeCe.forEach(id => params.append('includece', id));
    state.selections.excludeCe.forEach(id => params.append('excludece', id));
    const supportLimit = Number.parseInt(state.config.supportLimit, 10);
    if (state.selections.supportLockCe.length > (Number.isNaN(supportLimit) ? 1 : Math.max(0, supportLimit))) {
        throw new Error('锁定助战礼装数量不能超过助战礼装数量');
    }
    state.selections.supportLockCe.forEach(id => params.append('includesupportce', id));
    state.selections.excludeSupportCe.forEach(id => params.append('excludesupportce', id));
    return params;
}

async function calculate() {
    const btn = document.getElementById('calculate-btn');
    btn.setAttribute('aria-busy', 'true');
    if (calculationController) return;
    const controller = new AbortController();
    calculationController = controller;
    btn.disabled = true;
    document.getElementById('cancel-calculate').hidden = false;
    const started = performance.now();
    calculationTicker = setInterval(() => { document.getElementById('calculation-elapsed').textContent = '已用 ' + ((performance.now() - started) / 1000).toFixed(1) + ' 秒'; }, 100);
    setCalculationStage('准备计算…');
    btn.textContent = '计算中…';

    try {
        const resultState = buildState();
        const params = buildCalculationParameters(resultState);

        const requestStarted = performance.now();
        const response = await solveRequest({
            method: 'POST',
            signal: controller.signal,
            body: params
        });
        const results = await response.json();
        if (controller.signal.aborted) throw new DOMException('计算已取消', 'AbortError');
        const requestDuration = performance.now() - requestStarted;
        if (!response.ok) {
            throw new Error(results.error || `Server error: ${response.statusText}`);
        }
        const backendDuration = Number(results.duration) || 0;
        const networkDuration = Math.max(0, requestDuration - backendDuration);
        LAST_RESULT_STATE = resultState;
        renderResults(results.teams, backendDuration, networkDuration, results.timings);
        setCalculationStage(results.timings?.cached ? '完成，复用相同条件的结果' : '计算完成');
    } catch (error) {
        if (error.name !== 'AbortError') {
            setCalculationStage('计算失败');
            showFlash('计算失败：' + error.message, 'error', 7000);
        }
    } finally {
        clearInterval(calculationTicker);
        calculationController = null;
        btn.disabled = false;
        document.getElementById('cancel-calculate').hidden = true;
        btn.removeAttribute('aria-busy');
        btn.textContent = '开始计算';
    }
}

function renderEventBonuses(div, svt) {
    const enableEventBonus = document.getElementById('enable-event-bonus').checked;
    const server = document.getElementById('server-select').value;
    if (enableEventBonus) {
        let bonuses = svt.event_bonuses ? svt.event_bonuses[server] : [];
        let extraBonuses = svt.event_extra_bonuses ? svt.event_extra_bonuses[server] : [];

        // Filter based on selected events
        bonuses = bonuses.filter(b => SELECTIONS.selectedEvents.has(b.id));
        extraBonuses = extraBonuses.filter(b => SELECTIONS.selectedEvents.has(b.id));

        if ((bonuses && bonuses.length > 0) || (extraBonuses && extraBonuses.length > 0)) {
            const bonusContainer = document.createElement('div');
            bonusContainer.className = 'event-bonus-container';

            bonuses.forEach(b => {
                const item = document.createElement('div');
                item.className = 'event-bonus-item';
                item.innerHTML = `<span class="event-bonus-val">+${b.bonus}%</span><span class="event-bonus-name" title="${b.name}">${b.name}</span>`;
                bonusContainer.appendChild(item);
            });

            extraBonuses.forEach(b => {
                const item = document.createElement('div');
                item.className = 'event-bonus-item';
                item.style.border = '1px solid var(--pico-secondary)';
                // Temporary logic change: convert independent multiplier back to additive percent
                // In UI it shows as +20% instead of x1.2
                const percentBonus = Math.round((b.bonus / 100 - 1) * 100);
                item.innerHTML = `<span class="event-bonus-val" style="background:var(--pico-secondary)">+${percentBonus}%</span><span class="event-bonus-name" title="${b.name}">${b.name}</span>`;
                bonusContainer.appendChild(item);
            });
            div.appendChild(bonusContainer);
        }
    }
}

// The support CE count is independent of the number of servant slots.
function teamSlotSummary(config, own, fixed) {
    const limit = Number(config.svtLimit);
    if (fixed > limit) return '必选 ' + fixed + ' 位，已超过自有从者上限 ' + limit + ' 位';
    const support = limit === 5 || (limit < 5 && config.frontMode === 'supportFront') ? 1 : 0;
    const parts = ['必选 ' + fixed, '轮换 ' + (own - fixed)];
    if (support) parts.push('助战 1');
    const empty = 6 - own - support;
    if (empty > 0) parts.push('空位 ' + empty);
    return '全队 6 位 · ' + parts.join(' ＋ ');
}

function refreshSlotSummary() {
    const svtLimit = Number(document.getElementById('svt-limit').value);
    document.getElementById('slot-summary').textContent = Number.isInteger(svtLimit) && svtLimit >= 1 && svtLimit <= 6
        ? teamSlotSummary({svtLimit,frontMode:document.getElementById('front-mode').value},svtLimit,SELECTIONS.includeSvt.size) : '请设置 1 到 6 位自有从者';
}


function loadBondCurves() {
    return Promise.resolve(resources.curves);
}

function deadlineText(limit) {
    const prefix = limit.earliest === limit.latest ? '还需 ' : '最多还需 ';
    return prefix + limit.latest.toLocaleString('zh-CN') + ' 次到 ' + limit.target + ' 绊';
}

// --- 结果渲染 ---
function renderResults(teams, backendDuration, networkDuration, timings) {
    const container = document.getElementById('results-container');
    const list = document.getElementById('results-list');
    list.innerHTML = '';

    if (backendDuration !== undefined) {
        const p = document.createElement('p');
        p.style.textAlign = 'right';
        p.style.fontSize = '0.8rem';
        p.style.opacity = '0.7';
        p.textContent = timings?.cached ? '复用相同条件的计算结果' : `求解 ${(backendDuration / 1000).toFixed(2)} 秒` + (timings ? ` · 加载 ${(timings.download / 1000).toFixed(2)} 秒 · 启动 ${(timings.init / 1000).toFixed(2)} 秒 · 总用时 ${(timings.total / 1000).toFixed(2)} 秒` : '');
        list.appendChild(p);
        refreshIcons();
    }

    if (!teams || teams.length === 0) {
        list.innerHTML += '<p>没有找到符合条件的最优组合。</p>';
        container.hidden = false;
        return;
    }

    const ranges = window.teamBondRanges().catch(() => null);
    teams.forEach((team, index) => {
        const teamDiv = document.createElement('div');
        teamDiv.className = 'team-result';

        const header = document.createElement('hgroup');
        header.style.marginBottom = '0.75rem';
        header.innerHTML = `<h5><i data-lucide="award" style="width: 20px; vertical-align: middle; margin-right: 8px;"></i> 方案 ${index + 1}</h5><p><mark>总羁绊: ${team.TotalBond}</mark> <small>| 总Cost: ${team.TotalCost}</small></p>`;
        const difference = document.createElement('small');
        const delta = Number(teams[0].TotalBond) - Number(team.TotalBond);
        difference.textContent = index === 0 ? '当前条件下收益最高' : `比第一名少 ${Math.max(0, delta).toFixed(2).replace(/\.00$/, '')} 羁绊`;
        header.appendChild(difference);
        if (team.Bond15Bonus > 0) {
            const info = document.createElement('p'); info.className = 'contribution';
            info.textContent = '满15绊队友加成 +' + team.Bond15Bonus + '%';
            header.appendChild(info);
        }
        teamDiv.appendChild(header);
        const savedState = LAST_RESULT_STATE || buildState();
        const svtTitle = document.createElement('div');
        svtTitle.className = 'team-section-title';
        const fixed = new Set((savedState.selections?.includeSvt || []).map(([id]) => id));
        const fixedCount = team.Servants.filter(id => fixed.has(id)).length;
        const position = +savedState.config.svtLimit === 5 && team.FrontMode === 'supportFront' ? '（前排）'
            : +savedState.config.svtLimit === 5 && team.FrontMode === 'supportBack' ? '（后排）' : '';
        svtTitle.textContent = teamSlotSummary(savedState.config,team.Servants.length,fixedCount) + position;
        teamDiv.appendChild(svtTitle);

        const svtGrid = document.createElement('div');
        svtGrid.className = 'team-grid';
        teamDiv.appendChild(svtGrid);

        const svtLimit = Number(savedState.config.svtLimit);
        for (let i = 0; i < svtLimit; i++) {
            if (fixed.has(team.Servants[i])) continue;
            const wrapper = document.createElement('div');
            wrapper.className = 'result-item-wrapper';

            if (i < team.Servants.length) {
                const svtId = team.Servants[i];
                const svt = getActiveServants().find(s => s.id === svtId);
                if (!svt) continue;
                const diffKey = team.DiffChoice[i];
                const detail = svt.diff[diffKey];
                var name;
                if (detail.name === "默认") {
                    name = svt.name;
                } else {
                    name = `${svt.name} (${detail.name})`;
                }
                const div = createAvatar(svt.id, name, detail.img);
                bindServantPortrait(div,svt,detail);

                const bondLabel = document.createElement('small');
                bondLabel.className = 'result-bond';
                bondLabel.dataset.servantId = String(svt.id);
                div.appendChild(bondLabel);
                if (Number.isFinite(team.BondGains?.[i])) {
                    const gain = document.createElement('div');
                    gain.className = 'contribution';
                    gain.textContent = (team.FrontMode && team.FrontMode !== 'off' ? (i < team.FrontlineCount ? '前排 · ' : '后排 · ') : '') + (team.Bond15Servants?.includes(svt.id) ? '0 羁绊 · 全队 +25%' : '+' + team.BondGains[i] + ' 羁绊');
                    div.appendChild(gain);
                    ranges.then(values => {
                        if (!div.isConnected) return;
                        const limit = RotationCore.deadline(values?.get(svtId),team.BondGains[i]);
                        if (!limit) return;
                        const count = document.createElement('small');
                        count.className = 'rot-deadline';
                        count.textContent = deadlineText(limit);
                        div.append(count);
                    });
                }
                renderEventBonuses(div, svt);
                wrapper.appendChild(div);

                const actions = document.createElement('div');
                actions.className = 'result-actions';
                actions.innerHTML = `
                    <button class="outline" title="加入必选" onclick="quickAdd(event, 'svt', 'include', ${svt.id}, '${diffKey}')">
                        <i data-lucide="plus"></i>
                    </button>
                    <button class="outline secondary" title="加入排除" onclick="quickAdd(event, 'svt', 'exclude', ${svt.id})">
                        <i data-lucide="minus"></i>
                    </button>
                `;
                wrapper.appendChild(actions);
            } else {
                wrapper.appendChild(createPlaceholder());
            }
            svtGrid.appendChild(wrapper);
        }

        const ceTitle = document.createElement('div');
        ceTitle.className = 'team-section-title';
        ceTitle.textContent = '推荐礼装搭配';
        teamDiv.appendChild(ceTitle);

        const ceGrid = document.createElement('div');
        ceGrid.className = 'team-grid';
        teamDiv.appendChild(ceGrid);

        const ceLimit = parseInt(document.getElementById('ce-limit').value, 10);
         for (let i = 0; i < ceLimit; i++) {
            const wrapper = document.createElement('div');
            wrapper.className = 'result-item-wrapper';

            if (i < team.CraftEssences.length) {
                const ceInfo = team.CraftEssences[i];
                const ce = ALL_DATA.craftEssences.find(c => c.id === ceInfo.id);
                if (!ce) continue;
                const div = createAvatar(ce.id, ce.name, ce.img, null, null, true);

                const contributionSpan = document.createElement('div');
                contributionSpan.className = 'contribution';
                contributionSpan.textContent = `羁绊 +${ceInfo.contribution}`;
                div.appendChild(contributionSpan);

                wrapper.appendChild(div);

                const actions = document.createElement('div');
                actions.className = 'result-actions';
                actions.innerHTML = `
                    <button class="outline" title="加入必选" onclick="quickAdd(event, 'ce', 'include', ${ce.id})">
                        <i data-lucide="plus"></i>
                    </button>
                    <button class="outline secondary" title="加入排除" onclick="quickAdd(event, 'ce', 'exclude', ${ce.id})">
                        <i data-lucide="minus"></i>
                    </button>
                `;
                wrapper.appendChild(actions);
            } else {
                wrapper.appendChild(createPlaceholder());
            }
            ceGrid.appendChild(wrapper);
        }

        if (team.SupportCraftEssences && team.SupportCraftEssences.length > 0) {
            const supportTitle = document.createElement('div');
            supportTitle.className = 'team-section-title';
            supportTitle.textContent = '建议助战礼装';
            teamDiv.appendChild(supportTitle);

            const supportGrid = document.createElement('div');
            supportGrid.className = 'team-grid';
            teamDiv.appendChild(supportGrid);

            team.SupportCraftEssences.forEach(ceInfo => {
                const wrapper = document.createElement('div');
                wrapper.className = 'result-item-wrapper';

                const ce = ALL_DATA.craftEssences.find(c => c.id === ceInfo.id);
                if (!ce) return;

                 const div = createAvatar(ce.id, ce.name, ce.img, null, null, true);

                const contributionSpan = document.createElement('div');
                contributionSpan.className = 'contribution';
                contributionSpan.textContent = `羁绊 +${ceInfo.contribution}`;
                div.appendChild(contributionSpan);

                wrapper.appendChild(div);

                const actions = document.createElement('div');
                actions.className = 'result-actions';
                actions.innerHTML = `
                    <button class="outline" title="加入必选" onclick="quickAdd(event, 'ce', 'supportLock', ${ce.id})">
                        <i data-lucide="plus"></i>
                    </button>
                    <button class="outline secondary" title="加入排除" onclick="quickAdd(event, 'ce', 'excludeSupport', ${ce.id})">
                        <i data-lucide="minus"></i>
                    </button>
                `;
                wrapper.appendChild(actions);

                supportGrid.appendChild(wrapper);
            });
        }

        list.appendChild(teamDiv);
    });
    container.hidden = false;
    refreshResultBondLabels();
    refreshIcons();
}

function refreshResultBondLabels() {
    const records = new Map(ACCOUNT_ROSTER.servants.map(s => [s.id, s]));
    document.querySelectorAll('.result-bond').forEach(label => {
        const record = records.get(Number(label.dataset.servantId));
        const rank = record?.bondRank, cap = record?.bondCap;
        label.textContent = rank == null && cap == null ? '羁绊未知' : `${rank ?? '?'}/${cap ?? '?'}`;
        label.title = `当前羁绊：${rank ?? '未知'}；已开放的羁绊上限：${cap ?? '未知'}`;
        label.setAttribute('aria-label', label.title);
    });
}

function quickAdd(event, type, list, id, extra) {
    event.stopPropagation();
    const key = getSelectionKey(type, list);
    if (type === 'svt') return setServantRule(id, list, extra || 'default');
    if (key === 'supportLockCe') {
        const limit = getSupportLimitValue();
        if (!SELECTIONS[key].has(id) && SELECTIONS[key].size >= limit) {
            alert(`锁定助战礼装数量不能超过 ${limit} 个`);
            return;
        }
        SELECTIONS[key].add(id);
    } else {
        SELECTIONS[key].add(id);
    }
    renderSelectionList(type, list);
    saveState();
}

function refreshIcons() {
    lucide.createIcons();
}

function createAvatar(id, name, imgSrc, clickHandler, removeHandler, isCe = false) {
    const div = document.createElement('div');
    div.className = 'avatar-container';
    div.dataset.id = id;
    if (clickHandler) div.onclick = clickHandler;

    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = name;
    img.title = name;
    if (isCe) img.className = 'ce-img';
    div.appendChild(img);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'name';
    nameSpan.textContent = name;
    div.appendChild(nameSpan);

    if (removeHandler) {
        const removeBtn = document.createElement('button');
        removeBtn.className = 'remove-btn';
        removeBtn.innerHTML = '<i data-lucide="x" style="width: 16px; height: 16px; stroke-width: 3;"></i>';
        removeBtn.onclick = (e) => {
            e.stopPropagation();
            removeHandler();
        };
        div.appendChild(removeBtn);
    }
    return div;
}

function createPlaceholder() {
    const div = document.createElement('div');
    div.className = 'placeholder';
    return div;
}
