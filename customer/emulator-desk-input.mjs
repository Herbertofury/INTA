/* The visitor's virtual desk drives only the already running v86 guest.
 * The adapter never synthesizes events against the browser or host computer. */
const KEYSET1=Object.freeze({
  Escape:0x01,Digit1:0x02,Digit2:0x03,Digit3:0x04,Digit4:0x05,Digit5:0x06,
  Digit6:0x07,Digit7:0x08,Digit8:0x09,Digit9:0x0a,Digit0:0x0b,Minus:0x0c,
  Equal:0x0d,Backspace:0x0e,Tab:0x0f,KeyQ:0x10,KeyW:0x11,KeyE:0x12,KeyR:0x13,
  KeyT:0x14,KeyY:0x15,KeyU:0x16,KeyI:0x17,KeyO:0x18,KeyP:0x19,BracketLeft:0x1a,
  BracketRight:0x1b,Enter:0x1c,KeyA:0x1e,KeyS:0x1f,KeyD:0x20,KeyF:0x21,KeyG:0x22,
  KeyH:0x23,KeyJ:0x24,KeyK:0x25,KeyL:0x26,Semicolon:0x27,Quote:0x28,Backquote:0x29,
  Backslash:0x2b,KeyZ:0x2c,KeyX:0x2d,KeyC:0x2e,KeyV:0x2f,KeyB:0x30,KeyN:0x31,
  KeyM:0x32,Comma:0x33,Period:0x34,Slash:0x35,NumpadMultiply:0x37,Space:0x39,
  CapsLock:0x3a,F1:0x3b,F2:0x3c,F3:0x3d,F4:0x3e,F5:0x3f,F6:0x40,F7:0x41,
  F8:0x42,F9:0x43,F10:0x44,NumLock:0x45,ScrollLock:0x46,Numpad7:0x47,Numpad8:0x48,
  Numpad9:0x49,NumpadSubtract:0x4a,Numpad4:0x4b,Numpad5:0x4c,Numpad6:0x4d,
  NumpadAdd:0x4e,Numpad1:0x4f,Numpad2:0x50,Numpad3:0x51,Numpad0:0x52,
  NumpadDecimal:0x53,F11:0x57,F12:0x58,NumpadEnter:0xe01c,NumpadDivide:0xe035,
  Home:0xe047,ArrowUp:0xe048,PageUp:0xe049,ArrowLeft:0xe04b,ArrowRight:0xe04d,
  End:0xe04f,ArrowDown:0xe050,PageDown:0xe051,Insert:0xe052,Delete:0xe053,ContextMenu:0xe05d,
});
const MODIFIERS=Object.freeze({shiftKey:0x2a,ctrlKey:0x1d,altKey:0x38,metaKey:0xe05b});
const BUTTONS=Object.freeze(['left','middle','right']);
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const scan=(id,up=false)=>[...(id>0xff?[id>>8]:[]),(id&0xff)|(up?0x80:0)];

export function guestScancodes({code,...event}){
  let press,release;
  if(code==='PrintScreen'){press=[0xe0,0x2a,0xe0,0x37];release=[0xe0,0xb7,0xe0,0xaa];}
  else if(code==='Pause'){press=[0xe1,0x1d,0x45,0xe1,0x9d,0xc5];release=[];}
  else {
    if(!Object.hasOwn(KEYSET1,code))return [];
    press=scan(KEYSET1[code]);release=scan(KEYSET1[code],true);
  }
  // Virtual modifiers are one-shot on the desk keyboard. Send complete make/
  // break pairs around the key; never leave a guest modifier latched on exit.
  const held=Object.entries(MODIFIERS).filter(([name])=>event[name]).map(([,id])=>id);
  return [...held.flatMap(id=>scan(id)),...press,...release,...held.reverse().flatMap(id=>scan(id,true))];
}

export function createGuestDeskInput({getAllowedGuest,onConnection=()=>{}}){
  let bound=null,buttons=[false,false,false],epoch=0;
  const compatible=guest=>typeof guest?.keyboard_send_scancodes==='function'&&typeof guest.bus?.send==='function';
  const active=()=>bound!==null&&bound===getAllowedGuest();
  function disconnect(){
    if(!bound)return false;
    const guest=bound;
    bound=null;
    epoch++;
    buttons=[false,false,false];
    try{guest.bus.send('mouse-click',buttons);guest.bus.send('mouse-pointer-lock',false);}catch{/* guest may be tearing down */}
    onConnection(false);
    return true;
  }
  function canConnect(){return compatible(getAllowedGuest());}
  function connect(){
    if(active())return true;
    disconnect();
    const guest=getAllowedGuest();
    if(!compatible(guest))return false;
    try{
      // Relative movement belongs to the guest device. Do not request actual
      // browser pointer lock or attach host listeners.
      guest.bus.send('mouse-pointer-lock',true);
    }catch{return false;}
    bound=guest;
    epoch++;
    onConnection(true);
    return true;
  }
  function send(event,value){
    if(!active())return false;
    try{bound.bus.send(event,value);return true;}catch{disconnect();return false;}
  }
  return {
    canConnect,connect,disconnect,isConnected:active,
    key(event){
      if(!active())return false;
      const codes=guestScancodes(event);
      if(!codes.length)return true;
      const token=epoch;
      try{Promise.resolve(bound.keyboard_send_scancodes(codes)).catch(()=>{if(token===epoch)disconnect();});return true;}catch{disconnect();return false;}
    },
    move({dx,dy}){
      if(!active())return false;
      if(!Number.isFinite(dx)||!Number.isFinite(dy))return true;
      return send('mouse-delta',[clamp(Math.round(dx),-190,190),clamp(-Math.round(dy),-190,190)]);
    },
    button({button,phase}){
      if(!active())return false;
      const index=BUTTONS.indexOf(button);
      if(index<0||!['down','up','cancel'].includes(phase))return true;
      // The desk emits click after its down/up pair; the guest already saw it.
      buttons[index]=phase==='down';
      return send('mouse-click',[...buttons]);
    },
    wheel({dy}){
      if(!active())return false;
      if(!Number.isFinite(dy)||!dy)return true;
      const ticks=clamp(Math.ceil(Math.abs(dy)/96),1,8);
      return send('mouse-wheel',[-Math.sign(dy)*ticks,0]);
    },
  };
}
