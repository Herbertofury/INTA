const SAVERS = [
  {name:'3D Pipes', collection:'Windows', detail:'Colorful pipes and changing joints.', url:'https://1j01.github.io/pipes/', source:'https://github.com/1j01/pipes'},
  {name:'3D Maze', collection:'Windows', detail:'A first-person walk through a brick maze.', url:'https://ibid-11962.github.io/Windows-95-3D-Maze-Screensaver/maze.html', source:'https://github.com/ibid-11962/Windows-95-3D-Maze-Screensaver'},
  {name:'3D FlowerBox', collection:'Windows', detail:'A rotating, morphing shape with colored faces.', url:'https://kevinshannon.com/3D-FlowerBox/', source:'https://github.com/kevin-shannon/3D-FlowerBox'},
  {name:'3D Text', collection:'Windows', detail:'A spinning headline with configurable text.', url:'https://surdu.github.io/sstext3d.scr/', source:'https://github.com/surdu/sstext3d.scr'},
  {name:'Flying Toasters', collection:'After Dark', detail:'Toasters and toast in flight.', url:'https://vortitron.github.io/after-dark/all/flying-toasters.html', source:'https://github.com/Vortitron/after-dark'},
  {name:'Marbles', collection:'After Dark', detail:'A rolling trail of colored marbles.', url:'https://vortitron.github.io/after-dark/all/marbles.html', source:'https://github.com/Vortitron/after-dark'},
  {name:'Starry Night', collection:'After Dark', detail:'Stars above a quiet city skyline.', url:'https://vortitron.github.io/after-dark/all/starry-night.html', source:'https://github.com/Vortitron/after-dark'},
  {name:'Mandelbrot', collection:'After Dark', detail:'A journey into a colorful fractal.', url:'https://vortitron.github.io/after-dark/all/mandelbrot.html', source:'https://github.com/Vortitron/after-dark'},
];
const FAVORITES_KEY='inta.customer.screensaver-favorites.v1';

export function mountScreensaverLibrary(dialog) {
  const search=dialog.querySelector('[type=search]');
  const collection=dialog.querySelector('select');
  const list=dialog.querySelector('.runtime-list');
  const status=dialog.querySelector('.runtime-results');
  const stage=dialog.querySelector('.runtime-stage');
  const player=stage.querySelector('.runtime-player');
  const title=stage.querySelector('h3');
  const standalone=stage.querySelector('a');
  const fullscreen=stage.querySelector('[data-fullscreen]');
  let favorites=new Set(), previousLaunch=null;
  try {
    const saved=JSON.parse(localStorage.getItem(FAVORITES_KEY));
    if(Array.isArray(saved))favorites=new Set(SAVERS.map(saver=>saver.name).filter(name=>saved.includes(name)));
  }catch{}

  function stop() {
    if(document.fullscreenElement===stage)void document.exitFullscreen().catch(()=>{});
    player.replaceChildren();
    stage.hidden=true;
  }

  function play(saver,launch) {
    const frame=document.createElement('iframe');
    frame.title=saver.name+' browser recreation';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-pointer-lock');
    frame.referrerPolicy='no-referrer';
    frame.src=saver.url;
    player.replaceChildren(frame);
    previousLaunch=launch;
    title.textContent=saver.name;
    standalone.href=saver.url;
    stage.hidden=false;
    stage.querySelector('[data-stop]').focus();
  }

  function render(focusName='') {
    const query=search.value.trim().toLowerCase();
    const matches=SAVERS.filter(saver=>
      (collection.value==='all'||collection.value===saver.collection||collection.value==='favorites'&&favorites.has(saver.name))&&
      `${saver.name} ${saver.collection} ${saver.detail}`.toLowerCase().includes(query));
    list.replaceChildren();
    for(const saver of matches){
      const row=document.createElement('li');
      row.innerHTML='<div><strong></strong><p></p></div><div class="runtime-actions"><button type="button" class="button secondary">Preview</button><button type="button" class="button secondary"></button><a class="text-button" target="_blank" rel="noopener noreferrer">Source</a></div>';
      row.querySelector('strong').textContent=saver.name;
      row.querySelector('p').textContent=saver.detail;
      const [launch,star]=row.querySelectorAll('button');
      launch.setAttribute('aria-label','Preview '+saver.name);
      launch.addEventListener('click',()=>play(saver,launch));
      star.textContent=favorites.has(saver.name)?'★':'☆';
      star.setAttribute('aria-label','Favorite '+saver.name);
      star.setAttribute('aria-pressed',String(favorites.has(saver.name)));
      star.addEventListener('click',()=>{
        if(favorites.has(saver.name))favorites.delete(saver.name);
        else favorites.add(saver.name);
        try{localStorage.setItem(FAVORITES_KEY,JSON.stringify([...favorites]));}catch{}
        render(saver.name);
      });
      const sourceLink=row.querySelector('a');
      sourceLink.href=saver.source;
      sourceLink.setAttribute('aria-label','Source for '+saver.name);
      list.append(row);
      if(focusName===saver.name)star.focus();
    }
    if(focusName&&!matches.some(saver=>saver.name===focusName))collection.focus();
    status.textContent=matches.length?`${matches.length} ${matches.length===1?'screensaver':'screensavers'}`:'No screensavers match. Try another search or collection.';
  }

  search.addEventListener('input',()=>render());
  collection.addEventListener('change',()=>render());
  stage.querySelector('[data-stop]').addEventListener('click',()=>{
    stop();
    (previousLaunch?.isConnected?previousLaunch:search).focus();
  });
  fullscreen.hidden=typeof stage.requestFullscreen!=='function';
  fullscreen.addEventListener('click',async()=>{
    try{
      if(document.fullscreenElement===stage)await document.exitFullscreen();
      else await stage.requestFullscreen();
    }catch{standalone.focus();}
  });
  document.addEventListener('fullscreenchange',()=>{fullscreen.textContent=document.fullscreenElement===stage?'Exit full screen':'Full screen';});
  let restoreOnReturn=false;
  function stopAndClear(){restoreOnReturn=false;stop();}
  dialog.addEventListener('close',stopAndClear);
  document.addEventListener('focusin',()=>{restoreOnReturn=false;});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      if(stage.hidden)return;
      const hadFocus=dialog.open&&stage.contains(document.activeElement);
      stop();
      restoreOnReturn=hadFocus;
      return;
    }
    const restore=restoreOnReturn;
    restoreOnReturn=false;
    if(restore&&dialog.open&&document.activeElement===document.body&&
      !Array.from(document.querySelectorAll('dialog[open]')).some(other=>other!==dialog)){
      (previousLaunch?.isConnected?previousLaunch:search).focus();
    }
  });
  window.addEventListener('pagehide',stopAndClear);
  render();
}
