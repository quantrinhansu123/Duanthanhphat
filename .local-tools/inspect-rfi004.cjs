const {createClient}=require('../quan-ly-nhan-su/node_modules/@supabase/supabase-js');
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);
(async()=>{const r=await db.from('phieu_yeu_cau_nghiem_thu').select('*,du_an(du_an)').ilike('so_phieu','%004%');if(r.error)throw r.error;console.log(JSON.stringify(r.data)); for(const p of r.data){const d=await db.from('dot_nghiem_thu').select('*,ho_so_nghiem_thu(*)').eq('phieu_id',p.id);console.log(JSON.stringify(d));}})().catch(e=>{console.error(e.message);process.exitCode=1});

