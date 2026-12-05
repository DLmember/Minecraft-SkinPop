class AccountNotFound extends Error {}

async function request(url, signal) {
  const response=await fetch(url,{signal,credentials:'omit'});
  if(response.status===404||response.status===204)throw new AccountNotFound('没有找到这个正版账号，请检查游戏名。');
  if(!response.ok)throw new Error('皮肤服务暂不可用（'+response.status+'）');
  return response;
}
const json=async(url,signal)=>(await request(url,signal)).json();
function skinAccount(name,uuid,source,textures){
  const skin=textures.SKIN;
  if(!skin?.url)throw new Error('没有可用的皮肤信息');
  return {name,uuid,source,capeUrl:textures.CAPE?.url??null,model:skin.metadata?.model==='slim'?'slim':'default',url:skin.url.replace(/^http:/,'https:')};
}
const providers=[
  {delay:0,async run(name,signal){
    const response=await request('https://needcoolershoes.com/api/skin/'+encodeURIComponent(name),signal);
    const uuid=response.headers.get('x-needcoolershoes-uuid'),model=response.headers.get('x-needcoolershoes-model');
    if(!/^[a-f0-9]{32}$/i.test((uuid||'').replaceAll('-',''))||!['classic','slim'].includes(model))throw new Error('皮肤服务缺少账号或模型信息');
    const image=await loadSkinImage(await response.blob(),signal);
    return {name,uuid,source:'NeedCoolerShoes',model:model==='slim'?'slim':'default',image};
  }},
  {delay:250,async run(name,signal){
    const account=await json('https://api.mojang.com/users/profiles/minecraft/'+encodeURIComponent(name),signal);
    const profile=await json('https://sessionserver.mojang.com/session/minecraft/profile/'+account.id,signal);
    const property=profile.properties?.find(p=>p.name==='textures');
    if(!property)throw new Error('没有可用的皮肤信息');
    return skinAccount(account.name,account.id,'Mojang',JSON.parse(atob(property.value)).textures);
  }},
  {delay:600,async run(name,signal){
    const account=await json('https://api.ashcon.app/mojang/v2/user/'+encodeURIComponent(name),signal);
    const skin=account.textures?.skin;
    if(!skin)throw new Error('没有可用的皮肤信息');
    return {name:account.username,uuid:account.uuid,source:'Ashcon 兼容查询',capeUrl:account.textures.cape?.url??null,model:account.textures.slim?'slim':'default',url:skin.data?'data:image/png;base64,'+skin.data:skin.url?.replace(/^http:/,'https:')};
  }},
  {delay:800,async run(name,signal){
    const p=(await json('https://playerdb.co/api/player/minecraft/'+encodeURIComponent(name),signal)).data.player;
    const prop=p.properties.find(x=>x.name==='textures');
    return skinAccount(p.username,p.raw_id,'PlayerDB',JSON.parse(atob(prop.value)).textures);
  }},
  {delay:1000,async run(name,signal){
    const account=await json('https://api.minetools.eu/uuid/'+encodeURIComponent(name),signal);
    if(account.status==='ERR'&&!account.id)throw new AccountNotFound('没有找到这个正版账号，请检查游戏名。');
    if(!account.id)throw new Error('兼容查询暂不可用');
    const profile=await json('https://api.minetools.eu/profile/'+account.id,signal);
    return skinAccount(account.name,account.id,'Minetools 兼容查询',profile.decoded?.textures);
  }},
];

function delay(ms,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  });
}

export async function lookupAccount(name){
  if(!/^[a-zA-Z0-9_]{1,16}$/.test(name))throw new Error('游戏名应为 1–16 位英文字母、数字或下划线。');
  const controller=new AbortController();
  // One deadline covers lookup, body download and image decode for every provider.
  const timer=setTimeout(()=>controller.abort(new DOMException('查询超时','TimeoutError')),10000);
  const signal=controller.signal;
  try {
    return await Promise.any(providers.map(async provider=>{
      await delay(provider.delay,signal);
      const account=await provider.run(name,signal);
      if(!account.image)account.image=await loadSkinImage(account.url,signal);
      signal.throwIfAborted();
      return account;
    }));
  }catch(error){
    if(error.errors?.every(e=>e instanceof AccountNotFound))throw new AccountNotFound('没有找到这个正版账号，请检查游戏名。');
    throw new Error('暂时无法加载皮肤，请稍后重试，或上传本地 PNG 皮肤。');
  }finally{clearTimeout(timer);controller.abort();}
}

export async function loadSkinImage(source, signal) {
  let blob;
  if (source instanceof Blob) {
    if (source.size > 8 * 1024 * 1024) throw new Error('皮肤文件不能超过 8 MB。');
    const bytes = new Uint8Array(await source.slice(0, 8).arrayBuffer());
    if (bytes.join(',') !== '137,80,78,71,13,10,26,10') throw new Error('请选择真正的 PNG 格式皮肤。');
    blob = source;
  } else {
    const response = await fetch(source, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000), credentials: 'omit' });
    if (!response.ok) throw new Error('皮肤图片下载失败，请重试或上传本地皮肤。');
    blob = await response.blob();
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width < 64 || width > 1024 || (width & (width - 1)) !== 0 || (height !== width && height !== width / 2)) {
      throw new Error('皮肤尺寸应为 64×64、64×32 或 2 的整数次幂高清版本（最大宽度 1024）。');
    }
    return image;
  } catch (error) {
    if (error.name === 'EncodingError') throw new Error('无法读取图片，请选择有效的 PNG 皮肤。');
    throw error;
  } finally { URL.revokeObjectURL(url); }
}

export async function accountCape(account){
  const id=account.uuid.replaceAll('-','');
  if(!/^[a-f0-9]{32}$/i.test(id))throw new Error('无效的账号 UUID');
  async function image(url,signal){
    if(!/^https?:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]+$/i.test(url||''))throw new Error('无效的披风地址');
    return loadSkinImage(await (await request(url.replace(/^http:/,'https:'),signal)).blob(),signal);
  }
  if(account.capeUrl){
    try{return await image(account.capeUrl,AbortSignal.timeout(3500));}catch{}
  }else if(account.source==='Mojang')return null;
  const ctrl=new AbortController();
  const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(6500)]);
  const official=async()=>{
    const p=await json('https://sessionserver.mojang.com/session/minecraft/profile/'+id,signal);
    const prop=p.properties.find(x=>x.name==='textures');
    return JSON.parse(atob(prop.value)).textures;
  };
  const mirror=async()=>{
    const p=(await json('https://playerdb.co/api/player/minecraft/'+id,signal)).data.player;
    if(p.raw_id.toLowerCase()!==id.toLowerCase())throw new Error('账号不匹配');
    const prop=p.properties.find(x=>x.name==='textures');
    return JSON.parse(atob(prop.value)).textures;
  };
  let noCape=false;
  try{
    return await Promise.any([official,mirror].map(async lookup=>{
      const textures=await lookup();
      if(!textures.CAPE?.url){noCape=true;throw new Error('无披风');}
      return image(textures.CAPE.url,signal);
    }));
  }catch(e){if(noCape && !account.capeUrl)return null;throw e;}
  finally{ctrl.abort();}
}
