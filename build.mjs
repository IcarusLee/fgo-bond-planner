import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(path,'utf8');
const json=name=>JSON.parse(read('data/'+name+'.json'));
const pack={
    catalog:json('current'),curves:json('bond-growth'),images:json('images'),mapping:json('collection'),
    icons:Object.fromEntries(readdirSync('data/icons').filter(n=>n.endsWith('.png')).sort().map(n=>[n,'data:image/png;base64,'+readFileSync('data/icons/'+n).toString('base64')])),
    worker:read('src/optimizer-core.js')+'\n'+read('src/optimizer-worker.js').replace(/^importScripts.*\n/,'')
};
const script=code=>{
    new vm.Script(code);
    return '<script>\n'+code.replace(/<\/script/gi,'<\\/script')+'\n</script>';
};
const libs='<style>'+read('vendor/pico.css')+'\n'+read('src/rotation.css')+'</style>\n'+script(read('vendor/lucide.js'));
const parts=['assets','app','roster-core','roster','picker','worker-client','raid-core','rotation-core','capture-link','rotation','import'];
const app='<script type="application/json" id="resources">'+JSON.stringify(pack).replaceAll('<','\\u003c')+'</script>\n'+parts.map(name=>script(read('src/'+name+'.js'))).join('\n');
const html=read('src/template.html').replace('<!-- libraries -->',()=>libs).replace('<!-- application -->',()=>app)
    .replace('</body>',()=>'<template id="licenses">'+['LICENSE','vendor/lucide.LICENSE','vendor/pico.LICENSE'].map(read).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/FGO-Bond-Planner.html',html);
