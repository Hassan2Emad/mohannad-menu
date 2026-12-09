// Data layer: Firebase Firestore when window.FIREBASE_CONFIG is set, otherwise a local (same-device) demo store.
(function(){
const cfg=window.FIREBASE_CONFIG;
const DB={mode:cfg?'firebase':'local'};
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
 DB.watchMenu=()=>{};
 DB.saveMenu=async()=>{};
}else{
 const P=(async()=>{
  const A=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js');
  const F=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
  return {F,db:F.getFirestore(A.initializeApp(cfg))};
 })();
 DB.watchOrders=cb=>{P.then(({F,db})=>F.onSnapshot(F.collection(db,'orders'),s=>cb(s.docs.map(d=>({id:d.id,...d.data()})))))};
 DB.watchOrder=(id,cb)=>{P.then(({F,db})=>F.onSnapshot(F.doc(db,'orders',id),s=>cb(s.exists()?{id:s.id,...s.data()}:null)))};
 DB.addOrder=async o=>{const {F,db}=await P;return (await F.addDoc(F.collection(db,'orders'),o)).id};
 DB.setStatus=async(id,s)=>{const {F,db}=await P;return F.updateDoc(F.doc(db,'orders',id),{status:s})};
 DB.watchMenu=cb=>{P.then(({F,db})=>F.onSnapshot(F.doc(db,'config','menu'),s=>cb(s.exists()?JSON.parse(s.data().json):null)))};
 DB.saveMenu=async m=>{const {F,db}=await P;return F.setDoc(F.doc(db,'config','menu'),{json:JSON.stringify(m)})};
}
window.DB=DB;
})();
