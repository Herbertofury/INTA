// The deck and the on-foot world use the same lens. No DOM textures or UI
// are filtered. All targets are native drawing-buffer size or a power-of-two
// fraction of it. A single resize is enough for both scenes.
const vertexShader=`
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;

// Four bilinear samples from the previous octave. Hard highlights get
// a narrow core and soft shoulders instead of a white screen-space halo.
const downsample=`
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 pixel;
uniform float isolate;
void main(){
  vec2 k=pixel*0.73;
  vec3 rgb=texture2D(image,vUv+k.xy).rgb+texture2D(image,vUv-k.xy).rgb;
  rgb+=texture2D(image,vUv+vec2(k.x,-k.y)).rgb+texture2D(image,vUv+vec2(-k.x,k.y)).rgb;
  rgb*=.25;
  float peak=max(max(rgb.r,rgb.g),rgb.b);
  float cut=smoothstep(.37,1.22,peak);
  gl_FragColor=vec4(min(rgb,vec3(4.5))*mix(1.,cut,isolate),1.);
}`;

const composite=`
varying vec2 vUv;
uniform sampler2D frameColor;
uniform sampler2D cameraDepth;
uniform sampler2D halo;
uniform sampler2D veil;
uniform sampler2D haze;
uniform vec2 pixel;
uniform vec2 clipPlane;
uniform float footprint;
uniform float boarding;

float depth(vec2 p){
  float z=texture2D(cameraDepth,p).x;
  return clipPlane.x*clipPlane.y/(clipPlane.y+z*(clipPlane.x-clipPlane.y));
}
// Paired samples cancel the falloff of a sloped plate. Separate cutoffs
// around a step edge suppress halos on the far sky and near rails.
float recess(float z,vec2 r,float inv){
  vec2 d=(vec2(depth(vUv+r),depth(vUv-r))-z)*inv;
  vec2 nearer=smoothstep(vec2(.14),vec2(.82),-d)*(1.-smoothstep(vec2(2.2),vec2(6.5),-d));
  return max(nearer.x,nearer.y)*smoothstep(.11,.56,-d.x-d.y);
}
vec3 diffusion(sampler2D tex,vec2 d){
  vec3 sum=texture2D(tex,vUv).rgb*2.;
  sum+=texture2D(tex,vUv+d).rgb+texture2D(tex,vUv-d).rgb;
  sum+=texture2D(tex,vUv+vec2(d.x,-d.y)).rgb+texture2D(tex,vUv+vec2(-d.x,d.y)).rgb;
  return sum*(1./6.);
}
void main(){
  vec3 rgb=texture2D(frameColor,vUv).rgb;
  float z=depth(vUv);
  if(z<clipPlane.y*.99){
    vec2 u=pixel*clamp(.0032/pixel.y,2.,6.);
    float inv=1./(z*footprint*u.y);
    float occlusion=recess(z,vec2(u.x,.13*u.y),inv)+recess(z,vec2(-.13*u.x,u.y),inv);
    vec2 w=u*2.48;
    occlusion+=.85*(recess(z,w,inv*.29)+recess(z,vec2(-w.x,w.y),inv*.29));
    rgb*=1.-min(.56,occlusion*.153);
  }
  vec3 core=diffusion(halo,pixel*2.2);
  vec3 farGlow=diffusion(veil,pixel*4.3)+diffusion(haze,pixel*8.6)*1.25;
  vec3 scatter=(.155*core+.184*farGlow)*mix(.96,1.26,boarding);
  vec2 centred=vUv-.5;
  float lens=1.-.54*dot(centred,centred);
  rgb=max(vec3(0.),rgb*1.085-.004);
  rgb=pow(rgb,vec3(1.036));
  rgb+=scatter;
  rgb*=mix(1.,lens,.76);
  // Knee on overbright metal, leave dark enamel and sky in linear light.
  vec3 high=max(vec3(0.),rgb-.66);
  rgb=min(rgb,vec3(.66))+.34*(1.-exp(-high*2.95));
  gl_FragColor=vec4(rgb,1.);
  #include <colorspace_fragment>
}`;

export function createOptics(T,renderer){
  const gl=renderer.getContext();
  if(!gl.getExtension('EXT_color_buffer_float'))return null;
  const options=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
  const samples=Array.from(options).find(n=>n<=4);
  if(!samples)return null;
  const image=new T.WebGLRenderTarget(1,1,{
    type:T.HalfFloatType,depthBuffer:true,samples,depthTexture:new T.DepthTexture(1,1)
  });
  const blur=Array.from({length:4},()=>new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType}));
  const uniform=value=>({value});
  function pass(fragmentShader,uniforms){
    return new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,blending:T.NoBlending});
  }
  const down=pass(downsample,{image:uniform(null),pixel:uniform(new T.Vector2()),isolate:uniform(0)});
  const grade=pass(composite,{
    frameColor:uniform(image.texture),cameraDepth:uniform(image.depthTexture),
    halo:uniform(blur[1].texture),veil:uniform(blur[2].texture),haze:uniform(blur[3].texture),
    pixel:uniform(new T.Vector2()),clipPlane:uniform(new T.Vector2()),footprint:uniform(1),boarding:uniform(0)
  });
  const display=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),grade);
  const view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  quad.frustumCulled=false;display.add(quad);
  function resize(w,h){
    if(image.width===w&&image.height===h)return;
    grade.uniforms.pixel.value.set(1/w,1/h);
    image.setSize(w,h);
    for(const dst of blur)dst.setSize(w=Math.max(1,Math.ceil(w/2)),h=Math.max(1,Math.ceil(h/2)));
  }
  function render(scene,camera,boarding=false){
    resize(gl.drawingBufferWidth,gl.drawingBufferHeight);
    renderer.setRenderTarget(image);
    try{
      renderer.render(scene,camera);
      quad.material=down;
      let src=image;
      for(const dst of blur){
        down.uniforms.isolate.value=src===image?1:0;
        down.uniforms.image.value=src.texture;
        down.uniforms.pixel.value.set(1/src.width,1/src.height);
        renderer.setRenderTarget(dst);renderer.render(display,view);
        src=dst;
      }
      quad.material=grade;
      grade.uniforms.footprint.value=2*Math.tan(camera.fov*Math.PI/360);
      grade.uniforms.clipPlane.value.set(camera.near,camera.far);
      grade.uniforms.boarding.value=boarding?1:0;
    }finally{renderer.setRenderTarget(null);}
    renderer.render(display,view);
  }
  return {render,destroy(){
    quad.geometry.dispose();grade.dispose();down.dispose();
    for(const target of [image,...blur])target.dispose();
  }};
}
