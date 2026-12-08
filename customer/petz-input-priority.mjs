// Native desktop pets can remain visible over the website, but site controls
// always own a new gesture. An already-held pet or toy may finish its drag.
export const petzWebsiteControls = [
  '.site-header','#petz-launch','#petz-status','.petz-dock',
  '[aria-label="INTA website companion"]','dialog',
  '.site-shell :is(button,a[href],input,textarea,select,label,summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="slider"])',
].join(', ');
