/* Browser-local exact cost/count DP over compressed servant profiles. */
(function(root) {
  const TEA = 9403520, LUNCH = 9401970, TOP = 5;
  const filters = ce => (ce.filters || []).map(f => Array.isArray(f) ? f : [f.traits ?? f.Traits ?? [], f.effect ?? f.Effect ?? 0]);
  const supportCandidate = ce => ce.id === TEA || ce.id === LUNCH || filters(ce).some(f => f[1] >= 20);
  function calculate(data, query) {
    const start = performance.now(), p = new URLSearchParams(query);
    const num = k => Number.parseInt(p.get(k), 10) || 0;
    const ids = k => p.getAll(k).map(Number).filter(Number.isInteger);
    const set = k => new Set(ids(k));
    const C = num('costlimit'), N = num('svtlimit'), L = num('celimit'), S = Math.max(0,num('supportlimit')), base = num('basebond');
    const server = p.get('server') || 'CN', traits = set('allowtraits'), events = set('selected_events');
    const required = ids('includesvt'), forms = p.getAll('includesvtdiff'), mandatory = new Map(required.map((id,i)=>[id,forms[i] ?? 'default']));
    const bond15 = set('bond15svt');
    if ([...bond15].some(id=>!mandatory.has(id))) return {error:'15绊标记只能用于必选从者'};
    if ([...bond15].some(id=>set('excludesvt').has(id))) return {error:'15绊必选从者不能同时被排除'};
    const bond15Rate = 25*bond15.size;
    const excluded = set('excludesvt'), locked = set('includece'), omit = set('excludece'), supportLocked = set('includesupportce'), supportOmit = set('excludesupportce');
    const frontMode = ['supportFront','supportBack'].includes(p.get('frontmode')) ? p.get('frontmode') : 'off';
    const frontCap = Math.min(N,frontMode==='supportFront'?2:frontMode==='supportBack'?3:0);
    const frontLock = frontMode!=='off' && p.get('frontlock')==='true';
    if (frontLock && mandatory.size>frontCap) return {error:'必选前排人数超过前排容量，请增加自有前排位置或关闭必选前排限制'};
    const backBase = frontMode==='supportFront'?Math.floor(base*(1+40/1000)):base;
    const frontBase = Math.floor(base*(1+(frontMode==='supportFront'?240:200)/1000));
    const empty = () => ({teams:[],duration:Math.round(performance.now()-start)});
    if (L >= 12 && !traits.size) return {error:'戴冠战必须进行职阶筛选'};
    if (L<0 || L>12 || N<0 || N>6 || C<0 || C>999 || S>2) return {error:'计算条件超出范围'};
    if (supportLocked.size>S) return {error:'锁定助战礼装数量不能超过助战礼装数量'};
    if (mandatory.size>N || locked.size>L) return empty();
    const ces = data.craftEssences.filter(c=>server==='JP'||c.server!=='JP').map(c=>({...c,fs:filters(c)}));
    const selfPool = ces.filter(c=>!omit.has(c.id)), supportPool=ces.filter(c=>!supportOmit.has(c.id)&&supportCandidate(c));
    if ([...locked].some(id=>!selfPool.some(c=>c.id===id)) || [...supportLocked].some(id=>!supportPool.some(c=>c.id===id))) return empty();
    const ceIndex = new Map(ces.map((c,i)=>[c.id,i]));
    const supports=[];
    const supportFixed=supportPool.filter(c=>supportLocked.has(c.id)), supportFree=supportPool.filter(c=>!supportLocked.has(c.id));
    function supportDFS(i,picked) {
      if(picked.length===S) { supports.push(picked.slice()); return; }
      for(let j=i;j<=supportFree.length-(S-picked.length);j++){picked.push(supportFree[j]);supportDFS(j+1,picked);picked.pop();}
    }
    supportDFS(0,supportFixed.slice());
    if(!supports.length) return empty();

    const overrides=new Map((data.cnServants||[]).map(s=>[s.id,s])), unavailable=new Set(data.cnUnavailable||[]);
    const servants=(server==='CN'? data.servants.filter(s=>!unavailable.has(s.id)).map(s=>overrides.get(s.id)||s):data.servants)
      .filter(s=>!excluded.has(s.id)&&(mandatory.has(s.id)||!traits.size||Object.values(s.diff).some(d=>d.traits.some(t=>traits.has(t)))));
    if ([...mandatory.keys()].some(id=>!servants.some(s=>s.id===id))) return empty();
    // The first matching filter is the applicable effect (OR alternatives do not stack).
    const effect=(ce,ts)=>{const f=ce.fs.find(([tr])=>tr.every(t=>ts.has(t)));return f?f[1]:0;};
    const profiles=new Map(), groups=[], allForms=[];
    for(const s of servants){
      let event=0;
      if(p.get('enable_event_bonus')==='true'){
        event=(s.event_bonuses?.[server]||[]).reduce((v,b)=>v+(events.has(b.id)?b.bonus:0),0);
        const extra=(s.event_extra_bonuses?.[server]||[]).reduce((v,b)=>v+(events.has(b.id)?b.bonus/100:0),0);
        if(extra>0)event+=Math.round((extra-1)*100);
      }
      const fixed=mandatory.has(s.id), key=mandatory.get(s.id), maxBond=bond15.has(s.id);
      const variants=Object.entries(s.diff).sort(([a],[b])=>a==='default'?-1:b==='default'?1:a.localeCompare(b))
        .filter(([k])=>!fixed||!s.diff[key]||k===key)
        .map(([k,d])=>({key:k,cost:d.cost,effects:ces.map(c=>effect(c,new Set(d.traits))),event}));
      if(!variants.length)continue;
      // Same entire effect/cost profile => identical score under every CE combination.
      const signature=JSON.stringify(variants.map(v=>[v.cost,v.event,v.effects]));
      let group=fixed?null:profiles.get(signature);
      if(!group){
        group={fixed,maxBond,members:[],forms:variants.map(v=>{const f={...v,index:allForms.length};allForms.push(f);return f;})};
        groups.push(group);if(!fixed)profiles.set(signature,group);
      }
      if(group.members.length<N||fixed)group.members.push({id:s.id,keys:variants.map(v=>v.key)});
    }
    const F=allForms.length;
    const userPct=new Float64Array(F),userDirect=new Float64Array(F);
    const selfEffects=ces.map((c,i)=>allForms.map(f=>f.effects[i]));
    const supportEffects=supports.map(combo=>{
      const pct=new Float64Array(F),direct=new Float64Array(F);
      for(const c of combo){const v=selfEffects[ceIndex.get(c.id)];for(let i=0;i<F;i++){const e=c.id===TEA?15:v[i];if(e>0)pct[i]+=e;else direct[i]-=e;}}
      return {pct,direct};
    });
    const ownFixed=selfPool.filter(c=>locked.has(c.id));
    const free=selfPool.filter(c=>!locked.has(c.id));
    // For universally applicable percent CEs of equal cost, a stronger unused
    // card can always substitute for a weaker one. Enumerate each prefix, not
    // every permutation/subset. Separate COST buckets keep 9-cost cards eligible.
    const buckets=new Map(), choices=[];
    for(const c of free){
      if(c.fs.length===1 && c.fs[0][0].length===0 && c.fs[0][1]>0){
        if(!buckets.has(c.cost))buckets.set(c.cost,[]);
        buckets.get(c.cost).push(c);
      }else choices.push([c]);
    }
    for(const list of buckets.values()){list.sort((a,b)=>b.fs[0][1]-a.fs[0][1]||a.id-b.id);choices.push(list);}
    // Explore large bonus sets first to obtain a useful bound quickly.
    choices.sort((a,b)=>Math.max(...b[0].fs.map(f=>f[1]))-Math.max(...a[0].fs.map(f=>f[1])));
    const top=[];
    const better=(a,b)=>a.TotalBond>b.TotalBond||a.TotalBond===b.TotalBond&&a.TotalCost>b.TotalCost;
    const canBeat=(bond,cost)=>top.length<TOP||better({TotalBond:bond,TotalCost:cost},top.at(-1));
    function add(team){if(!canBeat(team.TotalBond,team.TotalCost))return;top.push(team);top.sort((a,b)=>b.TotalBond-a.TotalBond||b.TotalCost-a.TotalCost);if(top.length>TOP)top.pop();}
    const own=ownFixed.slice();
    function adjust(c,sign){
      const effects=selfEffects[ceIndex.get(c.id)];
      for(let i=0;i<F;i++){const e=effects[i];if(e>0)userPct[i]+=sign*e;else userDirect[i]-=sign*e;}
    }
    ownFixed.forEach(c=>adjust(c,1));
    const slots=N-mandatory.size;
    const width=C+1, size=(slots+1)*width, NEG=-Infinity;
    const dp=new Float64Array(size), paths=new Int32Array(size*slots);
    const costGroups=Array.from({length:C+1},()=>[]);
    const upper=[];
    // Reusable group records, with each representative contributing one unique servant.
    const records=groups.map(g=>g.members.map((m,i)=>({g,m,form:0,bond:0,cost:0})));
    function evalOwn(ceCost){
      for(let si=0;si<supports.length;si++){
        const {pct,direct}=supportEffects[si];
        let fixedBond=0,fixedCost=ceCost;
        const fixed=[];
        for(const g of costGroups)g.length=0;
        upper.length=0;
        for(let gi=0;gi<groups.length;gi++){
          const group=groups[gi], recs=records[gi];
          let best=-Infinity,bestCost=Infinity,bestForm=0;
          for(let vi=0;vi<group.forms.length;vi++){
            const f=group.forms[vi], i=f.index;
            const bond=group.maxBond?0:base+Math.trunc(base*(userPct[i]+pct[i]+f.event+bond15Rate)/100)+userDirect[i]+direct[i];
            if(bond>best||bond===best&&f.cost<bestCost){best=bond;bestCost=f.cost;bestForm=vi;}
          }
          if(group.fixed){const r=recs[0];r.form=bestForm;r.bond=best;r.cost=bestCost;fixed.push(r);fixedCost+=bestCost;fixedBond+=best;continue;}
          if(!slots||bestCost>C-ceCost)continue;
          const arr=costGroups[bestCost];
          let at=arr.findIndex(x=>x.bond<best);if(at<0)at=arr.length;
          if(at>=slots)continue;
          for(const r of recs){if(at>=slots)break;r.form=bestForm;r.bond=best;r.cost=bestCost;arr.splice(at++,0,r);}
          if(arr.length>slots)arr.length=slots;
        }
        const budget=C-fixedCost;if(budget<0)continue;
        // Upper bound ignoring COST; safe to drop combinations that cannot enter top 5.
        for(let c=0;c<=budget;c++)for(const r of costGroups[c])upper.push(r.bond);
        upper.sort((a,b)=>b-a);
        let bound=fixedBond;for(let i=0;i<Math.min(slots,upper.length);i++)bound+=Math.max(0,upper[i]);
        if(!canBeat(bound,C))continue;
        function emit(bond,cost,selected){
          if(!canBeat(bond,cost))return;
          const chosen=fixed.concat(selected);
          const contribution=(ce,isSupport)=>chosen.reduce((sum,r)=>{
            if(r.g.maxBond)return sum;
            const e=isSupport&&ce.id===TEA?15:r.g.forms[r.form].effects[ceIndex.get(ce.id)];
            return sum+(e>0?Math.trunc(base*e/100):-e);
          },0);
          add({Servants:chosen.map(r=>r.m.id),DiffChoice:chosen.map(r=>r.m.keys[r.form]),TotalBond:bond,TotalCost:cost,BondGains:chosen.map(r=>r.bond),Bond15Servants:chosen.filter(r=>r.g.maxBond).map(r=>r.m.id),Bond15Bonus:bond15Rate,
            CraftEssences:own.map(c=>({id:c.id,contribution:contribution(c,false)})),
            SupportCraftEssences:supports[si].map(c=>({id:c.id,contribution:contribution(c,true)}))});
        }
        if(!slots||!upper.length){emit(fixedBond,fixedCost,[]);continue;}
        const items=[]; for(let c=0;c<=budget;c++)items.push(...costGroups[c]);
        dp.fill(NEG);dp[0]=0;
        let seen=0;
        for(let idx=0;idx<items.length;idx++){
          const r=items[idx];seen++;
          for(let k=Math.min(seen,slots);k>=1;k--){
            const prev=(k-1)*width,cur=k*width;
            for(let c=budget;c>=r.cost;c--){
              const src=prev+c-r.cost,dst=cur+c,val=dp[src]+r.bond;
              if(val>dp[dst]){
                dp[dst]=val;
                const from=src*slots,to=dst*slots;
                for(let j=0;j<k-1;j++)paths[to+j]=paths[from+j];
                paths[to+k-1]=idx;
              }
            }
          }
        }
        // Same ranking policy as the previous solver; avoid constructing losing teams.
        const candidates=[];
        for(let k=1;k<=slots;k++)for(let c=0;c<=budget;c++){
          const state=k*width+c,bond=fixedBond+dp[state],cost=fixedCost+c;
          if(dp[state]===NEG||!canBeat(bond,cost))continue;
          candidates.push({k,state,bond,cost});
        }
        candidates.sort((a,b)=>b.bond-a.bond||b.cost-a.cost);
        for(const a of candidates.slice(0,TOP)){
          const selected=[];for(let i=0;i<a.k;i++)selected.push(items[paths[a.state*slots+i]]);
          emit(a.bond,a.cost,selected);
        }
      }
    }
    // Position-aware DP. Each item can occupy exactly one front/back role.
    // Retain the best N representatives per role/COST; an omitted item can
    // always be replaced by an unused retained item in that same role.
    const roleWidth=frontCap+1, frontSize=(N+1)*roleWidth*width;
    const frontDP=new Float64Array(frontSize),frontPaths=new Int32Array(frontSize*N);
    const roleBuckets=[Array.from({length:C+1},()=>[]),Array.from({length:C+1},()=>[])];
    const roleRecords=groups.map(g=>g.members.map(m=>({g,m,bond:[0,0],cost:[0,0],form:[0,0]})));
    const roleBases=[backBase,frontBase];
    function evalFront(ceCost){
      const budget=C-ceCost;
      for(let si=0;si<supports.length;si++){
        const {pct,direct}=supportEffects[si];
        const fixed=[];
        for(const buckets of roleBuckets)for(const bucket of buckets)bucket.length=0;
        for(let gi=0;gi<groups.length;gi++){
          const g=groups[gi], rr=roleRecords[gi];
          let b0=NEG,b1=NEG,c0=Infinity,c1=Infinity,f0=0,f1=0;
          for(let vi=0;vi<g.forms.length;vi++){
            const f=g.forms[vi],i=f.index,rate=userPct[i]+pct[i]+f.event+bond15Rate,flat=userDirect[i]+direct[i];
            const a=g.maxBond?0:Math.floor(backBase*(1+rate/100))+flat;
            const b=g.maxBond?0:Math.floor(frontBase*(1+rate/100))+flat;
            if(a>b0||a===b0&&f.cost<c0){b0=a;c0=f.cost;f0=vi;}
            if(b>b1||b===b1&&f.cost<c1){b1=b;c1=f.cost;f1=vi;}
          }
          if(g.fixed){
            const r=rr[0];r.bond[0]=b0;r.bond[1]=b1;r.cost[0]=c0;r.cost[1]=c1;r.form[0]=f0;r.form[1]=f1;fixed.push(r);
            continue;
          }
          if(!slots)continue;
          for(let role=0;role<2;role++){
            const cost=role?c1:c0,bond=role?b1:b0;
            if(cost>budget||cost<0)continue;
            const bucket=roleBuckets[role][cost];let at=bucket.findIndex(x=>x.bond[role]<bond);
            if(at<0)at=bucket.length;
            if(at>=slots)continue;
            for(const r of rr){if(at>=slots)break;
              r.bond[0]=b0;r.bond[1]=b1;r.cost[0]=c0;r.cost[1]=c1;r.form[0]=f0;r.form[1]=f1;
              bucket.splice(at++,0,r);
            }
            if(bucket.length>slots)bucket.length=slots;
          }
        }
        // A safe upper bound, with distinct slots but relaxed COST and identity.
        const pool=[[],[]];
        const unique=new Set();
        for(let role=0;role<2;role++)for(let c=0;c<=budget;c++)for(const r of roleBuckets[role][c]){pool[role].push(r.bond[role]);unique.add(r);}
        for(const r of fixed)for(let role=0;role<2;role++)pool[role].push(r.bond[role]);
        let bound=0;
        for(let role=0;role<2;role++){
          pool[role].sort((a,b)=>b-a);const cap=role?frontCap:N-frontCap;
          for(let i=0;i<Math.min(cap,pool[role].length);i++)bound+=Math.max(0,pool[role][i]);
        }
        if(!canBeat(bound,C))continue;
        // Relaxed COST bound: charge each slot a nonnegative price per COST,
        // then refund the budget. It can only overestimate the best feasible team.
        // This avoids most position-aware DP runs on expensive CE combinations.
        if(top.length===TOP){
          let pruned=false;
          for(const price of [20,40,80]){
            let estimate=price*budget;
            for(let role=0;role<2;role++){
              const values=[];
              for(let c=0;c<=budget;c++)for(const r of roleBuckets[role][c])values.push(r.bond[role]-price*c);
              for(const r of fixed)values.push(r.bond[role]-price*r.cost[role]);
              values.sort((a,b)=>b-a);
              const cap=role?frontCap:N-frontCap;
              for(let i=0;i<Math.min(cap,values.length);i++)estimate+=Math.max(0,values[i]);
            }
            if(!canBeat(estimate,C)){pruned=true;break;}
          }
          if(pruned)continue;
        }
        const items=fixed.concat([...unique]);
        frontDP.fill(NEG);frontDP[0]=0;
        let seen=0;
        for(let idx=0;idx<items.length;idx++){
          const r=items[idx],must=idx<fixed.length;seen++;
          // Mandatory items must be taken; optional items can be skipped.
          const minK=must?seen:fixed.length+1;
          for(let k=Math.min(seen,N);k>=minK;k--){
            for(let f=Math.min(frontCap,k);f>=Math.max(0,k-(N-frontCap));f--){
              const dstRow=(k*roleWidth+f)*width;
              for(let role=0;role<2;role++){
                if(must&&frontLock&&!role)continue;
                if(role>f||f-role>k-1||k-f<1-role)continue;
                const cost=r.cost[role];if(cost>budget)continue;
                const srcRow=((k-1)*roleWidth+f-role)*width;
                for(let c=budget;c>=cost;c--){
                  const src=srcRow+c-cost,dst=dstRow+c,val=frontDP[src]+r.bond[role];
                  if(val>frontDP[dst]){
                    frontDP[dst]=val;
                    const from=src*N,to=dst*N;
                    for(let j=0;j<k-1;j++)frontPaths[to+j]=frontPaths[from+j];
                    frontPaths[to+k-1]=idx*2+role;
                  }
                }
              }
            }
          }
          if(must){
            // Remove states before this mandatory item so later items cannot skip it.
            frontDP.fill(NEG,(seen-1)*roleWidth*width,seen*roleWidth*width);
          }
        }
        const candidates=[];
        for(let k=Math.max(1,fixed.length);k<=N;k++){
          const f=Math.min(k,frontCap),row=(k*roleWidth+f)*width;
          for(let c=0;c<=budget;c++){
            const value=frontDP[row+c];if(value===NEG||!canBeat(value,c+ceCost))continue;
            candidates.push({k,state:row+c,bond:value,cost:c+ceCost});
          }
        }
        candidates.sort((a,b)=>b.bond-a.bond||b.cost-a.cost);
        for(const a of candidates.slice(0,TOP)){
          if(!canBeat(a.bond,a.cost))continue;
          const chosen=[];
          for(let j=0;j<a.k;j++){
            const code=frontPaths[a.state*N+j],r=items[code>>1],role=code&1;
            chosen.push({r,role,form:r.form[role]});
          }
          chosen.sort((a,b)=>b.role-a.role);
          const contribution=(ce,isSupport)=>chosen.reduce((sum,{r,role,form})=>{
            if(r.g.maxBond)return sum;
            const e=isSupport&&ce.id===TEA?15:r.g.forms[form].effects[ceIndex.get(ce.id)];
            return sum+(e>0?Math.trunc(roleBases[role]*e/100):-e);
          },0);
          add({Servants:chosen.map(({r})=>r.m.id),DiffChoice:chosen.map(({r,form})=>r.m.keys[form]),
            TotalBond:a.bond,TotalCost:a.cost,FrontMode:frontMode,FrontlineCount:Math.min(a.k,frontCap),
            BondGains:chosen.map(({r,role})=>r.bond[role]),Bond15Servants:chosen.filter(({r})=>r.g.maxBond).map(({r})=>r.m.id),Bond15Bonus:bond15Rate,
            CraftEssences:own.map(c=>({id:c.id,contribution:contribution(c,false)})),
            SupportCraftEssences:supports[si].map(c=>({id:c.id,contribution:contribution(c,true)}))});
        }
      }
    }
    let minFormCost=0;for(const g of groups)if(g.fixed)minFormCost+=Math.min(...g.forms.map(f=>f.cost));
    const fixedCost=ownFixed.reduce((v,c)=>v+c.cost,0);
    function dfs(i,cost){
      if(cost+minFormCost>C)return;
      if(i===choices.length||own.length===L){(frontMode==='off'?evalOwn:evalFront)(cost);return;}
      const list=choices[i];let added=0,cur=cost;
      // Larger prefixes first; then zero case.
      for(const c of list){if(own.length===L||cur+c.cost+minFormCost>C)break;own.push(c);adjust(c,1);cur+=c.cost;added++;}
      for(;added>0;added--){
        dfs(i+1,cur);const c=own.pop();adjust(c,-1);cur-=c.cost;
      }
      dfs(i+1,cost);
    }
    dfs(0,fixedCost);
    return {teams:top,duration:Math.round(performance.now()-start)};
  }
  root.FgoOptimizer={calculate,supportCandidate};
})(typeof self!=='undefined'?self:globalThis);
