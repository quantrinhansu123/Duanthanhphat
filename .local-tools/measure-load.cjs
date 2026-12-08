const fs = require('node:fs');
const env = Object.fromEntries(fs.readFileSync('D:/Duanthanhphat/quan-ly-nhan-su/.env.local','utf8').split(/\r?\n/).filter(x=>/^[A-Z_]+=/.test(x)).map(x=>{const p=x.indexOf('=');return [x.slice(0,p),x.slice(p+1).replace(/^['"]|['"]$/g,'')]}));
const base=env.NEXT_PUBLIC_SUPABASE_URL;
const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`};
async function measure(label,url,options={}){const start=performance.now();const r=await fetch(url,{headers,...options});const body=await r.text();console.log(JSON.stringify({label,status:r.status,ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(body)}));return r.ok?JSON.parse(body):null;}
(async()=>{
for(let round=1;round<=3;round++){
await Promise.all([
measure('projects-'+round,base+'/rest/v1/du_an?select=id,du_an&order=created_at.desc'),
measure('personnel-names-'+round,base+'/rest/v1/nhan_su?select=employee_id,ho_ten'),
measure('quality-view-'+round,base+'/rest/v1/chat_luong_moi_han?select=moi_han_id,tinh_trang&limit=50'),
]);
}
await measure('storage-list',base+'/storage/v1/bucket');
const signed=await measure('metadata-sign',base+'/storage/v1/object/sign/system-configuration/project-metadata.json',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:60})});
if(signed?.signedURL)await measure('metadata-download',base+'/storage/v1'+signed.signedURL+'&cb='+Date.now());
})().catch(e=>{console.error(e.message);process.exitCode=1});
