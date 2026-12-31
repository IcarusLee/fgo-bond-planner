const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {gzipSync} = require('node:zlib');
const vm = require('node:vm');
const roster = require('../src/roster-core.js');
require('../src/raid-core.js');
require('../src/rotation-core.js');
const backup = fetch => vm.runInNewContext(
    readFileSync('src/import.js','utf8').split('const importUI')[0] + '\nBackup',
    {fetch,crypto:require('node:crypto').webcrypto,Blob,TextDecoder,Uint8Array,DecompressionStream,atob}
);

test('login reads latest backup and retains only owned servants', async () => {
    const user = {servants:{1:{cur:{favorite:true,bondLimit:10},bond:8,bondValue:940000},2:{cur:{favorite:false}}}};
    const content = gzipSync(JSON.stringify({users:[user]})).toString('base64');
    const service = backup(async (url,options) => {
        assert.equal(options.credentials,'omit');
        assert.ok(url.startsWith('https://api.chaldea.center/api/v1/'));
        if (url.endsWith('/auth/login')) return Response.json({access_token:'mock'});
        assert.equal(options.headers.Authorization,'Bearer mock');
        if (url.endsWith('/backups')) return Response.json([{id:8,created_at:1},{id:7,created_at:2}]);
        assert.ok(url.endsWith('/backups/7'));
        return Response.json({content});
    });
    const data = await service.download('global','demo','demo');
    const [account] = service.accounts(data,{1:100100,2:100200},new Set([100100,100200]));
    assert.equal(account.servants.length,1);
    assert.equal(account.servants[0].bondPoints,940000);
});

test('partial responses fail and inventory is discarded', () => {
    assert.throws(()=>roster.captureProfile('{}',[1]));
    const file = JSON.stringify({cache:{replaced:{userSvt:[{svtId:1}],userItem:[{itemId:6501,num:100}],
        userSvtCollection:[{svtId:1,friendshipRank:8,friendship:900001,friendshipExceedCount:0}]}}});
    for (const text of [file,Buffer.from(file).toString('base64')]) {
        assert.deepEqual(roster.captureProfile(text,[1]),{servants:[{id:1,bondRank:8,bondPoints:900001,bondCap:10}]});
    }
});

test('two servants reach 9 together, mandatory stays, progress carries forward', () => {
    const curve = require('../data/bond-growth.json')[100100];
    const records = [100,1100,2000,2100].map((left,id)=>({id,bondRank:8,bondCap:10,bondPoints:curve[8]-left}));
    const curves = [curve,curve,curve,curve], fixed = new Set([0]);
    const team = {members:records.map(({id})=>({id,gain:1000}))};
    const batch = RotationCore.plan(team,RotationCore.progress(records,curves,[]),fixed);
    assert.equal(batch.runs,2);
    assert.deepEqual(batch.together,[1,2]);
    assert.deepEqual(RotationCore.exclusions(batch,fixed),[1,2]);
    const next = RotationCore.progress(records,curves,[batch]);
    assert.equal(RotationCore.deadline(next.get(3),1000).latest,1);
    assert.deepEqual(RotationCore.rewind([{...batch,added:[1,2]}],0),{history:[],restore:[1,2]});
});
