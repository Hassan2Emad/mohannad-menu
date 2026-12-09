// Data layer: Supabase (live, shared) when window.SUPABASE is set, otherwise a local same-device demo store.
(function(){
const cfg=window.SUPABASE;
const DB={mode:cfg?'live':'local'};
const K='mm_';
const get=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(K+k));return v==null?d:v}catch(e){return d}};
const bc=('BroadcastChannel' in window)?new BroadcastChannel('mm'):null;
const ls=[];
const fire=()=>ls.forEach(f=>f());
if(bc)bc.onmessage=fire;
addEventListener('storage',e=>{if(e.key&&e.key.indexOf(K)==0)fire()});
const put=(k,v)=>{localStorage.setItem(K+k,JSON.stringify(v));if(bc)bc.postMessage(k);fire()};
if(!cfg){
 DB.watchOrders=cb=>{const f=()=>cb(get('orders',[]));ls.push(f);f()};
 DB.watchOrder=(id,cb)=>{const f=()=>cb(get('orders',[]).find(o=>o.id==id)||null);ls.push(f);f()};
 DB.addOrder=async o=>{const l=get('orders',[]);o.id='L'+Date.now();l.push(o);put('orders',l);return o.id};
 DB.setStatus=async(id,s)=>{const l=get('orders',[]);const o=l.find(x=>x.id==id);if(o){o.status=s;put('orders',l)}};
 DB.uploadImage=async(blob)=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob)});
 DB.watchMenu=()=>{};
 DB.saveMenu=async()=>{};
}else{
 const P=import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').then(m=>m.createClient(cfg.url,cfg.key));
 const map=r=>({id:r.id,table:r.table_no,items:r.items,total:Number(r.total),notes:r.notes,status:r.status,createdAt:Number(r.created_at)});
 const sub=async(tbl,load)=>{const c=await P;load();c.channel('c'+Math.random()).on('postgres_changes',{event:'*',schema:'public',table:tbl},load).subscribe();setInterval(load,20000)};
 DB.watchOrders=cb=>{sub('orders',async()=>{const c=await P;const {data}=await c.from('orders').select('*').order('created_at');if(data)cb(data.map(map))})};
 DB.watchOrder=(id,cb)=>{sub('orders',async()=>{const c=await P;const {data}=await c.from('orders').select('*').eq('id',id).maybeSingle();cb(data?map(data):null)})};
 DB.addOrder=async o=>{const c=await P;const {data,error}=await c.from('orders').insert({table_no:o.table,items:o.items,total:o.total,notes:o.notes,status:'new',created_at:o.createdAt}).select('id').single();if(error)throw error;return data.id};
 DB.setStatus=async(id,s)=>{const c=await P;const {error}=await c.from('orders').update({status:s}).eq('id',id);if(error)throw error};
 DB.watchMenu=cb=>{sub('config',async()=>{const c=await P;const {data}=await c.from('config').select('data').eq('key','menu').maybeSingle();cb(data?data.data:null)})};
 DB.uploadImage=async(blob,key)=>{const c=await P;const path='items/'+key+'-'+Date.now()+'.jpg';const {error}=await c.storage.from('menu-images').upload(path,blob,{contentType:'image/jpeg',upsert:false});if(error)throw error;return cfg.url+'/storage/v1/object/public/menu-images/'+path};
 DB.saveMenu=async m=>{const c=await P;const {error}=await c.from('config').upsert({key:'menu',data:m});if(error)throw error};
}
window.DB=DB;
})();
