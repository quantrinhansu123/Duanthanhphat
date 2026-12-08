const fs=require('node:fs');
const assert=require('node:assert/strict');
const {createClient}=require('../quan-ly-nhan-su/node_modules/@supabase/supabase-js');
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);
const id='74f80c48-831e-48f7-9d25-6a1687a988d9';
(async()=>{
const {data:p,error}=await db.from('phieu_yeu_cau_nghiem_thu').select('*').eq('id',id).single();if(error)throw error;
assert.equal(p.so_phieu,'RFI-004');assert.equal(p.du_an_id,'2370b59d-acd5-40a9-9f3f-94445a648a1a');
const {data:d,error:de}=await db.from('dot_nghiem_thu').select('id,ngay_nghiem_thu,thong_tin').eq('phieu_id',id);if(de)throw de;
assert.equal(d.length,1);assert.equal(d[0].thong_tin.draft,true);assert.equal(d[0].ngay_nghiem_thu,'2026-11-07');
const {data:w,error:we}=await db.from('dot_nghiem_thu_moi').select('du_lieu_chot').eq('dot_id',d[0].id);if(we)throw we;
assert.ok(w.length>0);assert.ok(w.every(x=>/^(HT|HP)/.test(x.du_lieu_chot.moi_han.ma_diem)));
fs.writeFileSync('.local-tools/rfi004-before-'+Date.now()+'.json',JSON.stringify({rfi:p,dot:d},null,2));
const info={...p.thong_tin,tuyen_thuong:'',tuyen_ha:'1'};
const {data:u,error:ue}=await db.from('phieu_yeu_cau_nghiem_thu').update({ngay_moi:'2026-11-07',thong_tin:info}).eq('id',id).eq('ngay_moi',p.ngay_moi).eq('thong_tin',JSON.stringify(p.thong_tin)).select('id,so_phieu,ngay_moi,thong_tin');if(ue)throw ue;assert.equal(u.length,1);
const {data:v,error:ve}=await db.from('phieu_yeu_cau_nghiem_thu').select('so_phieu,ngay_moi,thong_tin').eq('id',id).single();if(ve)throw ve;
assert.equal(v.ngay_moi,'2026-11-07');assert.equal(v.thong_tin.tuyen_thuong,'');assert.equal(v.thong_tin.tuyen_ha,'1');
console.log(JSON.stringify({verified:true,so_phieu:v.so_phieu,ngay_moi:v.ngay_moi,ngay_nghiem_thu:d[0].ngay_nghiem_thu,tuyen_thuong:false,tuyen_ha:true,so_moi:w.length}));
})().catch(e=>{console.error(e.message);process.exitCode=1});
