importScripts('/optimizer-core.js?v=20261226-bond15');
let dataset;
self.onmessage = event => {
  const {id,params,data} = event.data;
  const started=performance.now();
  try {
    if(data)dataset=data;
    if(!dataset) throw new Error('计算数据尚未准备好');
    self.postMessage({id,stage:'正在求解队伍…'});
    const result=self.FgoOptimizer.calculate(dataset,params);
    result.timings={download:0,init:0,total:performance.now()-started};
    self.postMessage({id,result});
  } catch(error) { self.postMessage({id,result:{error:error.message || String(error)}}); }
};
