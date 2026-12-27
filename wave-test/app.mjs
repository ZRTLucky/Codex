// site/device-auth.mjs
var DB = "cad-preview-device-keys";
var STORE = "keys";
function database() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "scope" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(Error("\u65E0\u6CD5\u8BFB\u53D6\u6B64\u8BBE\u5907\u7684\u767B\u5F55\u8BB0\u5F55"));
    r.onblocked = () => reject(Error("\u6B64\u8BBE\u5907\u7684\u767B\u5F55\u8BB0\u5F55\u6682\u65F6\u4E0D\u53EF\u7528"));
  });
}
async function transaction(mode2, action) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode2), r = action(t.objectStore(STORE));
      t.oncomplete = () => resolve(r?.result);
      t.onabort = t.onerror = () => reject(Error("\u65E0\u6CD5\u4FDD\u5B58\u6B64\u8BBE\u5907\u7684\u767B\u5F55\u8BB0\u5F55"));
    });
  } finally {
    db.close();
  }
}
async function rememberedKey(scope) {
  const r = await transaction("readonly", (s) => s.get(scope));
  const k = r?.key;
  return k instanceof CryptoKey && !k.extractable && k.algorithm.name === "AES-GCM" && k.algorithm.length === 256 && k.usages.includes("decrypt") ? k : null;
}
function rememberKey(scope, page2, key) {
  return transaction("readwrite", (s) => s.put({ scope, page: page2, key, createdAt: Date.now() }));
}
async function forgetPageKeys(page2) {
  const records = await transaction("readonly", (s) => s.getAll());
  return transaction("readwrite", (s) => {
    for (const r of records) if (r.page === page2) s.delete(r.scope);
  });
}
var decode = (s) => {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]+$/.test(s)) throw Error("\u9884\u89C8\u89E3\u9501\u914D\u7F6E\u4E0D\u6B63\u786E");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));
};
async function importAccessKey(value, manifest) {
  let raw;
  if (/^RP1\.[A-Za-z0-9_-]{43}$/.test(value)) raw = decode(value.slice(4));
  else {
    const a = manifest.passwordUnlock;
    if (!a) throw Error("\u8BF7\u8F93\u5165\u5B8C\u6574\u7684 RP1. \u8BBF\u95EE\u5BC6\u94A5");
    if (a.version !== 1 || a.kdf !== "PBKDF2-SHA256" || !Number.isInteger(a.iterations) || a.iterations < 6e5 || a.iterations > 2e6) throw Error("\u9884\u89C8\u89E3\u9501\u914D\u7F6E\u4E0D\u6B63\u786E");
    const salt = decode(a.salt), blob = decode(a.wrappedKey);
    if (salt.length !== 16 || blob.length !== 64 || new TextDecoder().decode(blob.slice(0, 4)) !== "RPV1") throw Error("\u9884\u89C8\u89E3\u9501\u914D\u7F6E\u4E0D\u6B63\u786E");
    const encoded = new TextEncoder().encode(value);
    const passwordKey = await crypto.subtle.importKey("raw", encoded, "PBKDF2", false, ["deriveKey"]);
    encoded.fill(0);
    const wrapping = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: a.iterations }, passwordKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.slice(4, 16), additionalData: new TextEncoder().encode("rp1:" + manifest.packageId + ":access-key"), tagLength: 128 }, wrapping, blob.slice(16)));
  }
  if (raw.length !== 32) throw Error("\u8BBF\u95EE\u5BC6\u7801\u6216\u5BC6\u94A5\u4E0D\u6B63\u786E");
  try {
    return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
  } finally {
    raw.fill(0);
  }
}

