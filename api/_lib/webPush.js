"use strict";
// Web Push without a library: VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8291, RFC 8188), all with
// node:crypto. The npm "web-push" 4.x is ESM only, which this CommonJS API can't require() on Vercel (see the
// firebase-admin 14 incident), and the protocol is small.
const crypto=require('node:crypto');

const b64=value=>Buffer.from(value).toString('base64url');
const unb64=value=>Buffer.from(String(value||''),'base64url');

// Push services of the browsers that support Web Push. A subscription pointing anywhere else is refused, so the
// server never posts to an address a client made up.
const PUSH_HOSTS=[/^fcm\.googleapis\.com$/,/^android\.googleapis\.com$/,/(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,/(^|\.)notify\.windows\.com$/];
function isPushEndpoint(value){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&PUSH_HOSTS.some(pattern=>pattern.test(url.hostname));
  }catch{return false;}
}

// A new key pair, in the usual form: public = uncompressed P-256 point, private = the 32-byte scalar (base64url).
function generateVapidKeys(){
  const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();
  return {publicKey:b64(ecdh.getPublicKey()),privateKey:b64(ecdh.getPrivateKey())};
}
function vapidPrivateKey(publicKey,privateKey){
  const point=unb64(publicKey),scalar=unb64(privateKey);
  if(point.length!==65||point[0]!==4||scalar.length!==32)throw new Error('Invalid VAPID keys');
  return crypto.createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',d:b64(scalar),x:b64(point.subarray(1,33)),y:b64(point.subarray(33))}});
}
function vapidHeader(endpoint,{publicKey,privateKey,subject},now=Date.now()){
  const audience=new URL(endpoint).origin;
  const header=b64(JSON.stringify({typ:'JWT',alg:'ES256'}));
  const claims=b64(JSON.stringify({aud:audience,exp:Math.floor(now/1000)+12*3600,sub:subject}));
  const signature=crypto.sign('sha256',Buffer.from(`${header}.${claims}`),{key:vapidPrivateKey(publicKey,privateKey),dsaEncoding:'ieee-p1363'});
  return `vapid t=${header}.${claims}.${b64(signature)}, k=${publicKey}`;
}

const hmac=(key,data)=>crypto.createHmac('sha256',key).update(data).digest();
// One aes128gcm record (payloads here are far below 4 KB).
function encrypt(payload,{p256dh,auth},{salt=crypto.randomBytes(16),serverKeys}={}){
  const receiver=unb64(p256dh),secret=unb64(auth);
  if(receiver.length!==65||secret.length<16)throw new Error('Invalid subscription keys');
  const ecdh=crypto.createECDH('prime256v1');
  if(serverKeys)ecdh.setPrivateKey(serverKeys);else ecdh.generateKeys();
  const sender=ecdh.getPublicKey(),shared=ecdh.computeSecret(receiver);
  const ikm=hmac(hmac(secret,shared),Buffer.concat([Buffer.from('WebPush: info\0'),receiver,sender,Buffer.from([1])]));
  const prk=hmac(salt,ikm);
  const key=hmac(prk,Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0,16);
  const nonce=hmac(prk,Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0,12);
  const cipher=crypto.createCipheriv('aes-128-gcm',key,nonce);
  const body=Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload),Buffer.from([2])])),cipher.final(),cipher.getAuthTag()]);
  const header=Buffer.alloc(21);salt.copy(header,0);header.writeUInt32BE(4096,16);header[20]=sender.length;
  return Buffer.concat([header,sender,body]);
}

// Sends one message. Resolves to {status}; 404/410 mean the subscription is gone for good.
async function sendPush(subscription,payload,vapid,{ttl=24*3600,urgency='normal',topic,fetchImpl=fetch}={}){
  if(!isPushEndpoint(subscription.endpoint))return {status:400,gone:true};
  const headers={'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:String(ttl),Urgency:urgency,
    Authorization:vapidHeader(subscription.endpoint,vapid)};
  // A topic replaces an undelivered message with the same topic (≤32 base64url characters).
  if(topic)headers.Topic=crypto.createHash('sha256').update(topic).digest('base64url').slice(0,32);
  const response=await fetchImpl(subscription.endpoint,{method:'POST',headers,body:encrypt(JSON.stringify(payload),subscription),
    redirect:'error',signal:AbortSignal.timeout(10000)});
  return {status:response.status,gone:response.status===404||response.status===410};
}

module.exports={isPushEndpoint,generateVapidKeys,vapidHeader,encrypt,sendPush};
