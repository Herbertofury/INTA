const splitAtlas=/\/(?:dot|saeko)\/map\.png$/u;

async function decode(url) {
  const image=new Image();
  image.src=url;
  await image.decode();
  return image;
}

export async function prepareMascotAtlas(url,{fetcher=fetch,signal}={}) {
  if(!splitAtlas.test(url))return [{url,top:0,bottom:Infinity,image:await decode(url)}];
  const manifestURL=new URL('map-strips.json',url);
  const response=await fetcher(manifestURL,{credentials:'same-origin',signal});
  if(!response.ok)throw Error('Character atlas is unavailable.');
  const strips=await response.json();
  if(!Array.isArray(strips)||!strips.length||strips.length>12)throw Error('Invalid character atlas.');
  let cursor=0;
  const entries=strips.map((strip,index)=>{
    if(strip?.file!==`map-strip-${index}.png`||strip.top!==cursor||!Number.isInteger(strip.bottom)||strip.bottom<=strip.top||strip.bottom-strip.top>2048)throw Error('Invalid character atlas strip.');
    cursor=strip.bottom;
    return {url:new URL(strip.file,manifestURL).href,top:strip.top,bottom:strip.bottom};
  });
  return Promise.all(entries.map(async entry=>{
    const image=await decode(entry.url);
    if(image.width>2048||image.height!==entry.bottom-entry.top)throw Error('Character atlas size mismatch.');
    return {...entry,image};
  }));
}

export function mascotAtlasFrame(atlas,x,y) {
  const part=atlas?.find(strip=>strip.top<=y&&y<strip.bottom);
  return part?{url:part.url,image:part.image,x,y:y-part.top}:null;
}