var $2 = (id) => document.getElementById(id);
var decoder = new TextDecoder();
var encoder = new TextEncoder();
var page = location.origin + location.pathname;
var lockFlag = "yu-stage-only-locked";
var busy = false;
function status(message, error2 = false) {
  $2("auth-status").textContent = message;
  $2("auth-status").classList.toggle("error", error2);
}
function requireValue(ok, message = "\u9884\u89C8\u5305\u683C\u5F0F\u6216\u5B8C\u6574\u6027\u4E0D\u6B63\u786E") {
  if (!ok) throw Error(message);
}
function safeUrl(value, parent) {
  const url = new URL(value, parent);
  requireValue(!url.username && !url.password && !url.hash && !url.search);
  requireValue(url.origin === location.origin || url.protocol === "https:" && (url.hostname === "raw.githubusercontent.com" || url.hostname.endsWith(".github.io")));
  return url;
}
async function read(url, limit, cache="no-store") {
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache });
  if (!response.ok) throw Error("\u4E0B\u8F7D\u5931\u8D25\uFF08HTTP " + response.status + "\uFF09");
  const buffer = await response.arrayBuffer();
  requireValue(buffer.byteLength <= limit);
  return buffer;
}
async function readJson(url, limit) {
  return JSON.parse(decoder.decode(await read(url, limit)));
}
async function digest(buffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function decrypt(descriptor, aad, key, parent) {
  requireValue(/^data\/[a-f0-9]{64}\.enc$/.test(descriptor.path) && descriptor.path === "data/" + descriptor.sha256 + ".enc");
  const assetUrl=safeUrl(descriptor.path,parent);
  let bytes=await read(assetUrl,descriptor.bytes,"force-cache");
  if(bytes.byteLength!==descriptor.bytes || await digest(bytes)!==descriptor.sha256){bytes=await read(assetUrl,descriptor.bytes,"reload");requireValue(bytes.byteLength===descriptor.bytes && await digest(bytes)===descriptor.sha256);}
  
  const blob = new Uint8Array(bytes);
  requireValue(decoder.decode(blob.subarray(0, 4)) === "RPV1");
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.subarray(4, 16), additionalData: encoder.encode(aad), tagLength: 128 }, key, blob.subarray(16));
}
const isShowroom=true;
if(isShowroom){
 document.title="LOYO 乐游 · 御 · 设计预览";
 document.querySelector("#gate .eyebrow").textContent="LOYO 乐游 · 御";
 document.querySelector(".wordmark strong").textContent="LOYO 乐游 · 御";
 $2("title").textContent="产品展示预览";
 $2("note").textContent="输入原访问密码，查看转台与材质。";
}
async function startShowroom(key,pkg,remember,catalog){
 requireValue(catalog.models.length===1,"页面正在更新，请稍后刷新");
 status("正在载入产品展示…");
 const entry=catalog.models[0];
 requireValue(entry.transport==="segmented-glb-v2");
 async function readAsset(d) {
   const bytes=await decrypt(d,d.aad,key,pkg.manifestUrl);
   requireValue(bytes.byteLength===d.plainBytes && await digest(bytes)===d.plainSha256);
   return new Uint8Array(bytes);
 }
 const [layout,first]=await Promise.all([readAsset(entry.layout),readAsset(entry.segments[0])]);
 const obj=JSON.parse(decoder.decode(layout)), w=obj.extras?.waveShowroom;
 requireValue(w?.version==="LOYO22","展示版本已更新，请刷新重试");
 requireValue(typeof DecompressionStream==="function","请使用支持 gzip 解压的新版浏览器");
 function view(bytes,i,offset=0){
   const v=obj.bufferViews[i],start=v.byteOffset-offset;
   requireValue(start>=0 && start+v.byteLength<=bytes.byteLength);
   return bytes.subarray(start,start+v.byteLength);
 }
 const unzip=bytes=>new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 status("正在准备三维模型…");
 const model=readAsset(entry.segments[2]).then(bytes=>unzip(view(bytes,w.model,w.sections.model)));
 const template=await unzip(view(first,w.html));
 let pageHtml=decoder.decode(template);
 async function fetchGroup(group) {
   requireValue(group==="images"||group==="videos");
   const offset=w.sections[group];
   let pos=0;
   const section=entry.segments.find(d=>{const start=pos;pos+=d.plainBytes;return offset===start});
   requireValue(!!section);
   const bytes=await readAsset(section);
   const result=Object.create(null);
   for(const [path,i] of Object.entries(w.media)){
     if(path.endsWith('.mp4')!==(group==="videos"))continue;
     result[path]=URL.createObjectURL(new Blob([view(bytes,i,offset)],{type:group==="videos"?"video/mp4":"image/webp"}));
   }
   return result;
 }
 window.takeWaveAssets=child=>{
   requireValue(child===frame.contentWindow);
   delete window.takeWaveAssets;
   return {model,fetchGroup};
 };

 if(remember)await rememberKey(pkg.scope,page,key);
 sessionStorage.removeItem(lockFlag);
 const frame=document.createElement("iframe");frame.id="wave-showroom";frame.title="LOYO 乐游 · 御 · 产品展示";
 frame.style.cssText="display:block;border:0;width:100%;height:100%;position:fixed;inset:0;background:#0c1015;z-index:90";
 frame.addEventListener("load",()=>{
   const d=frame.contentDocument,logo=d.querySelector("header .wordmark");
   if(!logo)return;
   const group=d.createElement("div");group.style.cssText="display:flex;align-items:center;gap:16px";
   logo.replaceWith(group);group.append(logo,lock);
   lock.style.cssText="height:44px;width:44px;padding:0;display:grid;place-items:center;border:0;background:transparent;color:#dbe4ed;font-size:0;grid-template-rows:44px 0;cursor:pointer";
   lock.querySelector('svg').style.cssText="width:18px;height:18px;display:block";
 },{once:true});
 const q=new URLSearchParams(location.search).get("quality");
 if(q==="legacy"||q==="1"||q==="native")pageHtml=pageHtml.replace('<html lang="zh-CN">','<html lang="zh-CN" data-quality="'+q+'">');
 frame.srcdoc=pageHtml;
 const lock=$2("lock-preview");lock.hidden=false;
 lock.style.display="none";
 lock.title="锁定预览";lock.setAttribute("aria-label","锁定预览");
 document.body.style.overflow="hidden";
 $2("gate").hidden=true;document.querySelector("header.site-nav").hidden=true;document.body.append(frame,lock);
}



