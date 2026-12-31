// Only the two fixed Chaldea hosts receive requests. Session data stays in this call.
const Backup = (() => {
    const limit = 25 * 1024 * 1024;
    async function parse(stream) {
        const reader = stream.getReader(), decoder = new TextDecoder();
        let text = '', size = 0;
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > limit) { await reader.cancel(); throw new Error('备份解压后超过 25 MB'); }
            text += decoder.decode(chunk.value,{stream:true});
        }
        return JSON.parse(text + decoder.decode());
    }
    async function decode(bytes) {
        const stream = new Blob([bytes]).stream();
        return parse(bytes[0] === 31 && bytes[1] === 139 ? stream.pipeThrough(new DecompressionStream('gzip')) : stream);
    }
    async function download(region, username, password, signal) {
        const base = (region === 'cn' ? 'https://api-cn.chaldea.center' : 'https://api.chaldea.center')+'/api/v1';
        const headers = {'Content-Type':'application/json','x-chaldea-uuid':crypto.randomUUID(),
            'x-chaldea-lang':'zh','x-chaldea-client':'fgo-bond-calculator'};
        async function request(path, body) {
            const res = await fetch(base+path,{headers,method:body?'POST':'GET',body:body && JSON.stringify(body),
                credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal});
            if (!res.ok) throw new Error(res.status===401?'登录失败，请检查账号、密码和线路。':'Chaldea 请求未完成，请稍后重试。');
            return parse(res.body);
        }
        const login = await request('/auth/login',{username,password});
        if (!login.access_token) throw new Error('未取得登录凭据。');
        headers.Authorization='Bearer '+login.access_token;
        const entries=await request('/users/me/backups');
        const latest=entries.filter(b=>Number.isSafeInteger(b.id)).sort((a,b)=>b.created_at-a.created_at || b.id-a.id)[0];
        if (!latest) throw new Error('没有云备份。请先在 Chaldea 中上传用户数据。');
        const backup=latest.content?latest:await request('/users/me/backups/'+latest.id);
        return decode(Uint8Array.from(atob(backup.content),c=>c.charCodeAt(0)));
    }
    function accounts(data,mapping,known) {
        const users = data?.users || (data?.servants ? [data] : []);
        if (!Array.isArray(users) || !users.length) throw new Error('未找到 Chaldea 用户备份。');
        return users.map((user,i)=>{
            const records=new Map();
            for (const [key,status] of Object.entries(user.servants || {})) {
                if (!status?.cur?.favorite) continue;
                const id=mapping[user.dupServantMapping?.[key] ?? key];
                if (!known.has(id)) continue;
                const rank=status.bond, cap=status.cur.bondLimit, value=status.bondValue;
                const record={id,bondRank:Number.isInteger(rank)&&rank>=0&&rank<=30?rank:null,
                    bondCap:Number.isInteger(cap)&&cap>0&&cap<=30?cap:null};
                if (Number.isSafeInteger(value)&&(value>0||value===0&&rank===0)) record.bondPoints=value;
                const prev=records.get(id);
                if (!prev || (record.bondPoints??-1)>(prev.bondPoints??-1)) records.set(id,record);
            }
            return {label:String(user.name || '账号 '+(i+1))+' · '+String(user.region || '')+' · '+records.size+' 位',
                region:user.region,servants:[...records.values()]};
        });
    }
    return {accounts,decode,download};
})();

const importUI = (() => {
    const el=id=>document.getElementById(id);
    const dialog=el('import-dialog'), form=el('backup-form'), status=el('backup-status');
    let accounts=[], controller;
    function reset() {
        controller?.abort();
        controller=null;
        form.reset();
        form.hidden=false;
        el('obtain').disabled=false;
        el('choose-account').hidden=true;
        el('account-list').replaceChildren();
        status.textContent='';
        accounts=[];
    }
    function choose(data) {
        accounts=Backup.accounts(data,resources.mapping,new Set(ALL_DATA.servants.map(s=>s.id)));
        form.hidden=true;
        status.textContent='';
        el('account-list').replaceChildren(...accounts.map((account,i)=>new Option(account.label,i)));
        el('choose-account').hidden=false;
        if (!dialog.open) dialog.showModal();
    }
    el('open-backup').onclick=()=>{reset();dialog.showModal();};
    el('close-backup').onclick=()=>dialog.close();
    dialog.addEventListener('close',reset);
    form.onsubmit=async event=>{
        event.preventDefault();
        const job=controller=new AbortController();
        const timer=setTimeout(()=>job.abort(),40000);
        el('obtain').disabled=true;
        status.textContent='正在读取最新备份…';
        try {
            const pending=Backup.download(el('endpoint').value,el('account').value.trim(),el('secret').value,job.signal);
            el('secret').value='';
            const data=await pending;
            if (job===controller && dialog.open) choose(data);
        } catch (e) {
            if (job===controller) status.textContent=e.constructor===Error?e.message:'无法读取备份。请检查网络、切换线路或直接导入本地文件。';
        } finally {
            clearTimeout(timer);
            if (job===controller) el('obtain').disabled=false;
        }
    };
    el('preview-account').onclick=()=>{
        const account=accounts[el('account-list').value];
        if (!account?.servants.length) { status.textContent='没有可识别的持有从者，请切换账号。';return; }
        dialog.close();
        previewRecords(account.servants,account.region);
    };
    el('direct-file').onclick=()=>el('roster-file').click();
    el('clear-local').onclick=async()=>{
        if (!confirm('清除本浏览器保存的计算器名单、方案、文件关联和周回进度？')) return;
        await CaptureLink.disconnect();
        for (const key of Object.keys(localStorage)) if (key.startsWith('fgo-public-v1:')) localStorage.removeItem(key);
        location.reload();
    };
    return {choose};
})();

async function readImportFile(file) {
    if (file.size > 25*1024*1024) throw new Error('文件超过 25 MB');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if (bytes[0]===31 && bytes[1]===139) return importUI.choose(await Backup.decode(bytes));
    const text=new TextDecoder().decode(bytes).trim();
    if (text.startsWith('{')) {
        const obj=JSON.parse(text);
        if (obj.users || obj.servants) return importUI.choose(obj);
        if (typeof obj.content==='string') return importUI.choose(await Backup.decode(Uint8Array.from(atob(obj.content),c=>c.charCodeAt(0))));
    }
    const data=RosterCore.captureProfile(text,ALL_DATA.servants.map(s=>s.id));
    previewRecords(data.servants,null);
}
