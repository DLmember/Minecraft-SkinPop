import {randomUUID,createHash,timingSafeEqual} from 'node:crypto';

// createBot serializes renders. A dropped worker can reclaim its lease until the QQ reply deadline.
export function workerQueue(token){
  if (!token || token.length<32) throw new Error('SKINPOP_WORKER_TOKEN must contain at least 32 characters');
  const digest = value=>createHash('sha256').update(value).digest();
  const auth=digest('Bearer '+token);
  let active;
  function render(player,motion){
    return new Promise((resolve,reject)=>{
      if(active)return reject(new Error('worker busy'));
      const id=randomUUID();
      const timer=setTimeout(()=>{active=null;reject(new Error('worker timeout'));},55000);
      active={id,player,motion,until:0,finish(bytes){
        clearTimeout(timer);active=null;
        if(bytes)resolve(bytes);else reject(new Error('worker failed'));
      }};
    });
  }
  async function route(req,res){
    const reply=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(value&&JSON.stringify(value));};
    if(!timingSafeEqual(auth,digest(req.headers.authorization||'')))return reply(403);
    if(req.method!=='POST')return reply(405);
    if(req.url==='/worker/claim'){
      if(!active||active.until>Date.now())return reply(204);
      active.lease=randomUUID();active.until=Date.now()+35000;
      const {id,player,motion,lease}=active;return reply(200,{id,player,motion,lease});
    }
    const job=active;
    if(!job?.lease||req.url!=='/worker/'+job.id||req.headers['x-job-lease']!==job.lease)return reply(409);
    if(req.headers['x-job-failed']==='1'){job.finish();return reply(204);}
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>4194304)return reply(413);chunks.push(chunk);}
    const bytes=Buffer.concat(chunks);
    if(job!==active||req.headers['x-job-lease']!==job.lease)return reply(409);
    if(bytes.length<14||bytes.toString('ascii',0,6)!=='GIF89a')return reply(400);
    job.finish(bytes);return reply(204);
  }
  return {render,route};
}
