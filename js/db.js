(function(){
  const DB_NAME = 'contacal-db';
  const DB_VERSION = 2;
  const STORES = ['meta','profile','nutrientDefinitions','foods','supplements','supplementRoutines','measurements','diaryEntries','supplementEntries','activities','activitySessions'];

  function openDB(){
    return new Promise((resolve,reject)=>{
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES){
          if(!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:'id'});
        }
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }

  async function tx(store, mode, fn){
    const db = await openDB();
    return new Promise((resolve,reject)=>{
      const t = db.transaction(store,mode);
      const s = t.objectStore(store);
      let result;
      try { result = fn(s); } catch(e){ reject(e); return; }
      t.oncomplete=()=>resolve(result);
      t.onerror=()=>reject(t.error);
      t.onabort=()=>reject(t.error || new Error('Transazione annullata'));
    });
  }

  function request(req){
    return new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }

  const DB = {
    name: DB_NAME,
    stores: STORES,
    async get(store,id){ const db=await openDB(); return request(db.transaction(store,'readonly').objectStore(store).get(id)); },
    async getAll(store){ const db=await openDB(); return request(db.transaction(store,'readonly').objectStore(store).getAll()); },
    async put(store,value){ const db=await openDB(); return request(db.transaction(store,'readwrite').objectStore(store).put(value)); },
    async bulkPut(store,values){
      const db=await openDB();
      return new Promise((resolve,reject)=>{
        const t=db.transaction(store,'readwrite');
        const s=t.objectStore(store);
        values.forEach(v=>s.put(v));
        t.oncomplete=()=>resolve(); t.onerror=()=>reject(t.error); t.onabort=()=>reject(t.error);
      });
    },
    async delete(store,id){ const db=await openDB(); return request(db.transaction(store,'readwrite').objectStore(store).delete(id)); },
    async clear(store){ const db=await openDB(); return request(db.transaction(store,'readwrite').objectStore(store).clear()); },
    async reset(){
      const db=await openDB(); db.close();
      return new Promise((resolve,reject)=>{ const r=indexedDB.deleteDatabase(DB_NAME); r.onsuccess=()=>resolve(); r.onerror=()=>reject(r.error); r.onblocked=()=>reject(new Error('Database occupato')); });
    }
  };

  window.ContacalDB = DB;
})();
