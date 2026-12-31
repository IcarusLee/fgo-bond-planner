let solverWorker = null, workerRequestId = 0, workerData = null;
let calculationController = null, calculationTicker, LAST_RESULT_STATE = null;
const workerRequests = new Map(), calculationCache = new Map();
function setCalculationStage(message) { document.getElementById('calculation-stage').textContent = message; }
function cancelCalculation(message = '计算已取消') {
    if (!calculationController) return; setCalculationStage(message); calculationController.abort();
}
function resetWorker(error) {
    solverWorker?.terminate(); solverWorker = null; workerData = null;
    for (const pending of workerRequests.values()) pending.reject(error); workerRequests.clear();
}
function ensureWorker() {
    if (solverWorker && workerData !== ALL_DATA) resetWorker(new Error('数据已更新，请重新计算'));
    if (!solverWorker) {
        workerData = ALL_DATA; solverWorker = new Worker(portableWorker);
        solverWorker.onmessage = event => {
            const pending = workerRequests.get(event.data.id); if (!pending) return;
            if (event.data.stage) { setCalculationStage(event.data.stage); return; }
            workerRequests.delete(event.data.id); pending.resolve(event.data.result);
        };
        solverWorker.onerror = error => resetWorker(new Error(error.message || '计算器运行失败'));
    }
    return solverWorker;
}
async function solveRequest(init) {


    if (init?.signal?.aborted) throw new DOMException('计算已取消','AbortError');
    const params = init?.body?.toString() || '', canonical = new URLSearchParams(params); canonical.sort();
    const key = canonical.toString(), cached = calculationCache.get(key); let result;
    if (cached?.data === ALL_DATA) result = {...cached.result,timings:{cached:true}};
    else {
        result = await new Promise((resolve,reject) => {
            const id = ++workerRequestId;
            const abort = () => resetWorker(new DOMException('计算已取消','AbortError'));
            const cleanup = () => init?.signal?.removeEventListener('abort',abort);
            const worker = ensureWorker();
            workerRequests.set(id,{resolve:value => {cleanup();resolve(value);},reject:error => {cleanup();reject(error);}});
            init?.signal?.addEventListener('abort',abort,{once:true});
            try { worker.postMessage({id,params,data:worker.__hasData ? undefined : ALL_DATA}); worker.__hasData = true; } catch(error) {cleanup();workerRequests.delete(id);reject(error);}
        });
        if (!result.error) { calculationCache.set(key,{data:ALL_DATA,result}); if (calculationCache.size > 12) calculationCache.delete(calculationCache.keys().next().value); }
    }
    return new Response(JSON.stringify(result),{status:result.error ? 400 : 200,headers:{'Content-Type':'application/json'}});
};
