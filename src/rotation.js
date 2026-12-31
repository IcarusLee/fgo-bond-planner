(() => {
    const byId = id => document.getElementById(id);
    const panel = byId('rotation'), current = byId('rotation-current');
    const preview = byId('rotation-preview'), actions = byId('rotation-actions');
    const head = document.createElement('div');
    head.className = 'rot-head';
    panel.prepend(head);
    const core = RotationCore;
    const fmt = n => n.toLocaleString('zh-CN');
    const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) node.className = 'rot-' + cls;
        if (text != null) node.textContent = text;
        return node;
    };
    const button = (text, handler, primary = false) => {
        const b = el('button',primary ? 'next' : 'option',text);
        b.type = 'button';
        b.onclick = handler;
        return b;
    };
    const link = (text, href) => {
        const a = el('a',null,text);
        a.href = href;
        return a;
    };
    let active, timer, lastKey, curves, lastAdvance = -Infinity;
    const results = byId('results-container');
    const focusPanel = () => results.scrollIntoView({block:'start'});
    const classNames = {Saber:'剑', Archer:'弓', Lancer:'枪', Rider:'骑', Caster:'术', Assassin:'杀', Berserker:'狂',
        Shielder:'盾', Ruler:'裁', Avenger:'仇', MoonCancer:'月', Alterego:'丑', Foreigner:'降', Pretender:'伪', Beast:'兽'};

    function art(src, name, symbol) {
        const box = el('span','art',symbol);
        if (src) {
            const img = el('img');
            img.alt = name;
            img.onerror = () => img.remove();
            img.src = src;
            box.append(img);
        }
        return box;
    }

    function person(ctx, member, phase) {
        if (!member) return el('span','empty','空位');
        const {id,diff,row,gain} = member;
        const s = ctx.people.get(id);
        const detail = s?.diff[diff] || s?.diff.default;
        const {name,stars,cls} = servantIdentity(s || {name:'从者 ' + id},detail);
        const rarity = stars.length ? '★' + stars.join('/') : '星级未知';
        const card = el('div',phase ? 'member' : 'person');
        const portrait = art(detail?.img,name,classNames[cls] || name[0]);
        if (s) bindServantPortrait(portrait,s,detail);
        card.append(portrait);
        const body = el('div','identity');
        const form = diff !== 'default' && detail?.name ? ' · ' + detail.name : '';
        body.append(el('strong',null,name + form),el('span','meta',[rarity,cls || '职阶未知',row].filter(Boolean).join(' · ')));
        if (phase) {
            const range = ctx.ranges.get(id);
            const limit = phase.limits.find(l => l.id === id);
            const label = '绊 ' + RaidCore.bondRank(range.curve,range.lo) + ' → ' + range.target;
            body.append(el('span','gain',label + '　+' + fmt(gain) + '/次'));
            if (limit) {
                body.append(el('span','muted',limit.remaining == null ? '缺少有效羁绊点数' : '还差 ' + fmt(limit.remaining) + ' 点'));
                body.append(el('strong','deadline',deadlineText(limit)));
            }
            if (phase.reached.includes(id)) {
                card.classList.add('rot-due');
                body.append(el('span','tag',phase.uncertain.includes(id) ? '预计本轮换下' : '本轮换下'));
            } else if (phase.uncertain.includes(id)) {
                body.append(el('span','muted','本轮可能达标'));
            }
        }
        card.append(body);
        if (phase) {
            const rules = el('div','rules');
            const pin = button('加入必选',() => setServantRule(id,'include',diff));
            const exclude = button('加入排除',() => setServantRule(id,'exclude'));
            for (const action of [pin,exclude]) {
                action.title = name + ' · ' + action.textContent + '从者';
                action.setAttribute('aria-label',action.title);
            }
            rules.append(pin,exclude);
            card.append(rules);
        }
        return card;
    }

    function equip(ctx,id) {
        if (id == null) return el('span','empty','空位');
        const ce = ctx.ces.get(id), name = ce?.name || '礼装 ' + id;
        const item = el('div','ce');
        item.append(art(ce?.img,name,'礼'),el('span',null,name));
        return item;
    }

    function equipment(ctx,team) {
        const grid = el('div','equipment');
        for (const [key,label] of [['own','自带礼装'],['support','助战礼装']]) {
            const group = el('div','group');
            group.append(el('b',null,label));
            if (!team[key].length) group.append(el('span','empty','无'));
            for (const id of team[key]) group.append(equip(ctx,id));
            grid.append(group);
        }
        return grid;
    }

    function changes(ctx,before,after) {
        const delta = core.changes(before,after,ctx.fixed);
        const block = el('div','changes');
        const same = [];
        for (const [key,label] of [['swaps','换人'],['moved','站位 / 灵基'],['own','自带礼装'],['support','助战礼装']]) {
            if (!delta[key].length && (key === 'own' || key === 'support')) same.push(label);
            for (const [out,into] of delta[key]) {
                const pair = el('div','pair');
                const render = key === 'swaps' || key === 'moved' ? person : equip;
                pair.append(el('b',null,label),render(ctx,out),el('span','arrow','→'),render(ctx,into));
                block.append(pair);
            }
        }
        if (same.length) block.append(el('div','muted',same.join('、') + '不变'));
        return block;
    }

    function persist(ctx) {
        try {
            localStorage.setItem(ctx.key,JSON.stringify({source:ctx.source,history:ctx.history}));
        } catch { showFlash('本机存储不足，本次进度只能保留到关闭页面。','error'); }
    }

    // The additional worker lets ordinary calculations and the raid planner
    // be cancelled independently of an in-flight preview.
    function optimize(ctx, params) {
        return new Promise((resolve,reject) => {
            if (!ctx.worker) ctx.worker = new Worker(portableWorker);
            const worker = ctx.worker;
            worker.onmessage = ({data}) => {
                if (!data.result) return;
                if (data.result.error) reject(new Error(data.result.error));
                else resolve(data.result.teams);
            };
            worker.onerror = () => reject(new Error('配队失败，请重试。'));
            worker.postMessage({id:1,params:params.toString(),data:ctx.initialized ? undefined : ALL_DATA});
            ctx.initialized = true;
        });
    }

    async function solve(ctx,ranges,previous,extra = []) {
        const excluded = new Set(extra);
        let available = 0;
        for (const [id,s] of ctx.people) {
            if (ctx.fixed.has(id) || excluded.has(id) || (ctx.state.config.noFiveStar && isFiveStar(s))) continue;
            const range = ranges.get(id);
            if (!range || range.lo >= range.stop) excluded.add(id);
            else if (!ctx.state.selections.excludeSvt.includes(id) &&
                (!ctx.allowed.size || Object.values(s.diff).some(d => d.traits.some(t => ctx.allowed.has(t))))) available++;
        }
        if (!available) return {end:true};
        if (ctx.fixed.size >= Number(ctx.state.config.svtLimit)) throw new Error('没有可轮换的位置，请减少必选从者或增加从者数量。');
        const params = buildCalculationParameters(ctx.state,excluded);
        const teams = await optimize(ctx,params);
        return core.choose(teams,ranges,ctx.fixed,previous) || {blocked:true};
    }

    function goBack(ctx,target) {
        if (active !== ctx || ctx.checking || target < 0 || target >= ctx.history.length) return;
        const back = core.rewind(ctx.history,target);
        ctx.history = back.history;
        persist(ctx);
        let changed = false;
        for (const id of back.restore) if (SELECTIONS.excludeSvt.delete(id)) changed = true;
        if (changed) {
            renderSelectionList('svt','exclude');
            saveState();
        }
        restart();
    }

    function navigation(ctx,nextButton) {
        const nav = el('div','navigation');
        const n = ctx.history.length;
        if (n > 1) nav.append(button('回到第一队',() => {
            if (confirm('回到第一队并撤销本轮自动排除？手动排除、必选从者和最新抓包将保留。')) goBack(ctx,0);
        }));
        const prev = button('上一队',() => goBack(ctx,n-1));
        prev.disabled = !n;
        prev.title = n ? '回到第 ' + n + ' 队，撤销上次换队' : '已是第一队';
        nav.append(prev);
        if (nextButton) nav.append(nextButton);
        const refresh = button('更新当前情况',() => refreshCurrent(ctx,refresh));
        refresh.title = '检查关联抓包或同步名单，保留已完成次数';
        nav.append(refresh);
        return nav;
    }

    function controls(ctx) {
        actions.replaceChildren(
            button('加入必选从者',() => openModal('svt','include')),
            button('加入排除从者',() => openModal('svt','exclude')),
            link('调整组队条件','#conditions-section'));
        head.replaceChildren(navigation(ctx));
    }

    function repair(ctx,phase) {
        const details = el('details','repair');
        details.append(el('summary',null,'修正实际次数或达标从者'));
        const form = el('form','form');
        const label = el('label',null,'实际完成次数');
        const input = el('input');
        Object.assign(input,{type:'number',min:1,max:10000000,step:1,required:true,value:phase.runs});
        label.append(input);
        form.append(label,el('span',null,'已达标'));
        for (const m of phase.team.members) {
            if (ctx.fixed.has(m.id)) continue;
            const check = el('input');
            Object.assign(check,{type:'checkbox',value:m.id,name:'reached',checked:phase.reached.includes(m.id)});
            const option = el('label');
            option.append(check,ctx.people.get(m.id).name);
            form.append(option);
        }
        input.oninput = () => {
            for (const check of form.querySelectorAll('[name=reached]')) {
                const range = ctx.ranges.get(+check.value);
                const member = phase.team.members.find(m => m.id === +check.value);
                check.checked = range.lo + member.gain * Number(input.value) >= range.stop;
            }
        };
        const apply = el('button',null,'按实际进度换队');
        apply.type = 'submit';
        form.append(apply);
        form.onsubmit = event => {
            event.preventDefault();
            const reached = new FormData(form).getAll('reached').map(Number);
            advance(ctx,{team:phase.team,runs:Number(input.value),reached});
        };
        details.append(form);
        return details;
    }

    function settingsKey() {
        const {config,selections} = buildState();
        return JSON.stringify([getActiveScenario().id,config,selections,ACCOUNT_ROSTER.extras]);
    }

    async function refreshCurrent(ctx,trigger) {
        if (active !== ctx || ctx.checking || ctx.queued) return;
        if (!CaptureLink.linked()) {
            byId('roster-section').scrollIntoView({block:'start'});
            showFlash('请选择 Chaldea 或本地文件更新名单。');
            return;
        }
        ctx.checking = true;
        const enabled = panel.querySelectorAll('button:enabled');
        for (const b of enabled) b.disabled = true;
        trigger.textContent = '更新中…';
        try {
            await CaptureLink.refresh();
            if (active !== ctx || ctx.key !== rotationKey(buildState().config)) return;
            const source = core.signature(ACCOUNT_ROSTER.servants);
            if (source === ctx.source) {
                showFlash('羁绊没有变化，已保留当前队伍和进度。','success');
                return;
            }
            // Preserve the undo stack, but never replay projected gains over a new capture.
            const observed = core.progress(ACCOUNT_ROSTER.servants,curves || {},[]);
            let changed = false;
            for (const batch of ctx.history) {
                batch.added = (batch.added || []).filter(id => {
                    const r = observed.get(id);
                    if (!r || r.lo >= r.stop) return true;
                    if (SELECTIONS.excludeSvt.delete(id)) changed = true;
                    return false;
                });
            }
            if (ctx.history.length) ctx.history.at(-1).snapshot = true;
            ctx.source = source;
            persist(ctx);
            if (changed) {
                renderSelectionList('svt','exclude');
                saveState();
            }
            showFlash('已按最新羁绊重算当前队伍，已完成次数不变。','success');
            restart();
        } catch (error) {
            showFlash('更新未完成，已保留当前进度。' + error.message,'error',6000);
        } finally {
            ctx.checking = false;
            trigger.textContent = '更新当前情况';
            for (const b of enabled) b.disabled = false;
            if (active === ctx) update();
        }
    }

    function advance(ctx,batch,next) {
        if (active !== ctx || ctx.checking || performance.now() - lastAdvance < 600) return;
        try {
            const added = core.exclusions(batch,ctx.fixed).filter(id => !SELECTIONS.excludeSvt.has(id));
            for (const id of added) SELECTIONS.excludeSvt.add(id);
            ctx.history.push({team:batch.team,runs:batch.runs,reached:batch.reached,added,snapshot:false});
            persist(ctx);
            ctx.state.selections.excludeSvt = [...SELECTIONS.excludeSvt];
            lastAdvance = performance.now();
            if (added.length) {
                renderSelectionList('svt','exclude');
                saveState();
                showFlash('已将 ' + added.length + ' 位从者加入排除名单。','success',2000);
            }
            if (next) {
                lastKey = JSON.stringify([ctx.key,ctx.source,settingsKey()]);
                ctx.ranges = core.progress(ctx.records,curves,ctx.history);
                display(ctx,next);
                focusPanel();
            } else restart();
        } catch (error) {
            showFlash('换队未完成：' + error.message,'error');
            restart();
        }
    }

    function display(ctx,phase) {
        if (active !== ctx) return;
        const n = ctx.history.length;
        const count = ctx.history.reduce((sum,b) => sum + b.runs,0);
        byId('include-svt-list').querySelectorAll('.rot-fixed-gain').forEach(node => node.remove());
        head.replaceChildren();
        current.replaceChildren();
        preview.replaceChildren();
        controls(ctx);
        panel.querySelector('.rot-repair')?.remove();
        if (phase.end || phase.blocked) {
            const title = phase.blocked ? '当前条件下无法继续配队' : n ? '本轮周回完成' : '暂无可轮换的从者';
            const reason = phase.blocked ? '请检查 Cost、必选从者、职阶与礼装限制。' :
                (ctx.state.config.noFiveStar ? '已排除非必选的五星从者。' : '') + '当前筛选下，没有已知羁绊低于 9 级且未达上限的非必选从者。';
            current.append(el('h2',null,title),el('div','muted','已完成 ' + n + ' 队 · ' + fmt(count) + ' 次。' + reason));
            current.append(link('查看或更新名单','#roster-section'));
            ctx.worker?.terminate();
            return;
        }
        const {team,runs,estimated} = phase;
        const nums = el('h2',null,'第 ' + (n+1) + ' 队');
        nums.append(el('span','count',(estimated ? '最多打 ' : '打 ') + fmt(runs) + ' 次'));
        const sub = el('div','muted','已完成 ' + fmt(count) + ' 次 · 基础羁绊 ' + fmt(+ctx.state.config.baseBond) +
            ' · 全队 +' + fmt(team.total) + '/次 · Cost ' + team.cost + '/' + ctx.state.config.costLimit);
        current.append(sub);
        const rotating = team.members.filter(m => !ctx.fixed.has(m.id));
        const composition = el('div','composition');
        composition.append(el('b',null,teamSlotSummary(ctx.state.config,team.members.length,team.members.length - rotating.length)));
        if (ctx.fixed.size) {
            const mandatory = link('查看必选从者','#mandatory-section');
            mandatory.onclick = () => {
                if (UI_STATE.collapsedSections.includeSvt) toggleSectionCollapse('includeSvt');
            };
            composition.append(mandatory);
        }
        current.append(composition);
        const due = phase.reached.length;
        const same = phase.together.length;
        const timing = '第 ' + fmt(runs) + ' 次';
        const report = same > 1 ? timing + '有 ' + same + ' 位同时到 9 绊' + (due > same ? '，共换下 ' + due + ' 位' : '')
            : (estimated ? '预计' : '') + timing + '后换下 ' + due + ' 位' + (rotating.length > due ? '，其余保留已获羁绊' : '');
        current.append(el('div','policy',report + '。点「下一队」自动排除达标者。'));
        if (ctx.history.at(-1)?.snapshot) current.append(el('div','muted','已使用最新羁绊记录。次数按本轮计划统计，羁绊以实测值为准。'));
        if (n) {
            const prev = el('details','previous');
            prev.open = true;
            prev.append(el('summary',null,'从上一队换到本队'),changes(ctx,ctx.history.at(-1).team,team));
            current.append(prev);
        }
        for (const m of team.members) {
            if (!ctx.fixed.has(m.id)) continue;
            const slot = byId('include-svt-list').querySelector('[data-id="' + m.id + '"]');
            const limit = core.deadline(ctx.ranges.get(m.id),m.gain);
            slot?.append(el('span','fixed-gain',[m.row, '+' + fmt(m.gain) + '/次',limit && deadlineText(limit)].filter(Boolean).join(' · ')));
        }
        const list = el('div','members');
        list.style.setProperty('--slots',rotating.length);
        for (const m of rotating) list.append(person(ctx,m,phase));
        current.append(list,equipment(ctx,team));
        if (phase.limits.some(limit => limit.remaining == null)) {
            current.append(el('div','estimate','缺少有效点数时按当前等级起点计算最多次数。可导入完整抓包或点「更新当前情况」读取点数。'));
        }
        ctx.queued = false;
        let ready = false;
        const nextButton = button('下一队',() => {
            if (performance.now() - lastAdvance < 600 || ctx.queued || ctx.checking) return;
            if (ready) advance(ctx,phase,ctx.next);
            else {
                ctx.queued = true;
                for (const b of head.querySelectorAll('button')) b.disabled = true;
                nextButton.textContent = '配队中…';
            }
        },true);
        ctx.next = null;
        nextButton.title = '记录本队完成 ' + fmt(runs) + ' 次并换队';
        head.replaceChildren(nums,navigation(ctx,nextButton));
        actions.after(repair(ctx,phase));
        preview.append(el('div','muted','正在预排下一队…'));
        const future = core.progress(ctx.records,curves,[...ctx.history,phase]);
        const extra = core.exclusions(phase,ctx.fixed);
        solve(ctx,future,team,extra).then(next => {
            if (ctx !== active) return;
            ctx.next = next;
            preview.replaceChildren();
            if (next.end || next.blocked) {
                preview.append(el('b',null,next.end ? '最后一队 · 打完后点击「下一队」结算' : '下轮无法配队 · 结算后请调整组队条件'));
            } else {
                preview.append(el('h3',null,'下一队换人预告'),changes(ctx,team,next.team));
            }
            ready = true;
            if (ctx.queued) advance(ctx,phase,ctx.next);
        }).catch(error => {
            if (ctx !== active) return;
            preview.replaceChildren(el('div','muted','预排失败，点击「下一队」后重新计算。' + error.message));
            ready = true;
            if (ctx.queued) advance(ctx,phase,ctx.next);
        });
    }

    async function begin(ctx) {
        try {
            if (!ctx.records.length) {
                panel.hidden = true;
                results.hidden = true;
                return;
            }
            for (const key of ['costLimit','svtLimit','ceLimit','supportLimit','baseBond']) {
                const value = ctx.state.config[key];
                if (!/^\d+$/.test(value) || (['svtLimit','baseBond'].includes(key) && +value < 1)) throw new Error('请检查人数、Cost、礼装数量和基础羁绊。');
            }
            curves ??= await loadBondCurves();
            if (ctx !== active) return;
            ctx.ranges = core.progress(ctx.records,curves,ctx.history);
            display(ctx,await solve(ctx,ctx.ranges,ctx.history.at(-1)?.team));
        } catch (error) {
            if (ctx !== active) return;
            current.replaceChildren(el('h2',null,'暂时无法自动配队'),el('div','muted',error.message));
            controls(ctx);
            actions.append(button('重试',restart));
        }
    }

    function restart() {
        lastKey = null;
        update(true);
    }

    function rotationKey(config) {
        return accountStorageKey('fgo-rotation-v1:' + getActiveScenario().id + ':' + config.server);
    }

    function update(scroll = false) {
        const {config,selections} = buildState();
        const on = config.bondFilter === 'below9' && ACCOUNT_ROSTER.servants.length > 0;
        const key = rotationKey(config);
        const records = ACCOUNT_ROSTER.servants;
        if (active?.checking && !scroll) return;
        const source = core.signature(records);
        const signature = JSON.stringify([key,source,settingsKey()]);
        if (signature === lastKey) return;
        lastKey = signature;
        clearTimeout(timer);
        active?.worker?.terminate();
        active = null;
        panel.hidden = !on;
        results.hidden = !on && !byId('results-list').childElementCount;
        document.body.classList.toggle('rotation-enabled',on);
        const nav = document.querySelector('.section-nav a[data-rotation]');
        nav.hidden = !on;
        byId('include-svt-list').querySelectorAll('.rot-fixed-gain').forEach(node => node.remove());
        if (!on) return;
        let ledger = [];
        try {
            const saved = JSON.parse(localStorage.getItem(key));
            if (Array.isArray(saved?.history)) {
                if (saved.source === source) ledger = saved.history;
                else if (records.length) {
                    const byServant = new Map(records.map(r=>[r.id,r]));
                    let dirty = false;
                    for (const b of saved.history) for (const id of b.added || []) {
                        const r = byServant.get(id);
                        if (r?.bondRank != null && r.bondRank < Math.min(9,r.bondCap ?? 9) && SELECTIONS.excludeSvt.delete(id)) dirty = true;
                    }
                    localStorage.removeItem(key);
                    if (dirty) {
                        renderSelectionList('svt','exclude');
                        saveState();
                        return update(scroll);
                    }
                }
            }
        } catch {}
        const ctx = active = {key,source,records,state:{config,selections},history:ledger,
            people:new Map(getActiveServants(config.server).map(s=>[s.id,s])),
            ces:new Map(ALL_DATA.craftEssences.map(c=>[c.id,c])),
            fixed:new Set(selections.includeSvt.map(([id])=>id)),allowed:new Set(selections.allowTraits)};
        head.replaceChildren();
        current.replaceChildren(el('h2',null,'正在自动配队…'));
        preview.replaceChildren();
        actions.replaceChildren();
        panel.querySelector('.rot-repair')?.remove();
        if (scroll) focusPanel();
        timer = setTimeout(() => begin(ctx),scroll ? 0 : 250);
    }

    // Ordinary recommendations use the same local progress as the rotation.
    window.teamBondRanges = async () => {
        const growth = await loadBondCurves();
        return core.progress(ACCOUNT_ROSTER.servants,growth,active?.history || []);
    };

    const init = initApp;
    initApp = async function() {
        await init();
        await CaptureLink.init();
        const nav = link('自动周回','#rotation');
        nav.dataset.rotation = '';
        document.querySelector('.section-nav a').after(nav);
        for (const event of ['fgo-roster-update','fgo-calculator-settings']) {
            document.addEventListener(event,() => queueMicrotask(() => update()));
        }
        // A manual choice takes precedence over undoing an old auto-exclusion.
        document.addEventListener('fgo-servant-rule',({detail:id}) => {
            if (!active || !active.history.some(b => b.added?.includes(id))) return;
            for (const batch of active.history) batch.added = (batch.added || []).filter(other => other !== id);
            persist(active);
        });
        byId('bond-filter').addEventListener('change',() => {
            if (byId('bond-filter').value === 'below9') requestAnimationFrame(focusPanel);
        });
        update();
    };
})();
