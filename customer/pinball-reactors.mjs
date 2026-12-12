// Combat logic common to the 3D and plan-view cabinets. A chamber means
// a single trigger pull even for spread fire, a split shot or a chain.
const sizes={pulse:16,lance:8,fan:10,bank:12,chain:9};
export const capacity=g=>(sizes[g.armament]||sizes.pulse)+2*(g.upgrades.magazine||0)+(g.stowage||0);
export function reload(table,flipper){
  const g=table.siege;
  if(!g)return;
  const size=capacity(g),dry=g.rounds===0;
  if(flipper&&g.rounds!=null&&g.rounds<size){
    g.reloads=(g.reloads||0)+1;
    g.reloaded={x:flipper.x,y:flipper.y,time:table.t,dry};
    if(table.fit?.catch)g.deflector=true;
    if(table.fit?.hot)g.flashUntil=table.t+1.2;
    table.events.push({type:'reload',x:flipper.x,y:flipper.y,dry});
  }
  g.rounds=size;g.trickle=0;
}
export function readyRounds(g,dt){
  if(g.rounds==null)g.rounds=capacity(g);
  const rank=g.upgrades.feed;
  if(!rank||g.rounds>=capacity(g))return;
  g.trickle=(g.trickle||0)+dt*rank;
  if(g.trickle>=1.8){
    g.trickle-=1.8;g.rounds++;
  }
}
export function spendRound(table){
  const g=table.siege;
  if(g.rounds<=0)return false;
  if(--g.rounds===0)table.events.push({type:'empty'});
  return true;
}

// The permanent relay budget also pays for the two detachable wing cores.
// Hull is the sum of intact cells. Repair awards are allocated to damaged
// equipment before a burnt-out relay starts receiving current again.
const outlets={
  lantern:[[136,367],[311,367]],
  copperwake:[[135,386],[332,401]],
  nightglass:[[114,348],[301,375]]
};
export function syncCores(table,ship){
  const g=table.siege;
  if(!table.fleet||table.fleet.visit||!ship||!outlets[ship.id])return;
  if(!g.cores||g.coreRoom!==ship.id){
    const cells=[...outlets[ship.id],[ship.relay.x,ship.relay.y]];
    g.cores=cells.map(([x,y],i)=>{
      const ratio=i===2?.5:.25;
      return {x,y,hp:ratio*g.hull,max:ratio*g.maxHull,at:-20,index:i};
    });
    g.coreRoom=ship.id;g.coreBudget=g.hull;g.coreMax=g.maxHull;
  }
  if(g.coreBudget===g.hull&&g.coreMax===g.maxHull)return g.cores;
  let total=0;
  for(const core of g.cores){
    core.max=g.maxHull*(core.index===2?.5:.25);
    core.hp=Math.min(core.max,core.hp);
    total+=core.hp;
  }
  const change=g.hull-total;
  if(change){
    const repair=change>0;
    const order=g.cores.slice().sort((a,b)=>repair?
      (a.hp<=0)-(b.hp<=0)||a.hp/a.max-b.hp/b.max:b.hp-a.hp);
    let remain=Math.abs(change);
    for(const c of order){
      const n=Math.min(remain,repair?c.max-c.hp:c.hp);
      if(!n)continue;
      if(!c.hp&&repair)table.events.push({type:'core-online',core:c.index});
      c.hp+=repair?n:-n;remain-=n;
    }
  }
  g.coreBudget=g.hull;g.coreMax=g.maxHull;
  return g.cores;
}
export function targetCore(g,e,relay){
  if(!g.cores||g.stage!=='combat')return relay;
  let c=g.cores[e.target];
  if(c?.hp>0)return c;
  const request=e.type==='rammer'?2:e.x<190?0:e.x>261?1:2;
  c=g.cores[request];
  if(!(c.hp>0))c=g.cores.find(node=>node.hp>0);
  e.target=c?.index;
  return c||relay;
}
export function breach(table,core,damage){
  const g=table.siege;
  if(core&&core.index!=null){
    const n=Math.min(core.hp,damage);
    if(!n)return;
    core.hp-=n;core.at=table.t;
    g.hull-=n;g.coreBudget=g.hull;
    if(core.hp<=0){
      g.failedAt=table.t;
      table.events.push({type:'core-offline',core:core.index,x:core.x,y:core.y});
      if(table.fit?.rebuild&&!g.rebooted&&g.hull>0){
        g.rebooted=true;core.hp=core.max;g.hull+=core.hp;g.coreBudget=g.hull;
        table.events.push({type:'core-online',core:core.index,spare:true});
      }
    }
  }else g.hull-=damage;
  table.events.push({type:'siege-alarm'});
  if(g.hull<=0){g.hull=0;g.failure='cores';}
}

// A scout drills until interrupted, a gunner keeps shooting while attached,
// and a rammer trades its whole chassis for one heavy hit.
export function boarderContact(table,e,core,clock){
  const dx=e.x-core.x,dy=e.y-core.y,r=e.radius+16;
  const d=Math.hypot(dx,dy);
  if(d>r+1.2){e.latched=false;e.bite=0;return;}
  if(e.type==='rammer'||core.index==null){
    breach(table,core,e.type==='rammer'?22:12);
    e.hp=0;return;
  }
  if(!e.latched)e.bite=clock+.81;
  e.latched=true;
  // Orbit just outside the hub, leaving it visible to incoming players.
  const q=Math.atan2(dy,dx);
  e.x=core.x+r*Math.cos(q);e.y=core.y+r*Math.sin(q);
  if(clock>=e.bite&&e.stagger===0){
    breach(table,core,e.type==='gunner'?7:6);
    e.bite=clock+1.49;
  }
}

export const coreNames=['Port','Starboard','Command'];
export const coreColor=(core,t)=>core.hp<=0?'#9a4c52':t-core.at<.28?'#fff7c2':
  core.hp/core.max<=.34?'#ff594b':core.hp/core.max<=.67?'#ffc053':'#55ffcf';
