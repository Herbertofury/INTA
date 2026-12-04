// Connect the physical controls to the upstream desktop without replacing its shell.
const parentOrigin = (() => {
  if (parent === window || !document.referrer) return null;
  const url = new URL(document.referrer);
  const local = ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  if (local || /^inta-(?:flagship-staging|computer-services)\.workspace-902914\.chatgpt\.site$/u.test(url.hostname) ||
      url.origin === 'https://herbertofury.github.io') return url.origin;
  return null;
})();

if (parentOrigin) {
  const send = (type, data = {}) => parent.postMessage({type: `inta:desktop:${type}`, ...data}, parentOrigin);
  let active = true;
  let x = .5, y = .6, buttons = 0;
  let lastTarget, lastClick, lastKeydown, cursor, activityTime = 0;
  const buttonNumbers = {left:0, middle:1, right:2};
  const buttonMask = [1,4,2];
  const stop = () => { cursor?.remove(); cursor = null; lastTarget = null; buttons = 0; };
  const position = () => ({clientX:x * innerWidth,clientY:y * innerHeight});
  const pointed = () => {
    const {clientX,clientY} = position();
    return document.elementFromPoint(clientX,clientY) || document.body;
  };
  const eventOptions = {bubbles:true,cancelable:true,composed:true,view:window};
  const mouse = (target,type,button=0,detail=0) => target.dispatchEvent(new MouseEvent(type,
    {...eventOptions,...position(),button,buttons,detail}));
  const pointer = (target,type,button=0) => target.dispatchEvent(new PointerEvent(type,
    {...eventOptions,...position(),button,buttons,pointerId:1,isPrimary:true,pointerType:'mouse'}));
  const reportActivity = () => {
    const now = performance.now();
    if (now - activityTime < 220) return;
    activityTime = now;
    const focused = document.activeElement;
    send('activity',{busy:Boolean(focused?.closest('input:not([type=button]),textarea,[contenteditable=true],canvas,iframe'))});
  };
  for (const event of ['pointerdown','pointermove','wheel','focusin']) {
    document.addEventListener(event, reportActivity, {capture:true,passive:true});
  }
  for (const type of ['keydown','keyup']) document.addEventListener(type, event => {
    if (!event.isTrusted) return;
    send('key-echo',{code:event.code,down:type==='keydown'});
    if (type === 'keydown' && event.key === 'Escape') send('escape');
    reportActivity();
  }, true);
  window.addEventListener('blur', () => send('clear-keys'));
  window.addEventListener('inta-capsule-open', event => send('capsule',{id:event.detail}));

  function sendKey(data) {
    if (typeof data.key !== 'string' || typeof data.code !== 'string' || data.key.length > 20 || data.code.length > 25) return;
    const target = document.activeElement || document.body;
    const input = {...eventOptions,key:data.key,code:data.code,location:Number(data.location)||0,
      repeat:Boolean(data.repeat),ctrlKey:Boolean(data.ctrlKey),altKey:Boolean(data.altKey),
      metaKey:Boolean(data.metaKey),shiftKey:Boolean(data.shiftKey)};
    const handled = !target.dispatchEvent(new KeyboardEvent('keydown',input));
    const editable = target.matches('textarea,input:not([readonly]):not([type=button]):not([type=range]),[contenteditable=true],.cm-content');
    if (!handled && editable && !input.ctrlKey && !input.altKey && !input.metaKey) {
      if (data.key.length === 1) document.execCommand('insertText',false,data.key);
      if (data.key === 'Enter' && !target.matches('input')) document.execCommand('insertText',false,'\n');
      if (data.key === 'Backspace') document.execCommand('delete');
      if (data.key === 'Delete') document.execCommand('forwardDelete');
    } else if (!handled && (data.key === 'Enter' || data.key === ' ') && target.matches('button,a')) target.click();
    target.dispatchEvent(new KeyboardEvent('keyup',input));
  }

  function move(data) {
    if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
    x = Math.min(.995,Math.max(.005,data.x));
    y = Math.min(.995,Math.max(.005,data.y));
    if (!cursor) {
      cursor = document.createElement('span');
      cursor.setAttribute('aria-hidden','true');
      cursor.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:14px;height:20px;background:#fff;clip-path:polygon(0 0,0 85%,28% 62%,49% 98%,67% 88%,48% 56%,91% 56%);filter:drop-shadow(1px 1px 1px #000)';
      document.body.append(cursor);
    }
    cursor.style.left = `${x*100}%`;
    cursor.style.top = `${y*100}%`;
    const element = pointed();
    if (lastTarget !== element) {
      if (lastTarget?.isConnected) { pointer(lastTarget,'pointerout',-1); mouse(lastTarget,'mouseout'); }
      pointer(element,'pointerover',-1); mouse(element,'mouseover');
      lastTarget = element;
    }
    pointer(element,'pointermove',-1);
    mouse(element,'mousemove');
  }

  function click({button:name,phase}) {
    if (!Object.hasOwn(buttonNumbers,name)) return;
    const button = buttonNumbers[name];
    const mask = buttonMask[button];
    const target = pointed();
    if (phase === 'down') {
      buttons |= mask;
      pointer(target,'pointerdown',button);
      mouse(target,'mousedown',button);
      if (button === 0) target.closest('button,a,input,textarea,[tabindex],[contenteditable=true]')?.focus({preventScroll:true});
    } else if (phase === 'up' || phase === 'cancel') {
      buttons &= ~mask;
      pointer(target,phase === 'cancel' ? 'pointercancel' : 'pointerup',button);
      mouse(target,'mouseup',button);
    } else if (phase === 'click') {
      if (button === 2) mouse(target,'contextmenu',button,1);
      else if (button === 1) mouse(target,'auxclick',button,1);
      else {
        const now = performance.now();
        const identity = target.closest('button,a') || target;
        const double = lastClick?.target === identity && now - lastClick.at < 480;
        mouse(target,'click',0,double ? 2 : 1);
        if (double) mouse(target,'dblclick',0,2);
        lastClick = double ? null : {target:identity,at:now};
      }
    }
  }

  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== parentOrigin || !event.data) return;
    const data = event.data;
    if (data.type === 'inta:desk:state') {
      active = data.active === true;
      document.documentElement.toggleAttribute('data-inta-desktop-inactive',!active || data.motion === false);
      document.dispatchEvent(new Event('visibilitychange'));
      if (!active) {
        stop();
        for (const media of document.querySelectorAll('audio,video')) media.pause();
      }
      return;
    }
    if (!active) return;
    if (data.type === 'inta:desk:key') sendKey(data);
    if (data.type === 'inta:desk:move') move(data);
    if (data.type === 'inta:desk:button') click(data);
    if (data.type === 'inta:desk:wheel' && Number.isFinite(data.dy)) {
      const deltaY = Math.max(-400,Math.min(400,data.dy));
      const target = pointed();
      if (target.dispatchEvent(new WheelEvent('wheel',{...eventOptions,...position(),deltaY}))) {
        let scroll = target;
        while (scroll && (scroll.scrollHeight <= scroll.clientHeight || !/auto|scroll/u.test(getComputedStyle(scroll).overflowY))) scroll = scroll.parentElement;
        scroll?.scrollBy({top:deltaY});
      }
    }
  });
  const ready = () => {
    if (!document.querySelector('[aria-label="Taskbar"],main')) return false;
    send('ready');
    return true;
  };
  if (!ready()) {
    const observer = new MutationObserver(() => { if (ready()) observer.disconnect(); });
    observer.observe(document.body,{childList:true,subtree:true});
  }
}
