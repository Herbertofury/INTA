/* Decode the Microsoft ADPCM sound blocks embedded in classic ACS files into
 * browser-playable PCM WAV. Original INTA implementation of the file format.
 * Source samples, channel count and sample rate are preserved; no new audio. */
const ADAPT = [230,230,230,230,307,409,512,614,768,614,512,409,307,230,230,230];
export function browserWav(input) {
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=offset=>String.fromCharCode(...bytes.subarray(offset,offset+4));
  if(bytes.length<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')throw new Error('Invalid ACS waveform sound.');
  let format,data,limit=0;
  for(let p=12;p+8<=bytes.length;) {
    const size=view.getUint32(p+4,true),start=p+8;
    if(start+size>bytes.length)throw new Error('Truncated ACS waveform sound.');
    if(tag(p)==='fmt ') {format={start,size};if(size>=16&&view.getUint16(start,true)!==2)return bytes;}
    if(tag(p)==='data')data={start,size};
    if(tag(p)==='fact'&&size>=4)limit=view.getUint32(start,true);
    p=start+size+(size&1);
  }
  if(!format||!data)throw new Error('ACS sound has no waveform data.');
  const f=format.start,codec=view.getUint16(f,true);
  if(codec!==2)return bytes;
  const channels=view.getUint16(f+2,true),rate=view.getUint32(f+4,true),block=view.getUint16(f+12,true);
  if(format.size<22||channels<1||channels>2||rate<1000||rate>192000||block<7*channels)throw new Error('Unsupported ACS ADPCM sound format.');
  const samplesPerBlock=view.getUint16(f+18,true),coefficientCount=view.getUint16(f+20,true),coefficients=[];
  if(samplesPerBlock<2||samplesPerBlock>block*2)throw new Error('Invalid ADPCM block size.');
  if(coefficientCount>256||22+coefficientCount*4>format.size)throw new Error('Invalid ADPCM coefficients.');
  for(let i=0;i<coefficientCount;i++)coefficients.push([view.getInt16(f+22+i*4,true),view.getInt16(f+24+i*4,true)]);
  const expected=Math.ceil(data.size/block)*samplesPerBlock*channels;
  if(expected>16*1024*1024)throw new Error('ACS sound is too long.');
  const output=new Int16Array(expected);let count=0;
  function decode(nibble,state) {
    const signed=nibble<8?nibble:nibble-16;
    const predicted=Math.trunc((state.one*state.coefficients[0]+state.two*state.coefficients[1])/256);
    const sample=Math.max(-32768,Math.min(32767,predicted+signed*state.delta));
    state.two=state.one;state.one=sample;state.delta=Math.max(16,Math.floor(ADAPT[nibble]*state.delta/256));
    return sample;
  }
  for(let start=data.start;start+7*channels<=data.start+data.size;start+=block) {
    const end=Math.min(start+block,data.start+data.size),states=[];let p=start;
    for(let c=0;c<channels;c++){const predictor=view.getUint8(p++);if(!coefficients[predictor])throw new Error('Invalid ADPCM predictor.');states.push({coefficients:coefficients[predictor]});}
    for(const state of states){state.delta=view.getUint16(p,true);p+=2;}
    for(const state of states){state.one=view.getInt16(p,true);p+=2;}
    for(const state of states){state.two=view.getInt16(p,true);p+=2;}
    for(const state of states)output[count++]=state.two;
    for(const state of states)output[count++]=state.one;
    for(;p<end;p++){const value=view.getUint8(p);output[count++]=decode(value>>4,states[0]);output[count++]=decode(value&15,states[channels-1]);}
  }
  count=Math.min(count,limit?limit*channels:count);
  const result=new Uint8Array(44+count*2),wav=new DataView(result.buffer);
  const put=(p,s)=>result.set([...s].map(c=>c.charCodeAt(0)),p);
  put(0,'RIFF');wav.setUint32(4,result.length-8,true);put(8,'WAVE');put(12,'fmt ');wav.setUint32(16,16,true);wav.setUint16(20,1,true);wav.setUint16(22,channels,true);wav.setUint32(24,rate,true);wav.setUint32(28,rate*channels*2,true);wav.setUint16(32,channels*2,true);wav.setUint16(34,16,true);put(36,'data');wav.setUint32(40,count*2,true);
  for(let i=0;i<count;i++)wav.setInt16(44+i*2,output[i],true);
  return result;
}
