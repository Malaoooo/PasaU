// The deletion handler is called with fakes only. No keys or network calls.
const {test}=require('node:test');
const assert=require('node:assert/strict');
async function run({token='session',body={confirm:'DELETE'},user='self',manifest={uid:'self',files:[]},fail}={}) {
  const {handleDeletion}=await import('../supabase/functions/delete-account/handler.mjs');
  const calls=[];
  const req=new Request('https://example.invalid',{method:'POST',body:JSON.stringify(body),headers:{authorization:'Bearer '+token}});
  const signedClient=access=>({
    auth:{getUser:async value=>access==='session' && value===access?{data:{user:{id:user}}}:{error:'invalid'}},
    rpc:async name=>name==='deletion_manifest'?{data:manifest}:{error:'unexpected'}
  });
  const serverClient=()=>({
    storage:{from:bucket=>({remove:async files=>{calls.push([bucket,files]);return {error:fail==='storage'};}})},
    auth:{admin:{deleteUser:async uid=>{calls.push(['delete',uid]);return {error:fail==='auth'};}}}
  });
  const response=await handleDeletion(req,signedClient,serverClient);
  return {status:response.status,message:(await response.json()).message,calls};
}
test('Deletion refuses missing or invalid sessions, stale login, mismatched identities and passed account IDs',async()=>{
  for (const [options,expected] of [[{token:''},401],[{token:'invalid'},401],[{manifest:null},403],
    [{manifest:{uid:'other',files:[]}},403],[{body:{confirm:'DELETE',id:'other'}},400],[{body:{confirm:'delete'}},400]]) {
    const result=await run(options);
    assert.equal(result.status,expected);assert.deepEqual(result.calls,[]);
  }
});
test('Deletion batches only scoped media, deletes the signed-in account last and stops on storage errors',async()=>{
  const manifest={uid:'self',files:Array.from({length:101},(_,i)=>({bucket:'chat-photos',name:'file-'+i}))};
  manifest.files.push({bucket:'avatars',name:'photo'});
  const result=await run({manifest});
  assert.equal(result.status,200);
  assert.deepEqual(result.calls.map(([name,arg])=>[name,Array.isArray(arg)?arg.length:arg]),[['avatars',1],['chat-photos',100],['chat-photos',1],['delete','self']]);
  const failed=await run({manifest,fail:'storage'});
  assert.equal(failed.status,503);
  assert.deepEqual(failed.calls,[['avatars',['photo']]]);
  assert.equal((await run({fail:'auth'})).status,503);
});