async function open(key, pkg, remember) {
  const { manifest, manifestUrl } = pkg;
  const catalog = JSON.parse(decoder.decode(await decrypt(manifest.catalog, "rp1:" + manifest.packageId + ":catalog", key, manifestUrl)));
  requireValue(catalog.packageId === manifest.packageId && (catalog.models?.length === 2 || catalog.models?.length === 1) && catalog.models[0].label.includes("B60"));
  $2("title").textContent = catalog.title;
  $2("note").textContent = catalog.note;
  if (isShowroom) {await startShowroom(key,pkg,remember,catalog);return;}
}
let pendingPackage;
function packageInfo(){return pendingPackage ??= readPackage().catch(e=>{pendingPackage=undefined;throw e})}
async function readPackage() {
  const source = await readJson(new URL("./source.json", location.href), 4096);
  const manifestUrl = safeUrl(source.manifest, location.href);
  const manifest = await readJson(manifestUrl, 16384);
  requireValue(manifest.version === 1 && /^[a-f0-9]{32}$/.test(manifest.packageId));
  return { manifest, manifestUrl, scope: manifestUrl.href + "#" + manifest.packageId };
}
async function unlock(value, remember, saved = false) {
  if (busy) return;
  busy = true;
  $2("unlock").disabled = true;
  try {
    status("\u9A8C\u8BC1\u8BBF\u95EE\u51ED\u636E\u2026");
    const pkg = await packageInfo();
    const key = saved ? value : await importAccessKey(value, pkg.manifest);
    await open(key, pkg, remember);
  } catch (error2) {
    pendingPackage=undefined;
    status(error2.name === "OperationError" ? "\u8BBF\u95EE\u5BC6\u7801\u4E0D\u6B63\u786E\u6216\u6A21\u578B\u5BC6\u6587\u635F\u574F" : error2.message, true);
    $2("gate").hidden = false;
    $2("preview").hidden = true;
    $2("lock-preview").hidden = true;
  } finally {
    busy = false;
    $2("unlock").disabled = false;
  }
}
$2("unlock-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const value = $2("access-key").value;
  $2("access-key").value = "";
  if (value) unlock(value, $2("remember-device").checked);
});
$2("lock-preview").addEventListener("click", () => {
  sessionStorage.setItem(lockFlag, "1");
  location.reload();
});
$2("forget-device").addEventListener("click", async () => {
  await Promise.all([forgetPageKeys(page), forgetPageKeys(new URL("./assembly/", location.href).href)]);
  sessionStorage.setItem(lockFlag, "1");
  location.reload();
});
if (!globalThis.isSecureContext || !crypto.subtle) status("\u8BF7\u901A\u8FC7 HTTPS \u6216\u672C\u673A localhost \u6253\u5F00", true);
else packageInfo().then(async (pkg) => {
  const key = await rememberedKey(pkg.scope);
  if (key) {
    $2("forget-device").hidden = false;
    if (sessionStorage.getItem(lockFlag) !== "1") await unlock(key, false, true);
  }
}).catch(() => {
});
/**
 * @license
 * Copyright 2010-2026 Three.js Authors
 * SPDX-License-Identifier: MIT
 */

