(() => {
  const root = document.querySelector('#news');
  const read = async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Bundled edition unavailable');
    return response.json();
  };
  let reader, active = false;
  // Called by the Activity lifecycle. No native interface is exposed to the page.
  window.intaNewsVisible = visible => {
    active = visible;
    root.hidden = !visible;
    if (visible) reader?.resume();
    else reader?.pause();
  };
  root.hidden = !active;
  Promise.all([read('sources.json'), read('digest.json')]).then(([catalog, digest]) => {
    reader = window.INTANewsReader.mount(root, {
      customer: true, catalog, digest,
      digestUrl: 'https://herbertofury.github.io/INTA/news-digest.json'
    });
  }).catch(() => root.replaceChildren('The bundled news edition could not be opened.'));
})();
