export function createQQ(appId, secret, sandbox) {
  const base = sandbox ? 'https://sandbox.api.sgroup.qq.com' : 'https://api.sgroup.qq.com';
  let accessToken, expiresAt = 0;
  async function post(url, data, headers = {}) {
    const response = await fetch(url, {
      method: 'POST', headers: {'Content-Type':'application/json', ...headers},
      body: JSON.stringify(data), signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok || result.code) throw new Error('QQ API ' + response.status + ' / ' + (result.code || 'unknown'));
    return result;
  }
  async function request(path, data) {
    if (Date.now() >= expiresAt) {
      const token = await post('https://bots.qq.com/app/getAppAccessToken', {appId, clientSecret:secret});
      if (!token.access_token) throw new Error('QQ access token missing');
      accessToken = token.access_token;
      expiresAt = Date.now() + (Number(token.expires_in) - 60) * 1000;
    }
    return post(base + path, data, {Authorization:'QQBot ' + accessToken, 'X-Union-Appid':appId});
  }
  return {
    text(target, msgId, content) {
      return request(target + '/messages', {msg_type:0, msg_id:msgId, msg_seq:1, content});
    },
    async gif(target, msgId, url) {
      const file = await request(target + '/files', {file_type:1, url, srv_send_msg:false});
      if (!file.file_info) throw new Error('QQ media upload missing file_info');
      return request(target + '/messages', {msg_type:7, msg_id:msgId, msg_seq:1, media:{file_info:file.file_info}});
    },
  };
}
