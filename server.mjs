import http from 'node:http';
import {createPrivateKey, createPublicKey, randomUUID, sign, verify} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {parseCommand} from './commands.mjs';
import {workerQueue} from './worker-queue.mjs';
import {createQQ} from './qq.mjs';

export function createBot({appId, secret, origin, qq, worker, render = worker?.render || (async (...args)=>(await import('./render.mjs')).renderSkin(...args))}) {
  if (!appId || !secret || new URL(origin).protocol !== 'https:') throw new Error('请配置 QQ_APP_ID、QQ_APP_SECRET 和 HTTPS 格式的 PUBLIC_ORIGIN');
  const secretBytes = Buffer.from(secret);
  const seed = Buffer.alloc(32).fill(secretBytes);
  const privateKey = createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
  const publicKey = createPublicKey(privateKey);
  const seen = new Map(), media = new Map();
  let pending = 0, tail = Promise.resolve();
  function prune(map, limit) {
    for (const [key, value] of map) {
      if (value.until > Date.now() && map.size < limit) break;
      map.delete(key);
    }
  }
  async function handle(event, target, command) {
    if (command.text) return qq.text(target, event.id, command.text);
    let bytes;
    try { bytes = await render(command.player, command.motion); }
    catch { return qq.text(target, event.id, '暂时无法生成 GIF，请检查正版玩家名后重试。'); }
    prune(media, 32);
    const path = '/media/' + randomUUID() + '.gif';
    media.set(path, {bytes, until:Date.now()+600000});
    const url = new URL(path, origin).href;
    try { await qq.gif(target, event.id, url); }
    catch { await qq.text(target, event.id, '下载原始 GIF（10 分钟内有效） ' + url); }
  }

  return http.createServer(async (req, res) => {
    function json(status, body) {
      res.writeHead(status, {'Content-Type':'application/json'});
      res.end(JSON.stringify(body));
    }
    try {
      if(req.method==='GET' && req.url==='/healthz') return json(200,{ok:true,mode:worker?'fabric':'browser'});
      if(worker && req.url.startsWith('/worker/')) return await worker.route(req,res);
      if (['GET','HEAD'].includes(req.method)) {
        const entry = media.get(req.url);
        if (!entry || entry.until <= Date.now()) return json(404, {});
        res.writeHead(200, {'Content-Type':'image/gif','Content-Length':entry.bytes.length,'Cache-Control':'no-store'});
        return res.end(req.method==='GET' ? entry.bytes : undefined);
      }
      if (req.method!=='POST' || req.url!=='/qq/webhook') return json(404, {});
      if (req.headers['x-bot-appid'] !== appId) return json(403, {});
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size>262144) return json(413, {});
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks);
      const {op, t, d} = JSON.parse(raw.toString());
      if (op===13) {
        if (!/^\d{1,16}$/.test(d?.event_ts) || typeof d?.plain_token!=='string' || !/^[a-zA-Z0-9_-]{1,256}$/.test(d.plain_token)) return json(400, {});
        const signature = sign(null,Buffer.from(d.event_ts+d.plain_token),privateKey).toString('hex');
        return json(200,{plain_token:d.plain_token,signature});
      }
      const ts=req.headers['x-signature-timestamp'], sig=req.headers['x-signature-ed25519'];
      if (!/^\d{10}$/.test(ts) || Math.abs(Date.now()/1000-Number(ts))>300 ||
          !/^[0-9a-f]{128}$/i.test(sig) || !verify(null,Buffer.concat([Buffer.from(ts),raw]),publicKey,Buffer.from(sig,'hex'))) return json(403, {});
      const ack = () => json(200,{op:12,d:0});
      if (op!==0 || !['GROUP_AT_MESSAGE_CREATE','C2C_MESSAGE_CREATE'].includes(t)) return ack();
      const group = t==='GROUP_AT_MESSAGE_CREATE';
      const recipient = group ? d?.group_openid : d?.author?.user_openid;
      const command = parseCommand(d?.content);
      if (!recipient || !d.id || !command) return ack();
      const target = '/v2/'+(group?'groups/':'users/')+encodeURIComponent(recipient);
      const id = target+'/'+d.id;
      prune(seen, 8192);
      if (seen.has(id)) return ack();
      seen.set(id,{until:Date.now()+600000});
      ack();
      if (pending>=4) {
        await qq.text(target,d.id,'当前排队人数较多，请稍后重试。');
        return;
      }
      pending++;
      tail = tail.then(()=>handle(d,target,command))
        .catch(error=>console.error('回复失败',error.message))
        .finally(()=>{pending--;});
    } catch(error) {
      if (!res.headersSent) json(400,{});
      else console.error('处理回调失败',error.message);
    }
  });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {QQ_APP_ID:appId,QQ_APP_SECRET:secret}=process.env;
  const origin=process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  const port=Number(process.env.PORT || 8787);
  const worker=process.env.SKINPOP_WORKER_TOKEN?workerQueue(process.env.SKINPOP_WORKER_TOKEN):undefined;
  createBot({appId,secret,origin,worker,qq:createQQ(appId,secret,process.env.QQ_SANDBOX==='1')})
    .listen(port,process.env.HOST||'127.0.0.1',()=>console.log('SkinPop QQ 回调服务已启动，端口 '+port));
}
