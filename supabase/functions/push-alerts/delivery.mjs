// The worker only sends category labels, never student names, message bodies or handover codes.
export async function deliver(jobs, send) {
  const done=[],gone=[];
  for(let i=0;i<jobs.length;i+=8){
    await Promise.all(jobs.slice(i,i+8).map(async job=>{
      try{
        const u=new URL(job.endpoint);
        if(u.protocol!=='https:'||u.port||u.username||u.password||
          !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname)){
          gone.push(job.id);return;
        }
        await send({endpoint:job.endpoint,keys:job.keys},JSON.stringify({kind:job.kind,lang:job.lang}),{TTL:300,timeout:6000});
        done.push(job.id);
      }catch(e){
        if([404,410].includes(e.statusCode))gone.push(job.id);
        // Other failures remain leased for a bounded retry by the database.
      }
    }));
  }
  return {p_done:done,p_gone:gone};
}
