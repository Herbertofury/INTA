// Only the cabinet's small, fixed set of scores, preferences and checkpoint
// slots use this adapter. No cookies or alternative persistence when the
// browser denies storage. A failed write stays on this page until reload.
export function cabinetStorage(access=()=>globalThis.localStorage){
  const pending=new Map();
  let unavailable=false;
  function change(key,value){
    try{
      const target=access();
      if(value===null)target.removeItem(key);
      else target.setItem(key,value);
      pending.delete(key);
      unavailable=false;
    }catch{
      pending.set(key,value);
    }
  }
  return {
    get temporary(){return unavailable||pending.size>0;},
    getItem(key){
      if(pending.has(key))return pending.get(key);
      try{
        const value=access().getItem(key);
        unavailable=false;
        return value;
      }catch{
        unavailable=true;
        return null;
      }
    },
    setItem(key,value){change(key,String(value));},
    removeItem(key){change(key,null);}
  };
}

export const gameSaves=cabinetStorage();
