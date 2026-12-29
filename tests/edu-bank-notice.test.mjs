import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('app/api/v1/telegram/edu-bank-notice/route.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const id = '10000000-1111-4222-8444-111111111111';
const env = { VERCEL_ENV:'production', EDU_EVIDENCE_RELAY_SECRET:'x'.repeat(32),
  EDU_EVIDENCE_PROFILE_ID:'20000000-1111-4222-8444-111111111111', TELEGRAM_BOT_TOKEN:'fake' };
const chat = {id:12345,type:'private'};
const proof = {kind:'invoice', number:'BAE-BANK-1234-ABCD', amount:1950000};
const recipient = {external_user_id:'12345', external_chat_id:'-99999'};
const ok = (result) => Response.json({ok:true,result});
function setup({user=recipient, lookup=chat, runtime=env, fields=proof, send=()=>ok({chat,message_id:42})}={}) {
  const calls=[], out=[], route={}, filters={};
  let begun = false;
  const query = {
    from(name){assert.equal(name,'os_telegram_users');return this;},
    select(names){assert.equal(names,'external_user_id');return this;},
    eq(key,value){filters[key]=value;return this;},
    async maybeSingle(){return {data:user};},
  };
  const fetch = async (url,init) => {
    const body=JSON.parse(init.body);
    calls.push({url,body,headers:init.headers,redirect:init.redirect});
    if(url.endsWith('/getChat'))return ok(lookup);
    if(url.endsWith('/bank-notice')){
      if(begun)return new Response(null,{status:409});
      begun=true;
      return Response.json(fields);
    }
    if(url.endsWith('/sendMessage')){ out.push(body);return send(); }
    throw Error('unexpected endpoint');
  };
  new Function('exports','require','process','fetch',compiled)(route,name=>name==='@/lib/server/auth'?
    {safeSecretMatch:(a,b)=>a===b}:{createServiceSupabase:()=>query},{env:runtime},fetch);
  const run=(body={id,attempt:1},key=env.EDU_EVIDENCE_RELAY_SECRET)=>route.POST(new Request('https://example.invalid',{
    method:'POST',headers:{authorization:'Bearer '+key},body:JSON.stringify(body),
  }));
  return {run,calls,out,filters};
}
test('no action outside production, without authentication or on invalid input', async()=>{
  for(const runtime of [{...env,VERCEL_ENV:'preview'},{...env,EDU_EVIDENCE_RELAY_SECRET:''}]){
    const mock=setup({runtime});
    assert.equal((await mock.run()).status,401);
    assert.deepEqual(mock.calls,[]);
  }
  const mock=setup();
  assert.equal((await mock.run({},'no')).status,401);
  assert.equal((await mock.run({attempt:0})).status,400);
  assert.deepEqual(mock.calls,[]);
});
test('fixed approved person and private chat only, no group fallback', async()=>{
  for(const opts of [{user:null},{user:{external_user_id:'-99999'}},{lookup:{...chat,type:'group'}},{lookup:{...chat,id:789}}]){
    const mock=setup(opts);
    assert.deepEqual(await (await mock.run()).json(),{result:'waiting'});
    assert.ok(mock.calls.length<=1);
    assert.equal(mock.out.length,0);
  }
});
test('private proof reminder with fixed-origin order link, no caller text or evidence',async()=>{
  for(const [kind,label] of [['business','지출증빙용 현금영수증'],['invoice','세금계산서']]){
    const mock=setup({fields:{...proof,kind,company:'must stay in EDU'}});
    const response=await mock.run({id,attempt:2,chat_id:'-99999',text:'override',url:'https://example.invalid'});
    assert.deepEqual(await response.json(),{result:'sent',messageId:42});
    assert.deepEqual(mock.filters,{status:'approved',profile_id:env.EDU_EVIDENCE_PROFILE_ID});
    assert.equal(mock.calls[1].url,'https://brandyaction-edu.com/api/integrations/brandy-os/bank-notice');
    assert.deepEqual(mock.calls[1].body,{id,attempt:2});
    assert.equal(mock.calls[1].headers.authorization,'Bearer '+env.EDU_EVIDENCE_RELAY_SECRET);
    assert.equal(mock.calls[2].headers.authorization,undefined);
    assert.ok(mock.calls.every(call=>call.redirect==='error'));
    assert.deepEqual(mock.out,[{chat_id:'12345',protect_content:true,
      text:'증빙 발급 대기 · '+label+'\n주문번호 BAE-BANK-1234-ABCD\n실입금액 1,950,000원',
      reply_markup:{inline_keyboard:[[{text:'주문 열기',url:'https://brandyaction-edu.com/admin/orders?order='+id}]]}}]);
    assert.deepEqual(await (await mock.run({id,attempt:2})).json(),{result:'stale'});
    assert.equal(mock.out.length,1);
  }
});
test('invalid proof types and untrusted strings are rejected before send',async()=>{
  for (const patch of [{kind:'personal'},{number:'BAE-BANK-123\nhttps://example.invalid'},{amount:-1}]){
    const mock=setup({fields:{...proof,...patch}});
    assert.deepEqual(await (await mock.run()).json(),{result:'failed'});
    assert.equal(mock.out.length,0);
  }
});
test('uncertain outcomes are held, rate limits are retried',async()=>{
  for(const [send,expected] of [
    [()=>{throw Error('timeout');},{result:'unknown'}],
    [()=>ok({chat:{...chat,id:789},message_id:42}),{result:'unknown'}],
    [()=>Response.json({ok:false,error_code:429,parameters:{retry_after:120}},{status:429}),{result:'retry',delay:120}],
    [()=>Response.json({ok:false,error_code:403},{status:403}),{result:'failed'}],
  ]) assert.deepEqual(await (await setup({send}).run()).json(),expected);
});
