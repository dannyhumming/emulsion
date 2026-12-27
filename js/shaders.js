// All GPU programs of the film engine (WebGL2 / GLSL ES 3.00).
// Light stays scene-linear in Display-P3 until the "develop" pass, which exposes a virtual
// negative, adds grain to its dye layers and prints it through a measured print stock.

export const VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
in vec2 vUv; out vec4 o;
`;

const BICUBIC = `
vec4 bicubic(sampler2D t, vec2 uv){
  vec2 sz=vec2(textureSize(t,0)); vec2 p=uv*sz-.5; vec2 f=fract(p); p-=f;
  vec2 f2=f*f, f3=f2*f;
  vec2 w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w2=(1.+3.*f+3.*f2-3.*f3)/6., w3=f3/6.;
  vec2 g0=w0+w1, g1=w2+w3, h0=(w1/g0)-.5, h1=(w3/g1)+1.5;
  vec4 a=(p.xyxy+vec4(h0,h1)+vec4(0.))/sz.xyxy;
  return (texture(t,a.xy)*g0.x+texture(t,a.zy)*g1.x)*g0.y+(texture(t,a.xw)*g0.x+texture(t,a.zw)*g1.x)*g1.y;
}`;

// ---- 1. scan: camera picture -> scene light -------------------------------------------------
export const SCAN = HEAD + `
uniform sampler2D uSrc; uniform mat3 uMap; uniform vec4 uRegion; uniform mat3 uTo709, uToP3; uniform vec2 uSrcSize;
uniform float uFoot, uAspect, uDistort, uCA, uHi, uK, uLinear, uGain, uZoom; uniform vec2 uWeave; uniform float uNoCurve;
vec3 dec(vec3 v){ return mix(v/12.92, pow((v+.055)/1.055, vec3(2.4)), step(.04045,v)); }
vec3 open(vec3 v){                       // undo the phone's tone curve: reopen highlights, relax the mid contrast
  vec3 l = uLinear>.5 ? max(v,0.) : dec(clamp(v,0.,1.));
  if(uNoCurve>.5) return max(uToP3*l,0.)*uGain;
  // Always in the primaries of the camera stream, whatever space a picture arrives in. Otherwise a clipped red bulb would
  // glow in the viewfinder and not in the kept picture. Colours beyond them (negative parts) grow with the strongest channel.
  vec3 q = uTo709*l, a = max(q,1e-6), s = .18*pow(a/(1.-uHi*pow(min(a,1.),vec3(3.2)))/.18, vec3(1./uK));
  s += min(q,0.)*max(s.r,max(s.g,s.b))/max(a.r,max(a.g,a.b));
  return max(uToP3*s,0.)*uGain;
}
vec3 cub(vec2 s){                        // Mitchell-ish cubic for digital zoom
  vec2 p=s*uSrcSize-.5, f=fract(p); p-=f; vec3 c=vec3(0.); float W=0.;
  for(int j=-1;j<=2;j++) for(int i=-1;i<=2;i++){ vec2 d=abs(vec2(i,j)-f);
    vec2 w=mix(mix(vec2(0.),((-.39*d+2.)*d-3.3333)*d+1.7778,step(d,vec2(2.))),((1.1667*d-2.)*d)*d+.8889,step(d,vec2(1.)));
    float k=w.x*w.y; c+=open(texture(uSrc,(p+vec2(i,j)+.5)/uSrcSize).rgb)*k; W+=k; }
  return max(c/W,0.);
}
vec3 tap(vec2 uv){
  vec2 s=(uMap*vec3(uv,1.)).xy;
  if(uFoot<.85) return cub(s);
  if(uFoot<1.25) return open(texture(uSrc,s).rgb);
  vec2 dx=(uMap*vec3(1.,0.,0.)).xy, dy=(uMap*vec3(0.,1.,0.)).xy; vec2 px=1./uRegion.zw; // one output pixel in source space
  dx*=px.x*.25; dy*=px.y*.25;
  vec3 c=open(texture(uSrc,s+dx+dy).rgb)+open(texture(uSrc,s+dx-dy).rgb)+open(texture(uSrc,s-dx+dy).rgb)+open(texture(uSrc,s-dx-dy).rgb);
  if(uFoot>2.6){ dx*=2.; dy*=2.;
    c+=open(texture(uSrc,s+dx).rgb)+open(texture(uSrc,s-dx).rgb)+open(texture(uSrc,s+dy).rgb)+open(texture(uSrc,s-dy).rgb); return c*.125; }
  return c*.25;
}
vec2 lens(vec2 uv,float k){ vec2 p=uv-.5; p.x*=uAspect; float r2=dot(p,p); p*=(1.+k*r2)/(1.+max(uDistort+uCA,0.)*.25*(1.+uAspect*uAspect)); p.x/=uAspect; return p/uZoom+.5; }
void main(){
  vec2 uv=uRegion.xy+gl_FragCoord.xy/uRegion.zw+uWeave; vec3 c;
  if(uCA>0.) c=vec3(tap(lens(uv,uDistort-uCA)).r, tap(lens(uv,uDistort)).g, tap(lens(uv,uDistort+uCA)).b);
  else c=tap(lens(uv,uDistort));
  o=vec4(max(c,0.),1.);
}`;

// ---- 2. depth of field ------------------------------------------------------------------------
// small copy of the source for the distance network, averaged, in the source's own encoding
export const SHRINK = HEAD + `
uniform sampler2D uSrc; uniform vec2 uStep; uniform float uLinear, uGain;
void main(){ vec3 c=vec3(0.); vec2 u=vec2(vUv.x,vUv.y); for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec3 t=texture(uSrc,u+(vec2(i,j)-1.5)*.25*uStep).rgb; c+=uLinear>.5?pow(clamp(t*uGain,0.,1.),vec3(.4545)):t; } o=vec4(c/16.,1.); }`;
// pulls the soft edges of the distance map onto the edges of the current picture
export const DEPTHUP = HEAD + `
uniform sampler2D uSrc, uDepth; uniform mat3 uMap; uniform vec2 uTx; uniform float uLinear, uGain;
void main(){ vec2 s=(uMap*vec3(vUv,1.)).xy; vec3 c=texture(uSrc,s).rgb; if(uLinear>.5) c=pow(clamp(c*uGain,0.,1.),vec3(.4545)); float d=0.,W=0.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec4 g=texture(uDepth,s+vec2(i,j)*uTx*1.15); vec3 e=g.rgb-c; float w=exp(-dot(e,e)*70.-.30*float(i*i+j*j))+1e-5; d+=w*g.a; W+=w; }
  o=vec4(vec3(d/W),1.); }`;
// scatter-as-gather with a cinema-lens iris, at half size
export const BOKEH = HEAD + `
uniform sampler2D uTex, uDepth; uniform vec2 uPx; uniform float uAperture, uFocus, uMode, uMaxR, uCount, uCat, uAspect, uLod; uniform vec4 uSpot;
float disp(vec2 uv){ return texture(uDepth,uv).r; }
float coc(vec2 uv){
  if(uMode<.5){ vec2 d=(uv-uSpot.xy); d.x*=uAspect; float r=length(d/vec2(uSpot.z,uSpot.w)); return uMaxR*uAperture*smoothstep(.75,2.3,r); }
  float s=max(abs(disp(uv)-uFocus)-.05,0.); return uMaxR*uAperture*(1.-exp(-s*3.2))*1.12;
}
float order(vec2 uv){ return uMode<.5?-coc(uv):disp(uv); }
void main(){
  float cc=coc(vUv), cd=order(vUv); vec3 c0=textureLod(uTex,vUv,uLod*smoothstep(2.,7.,cc)).rgb; float w0=1.+min(max(max(c0.r,c0.g),c0.b),8.)*.22; vec3 c=c0*w0; float tot=w0;
  vec2 fld=(vUv-.5)*uCat; float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853;
  int N=int(uCount); for(int i=0;i<N;i++){ float fi=float(i); float rad=uMaxR*sqrt((fi+.6)/uCount); float a=fi*2.39996323+ign; vec2 dir=vec2(cos(a),sin(a));
    vec2 q=dir*(rad/uMaxR)+fld*1.5; if(dot(q,q)>1.25) continue;                              // cat's-eye clipping towards the corners
    vec2 uv=vUv+dir*rad*uPx; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) continue; float sc=coc(uv); vec3 s=textureLod(uTex,uv,uLod*smoothstep(1.5,6.,sc)).rgb;
    if(order(uv)<cd) sc=min(sc,cc*1.6+.3);                                                    // what lies behind never spills over a sharp edge
    float m=smoothstep(rad-1.,rad+1.,sc), w=1.+min(max(max(s.r,s.g),s.b),8.)*.22; c+=mix(c/tot,s,m)*w; tot+=w; }
  o=vec4(c/tot,cc/max(uMaxR,1.));
}`;

// full-resolution picture where it is in focus, blurred picture where it is not
export const MIXFOCUS = HEAD + `
uniform sampler2D uTex, uBlur; uniform vec4 uRegion; uniform float uR;
` + BICUBIC + `
void main(){ vec2 uv=uRegion.xy+gl_FragCoord.xy/uRegion.zw; vec4 b=bicubic(uBlur,uv); float m=smoothstep(.45,1.7,b.a*uR); o=vec4(mix(texture(uTex,vUv).rgb,b.rgb,m),1.); }`;

// ---- 3. light pyramid ------------------------------------------------------------------------
export const DOWN = HEAD + `
uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst, uBoost;
vec3 g(vec2 d){ vec3 c=texture(uTex,vUv+d*uPx).rgb;
  if(uFirst>.5){ float m=max(max(c.r,c.g),c.b); c*=1.+uBoost*smoothstep(1.1,4.2,m); c=min(c,vec3(60.)); }
  return c; }
void main(){
  vec3 A=g(vec2(-2,2)),B=g(vec2(0,2)),C=g(vec2(2,2)),D=g(vec2(-2,0)),E=g(vec2(0)),F=g(vec2(2,0)),G=g(vec2(-2,-2)),H=g(vec2(0,-2)),I=g(vec2(2,-2)),J=g(vec2(-1,1)),K=g(vec2(1,1)),L=g(vec2(-1,-1)),M=g(vec2(1,-1));
  o=vec4(E*.125+(A+C+G+I)*.03125+(B+D+F+H)*.0625+(J+K+L+M)*.125,1.);
}`;

export const STREAK = HEAD + `
uniform sampler2D uTex, uWide; uniform vec2 uDir; uniform float uAtt, uB, uFirst, uThr;
// only small points sparkle: whatever is still bright in a wide average (lamps, sky, fire) is taken off first
vec3 g(vec2 uv){ vec3 c=texture(uTex,uv).rgb; if(uFirst>.5){ c=max(c-1.5*texture(uWide,uv).rgb,0.); float m=max(max(c.r,c.g),c.b); c*=smoothstep(uThr,uThr*2.6,m); c=min(c,vec3(3.2)); } return c; }
void main(){ vec3 c=vec3(0.); float W=0.; for(int s=0;s<4;s++){ float w=pow(uAtt,uB*float(s)); c+=w*g(vUv+uDir*uB*float(s)); W+=w; } o=vec4(c/W,1.); }`;

export const MIX2 = HEAD + `
uniform sampler2D uTex, uB; uniform float uK; void main(){ o=vec4(mix(texture(uTex,vUv).rgb,texture(uB,vUv).rgb,uK),1.); }`;

export const ADD = HEAD + `
uniform sampler2D uTex; uniform float uAmt; void main(){ o=vec4(texture(uTex,vUv).rgb*uAmt,1.); }`;

// mixes pyramid levels into two wide halos: rgb of target 0 = diffusion glow, target 1 = halation
export const HALOS = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUv;
layout(location=0) out vec4 oGlow; layout(location=1) out vec4 oHal;
uniform sampler2D uL1,uL2,uL3,uL4,uL5,uL6,uL7,uStar; uniform float uWG[8], uWH[8]; uniform float uStarOn;
` + BICUBIC + `
void main(){
  vec3 a=texture(uL1,vUv).rgb,b=bicubic(uL2,vUv).rgb,c=bicubic(uL3,vUv).rgb,d=bicubic(uL4,vUv).rgb,e=bicubic(uL5,vUv).rgb,f=bicubic(uL6,vUv).rgb,g=bicubic(uL7,vUv).rgb;
  oGlow=vec4(a*uWG[1]+b*uWG[2]+c*uWG[3]+d*uWG[4]+e*uWG[5]+f*uWG[6]+g*uWG[7],1.);
  if(uStarOn>0.) oGlow.a=dot(texture(uStar,vUv).rgb,vec3(.3333));
  oHal=vec4(a*uWH[1]+b*uWH[2]+c*uWH[3]+d*uWH[4]+e*uWH[5]+f*uWH[6]+g*uWH[7],1.);
}`;

// ---- 4. lens and emulsion softness (separable; red layer sits deepest and is softest) ---------
export const SOFTH = HEAD + `
uniform sampler2D uTex; uniform vec2 uDir; uniform vec3 uSig; uniform float uEdge; uniform vec4 uRegion; uniform float uAspect;
void main(){
  vec2 q=(uRegion.xy+gl_FragCoord.xy/uRegion.zw-.5); q.x*=uAspect; float k=1.+uEdge*smoothstep(.12,1.05,dot(q,q)/(.25+.25*uAspect*uAspect));
  vec3 s=uSig*k; vec3 c=vec3(0.),W=vec3(0.); vec3 iv=-.5/max(s*s,vec3(1e-4));
  for(int i=-7;i<=7;i++){ float x=float(i); vec3 w=exp(x*x*iv); c+=w*texture(uTex,vUv+uDir*x).rgb; W+=w; }
  o=vec4(c/W,1.);
}`;

// ---- 5. develop: negative, grain, print --------------------------------------------------------
export const DEVELOP = HEAD + `
uniform sampler2D uTex, uGlow, uHal, uTab, uPlate, uStamp, uStarTex; uniform sampler3D uLut;
uniform vec4 uRect, uTileOff; uniform vec2 uDir; uniform vec3 uSig; uniform float uEdge, uAspect;
uniform mat3 uM, uK3, uR, uC; uniform float uE0, uE1, uX0, uX1, uN, uPmid;
uniform vec3 uWb, uTiming, uHalCol, uStarCol, uLoTint, uHiTint; uniform float uEv, uContrast, uSat, uXmas, uGlowAmt, uHalAmt, uStarAmt, uFlare, uVig, uVigR, uGrain, uGrainCol, uLift, uAmount, uToe;
uniform vec2 uGrainScale; uniform vec4 uOff; uniform float uFlick, uP3out, uGate, uStampOn, uMono, uLeak, uSeed; uniform vec4 uStampRect;
uniform vec4 uDust[8]; uniform vec4 uScratch[3]; uniform vec4 uHair; uniform float uCrisp, uFrameNo; uniform vec4 uGateBox;
` + BICUBIC + `
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec3 enc(vec3 l){ l=clamp(l,0.,1.); return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
vec3 dec(vec3 v){ return mix(v/12.92, pow((v+.055)/1.055, vec3(2.4)), step(.04045,v)); }
vec4 tab(float e){ float n=float(textureSize(uTab,0).x); return texture(uTab,vec2((clamp((e-uE0)/(uE1-uE0),0.,1.)*(n-1.)+.5)/n,.5)); }
vec3 plate(vec2 f){
  vec2 a=mat2(.7986,.6018,-.6018,.7986)*f+uOff.xy, b=mat2(.3256,-.9455,.9455,.3256)*f*.731+uOff.zw;
  return (texture(uPlate,a).rgb+texture(uPlate,b).gbr)*.7071;
}
vec3 lut(vec3 x){ return texture(uLut,(clamp((x-uX0)/(uX1-uX0),0.,1.)*(uN-1.)+.5)/uN).rgb; }
void main(){
  vec2 uv=uRect.xy+vUv*uRect.zw, tu=uTileOff.xy+vUv*uTileOff.zw;
  vec2 q=uv-.5; vec2 qa=vec2(q.x*uAspect,q.y); float rr=dot(qa,qa)/(.25+.25*uAspect*uAspect);   // 1 in the corners
  float k=1.+uEdge*smoothstep(.12,1.05,rr); vec3 sg=uSig*k; vec3 c=vec3(0.),W=vec3(0.),iv=-.5/max(sg*sg,vec3(1e-4));
  for(int i=-7;i<=7;i++){ float x=float(i); vec3 w=exp(x*x*iv); c+=w*texture(uTex,tu+uDir*x).rgb; W+=w; }
  c/=W; vec3 plain=c;
  // light spreading in the diffusion filter, the lens and the film base
  if(uGlowAmt>0.||uFlare>0.||uStarAmt>0.){ vec4 g=bicubic(uGlow,uv); c=mix(c,g.rgb,uGlowAmt); c+=uFlare*g.rgb*.35+uFlare*.012; c+=uStarAmt*g.a*uStarCol; }
  if(uHalAmt>0.){ vec3 h=bicubic(uHal,uv).rgb; c=mix(c,h,uHalCol*uHalAmt); }                      // red light creeping back off the film base; flat areas stay neutral
  if(uLeak>0.){ float t=smoothstep(.62,1.05,uv.x+.18*vn(vec2(uv.y*2.3,uSeed))-.1)+.6*smoothstep(.35,-.05,uv.x+.2*vn(vec2(uv.y*1.7,uSeed+7.)))*step(.5,h11(uSeed)); c+=uLeak*t*t*vec3(1.6,.42,.08); }
  float cosv=1./(1.+rr*uVigR); float vig=mix(1.,cosv*cosv,uVig); c*=vig;
  if(uStampOn>.5){ vec2 s=(uv-uStampRect.xy)/uStampRect.zw; if(all(greaterThan(s,vec2(0.)))&&all(lessThan(s,vec2(1.)))){ vec4 t=texture(uStamp,vec2(s.x,1.-s.y)); c+=vec3(2.6,.62,.05)*t.r*t.r*1.6+vec3(.5,.07,.0)*t.g; } }
  // expose the negative
  vec3 e=log2(max(uM*c,1e-5)/.18)*.30103+uEv+uWb+uFlick; e=uK3*e;
  vec4 a=tab(e.r), b=tab(e.g), d=tab(e.b); vec3 Q=vec3(a.r,b.r,d.r), S=vec3(a.g,b.b,d.a);
  if(uGrain>0.){ vec3 n=plate(uv*uGrainScale); float y=dot(n,vec3(.3333))*1.55; n=mix(vec3(y),n,uGrainCol); Q+=S*n*uGrain; }
  // print it
  vec3 p=uR*Q; vec3 x=(uPmid-p)*uContrast; float m=dot(x,vec3(.3333333)); x=m+(x-m)*uSat; x+=uC*(x-m);          // colour couplers: each layer corrects its neighbours
  if(uXmas!=0.){ float R=min(x.g,x.b)-x.r, G=min(x.r,x.b)-x.g; float r=smoothstep(.12,.70,R)*uXmas, g=smoothstep(.02,.34,G)*uXmas;
    x+=vec3(-.17,.05,.17)*r+vec3(.16,-.13,.03)*g; }
  x+=uTiming+uLoTint*smoothstep(.05,.85,m)+uHiTint*smoothstep(.0,-.95,m); x=x-uToe*smoothstep(.35,1.2,m);
  // dust and scratches live on the film, so they are printed too
  float wh=0., bk=0.;
  for(int i=0;i<8;i++){ vec4 u=uDust[i]; if(u.z<=0.) continue; vec2 g=vec2((uv.x-u.x)*uAspect,uv.y-u.y); float ang=u.x*91.+u.y*37.; g=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*g; g.y*=1.+3.*h11(u.x*77.7);
    float r=length(g)/u.z+.75*(vn(g/u.z*2.2+u.xy*50.)-.5); float s=smoothstep(1.,.55,r); if(u.w>0.) wh+=s*u.w; else bk-=s*u.w; }
  for(int i=0;i<3;i++){ vec4 u=uScratch[i]; if(u.w<=0.) continue; float g=abs(uv.x-u.x-.0009*sin(uv.y*9.+u.y*40.)-.0006*vn(vec2(uv.y*30.,u.y*9.))); float s=smoothstep(u.z,u.z*.2,g)*smoothstep(.25,.7,vn(vec2(uv.y*6.+uFrameNo*.7,u.y*31.))); wh+=s*u.w; }
  if(uHair.w>0.){ vec2 g=vec2((uv.x-uHair.x)*uAspect,uv.y-uHair.y); float y=g.x; float f=g.y-.030*sin(y*38.+uHair.z*20.)-.018*sin(y*90.+uHair.z*50.); float s=smoothstep(.0022,.0008,abs(f))*step(abs(y),.075)*uHair.w; bk+=s; }
  x-=wh*vec3(1.2); vec3 r=lut(x);
  if(uMono>.5){ r=vec3(dot(r,vec3(.3333)))*vec3(1.,1.,1.); }
  r*=1.-min(bk,1.)*.92;
  if(uLift!=0.){ vec3 l=dec(r); l=uLift>0.? l*(1.-uLift*.55)+uLift*vec3(.0230,.0205,.0195) : max(l+uLift*.012,0.)/(1.+uLift*.012); r=enc(l); }
  if(uAmount<1.){ vec3 z=enc(plain/(1.+plain*.28)); r=mix(z,r,uAmount); }
  if(uGate>0.){ vec2 g=abs(qa)-vec2(uAspect,1.)*.5*uGateBox.xy+uGateBox.z; float dd=length(max(g,0.))+min(max(g.x,g.y),0.)-uGateBox.z; dd+=(vn(uv*vec2(260.,190.))-.5)*.0016; r*=mix(1.,smoothstep(.0016,-.0022,dd),uGate); }
  if(uP3out<.5){ vec3 l=dec(r); l=mat3(1.22494,-.04206,-.01964,-.22494,1.04206,-.07864,0.,0.,1.09828)*l; float Y=dot(l,vec3(.2126,.7152,.0722)); float mn=min(min(l.r,l.g),l.b); if(mn<0.) l=Y+(l-Y)*(Y/max(Y-mn,1e-5)); r=enc(l); }
  r+=(h21(gl_FragCoord.xy+uOff.xy*917.)-h21(gl_FragCoord.yx+uOff.zw*613.+11.))/255.*.5;
  o=vec4(r,1.);
}`;

// ---- helpers -------------------------------------------------------------------------------------
export const PLATE_SEED = HEAD + `
uniform float uSeed;
uint hash(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v.x^v.z; }
float u(uvec3 v){ return float(hash(v)>>8u)/16777216.; }
void main(){ uvec2 p=uvec2(gl_FragCoord.xy); vec3 c;
  for(int k=0;k<3;k++){ uint s=uint(k)*7u+uint(uSeed); float on=step(u(uvec3(p,s)),.30); float am=.35+1.3*u(uvec3(p,s+3u)); c[k]=on*am; }   // sparse dye clouds, not smooth noise
  o=vec4((c-.30)/.6040,1.); }`;            // zero mean, unit variance

export const PLATE_BLUR = HEAD + `
uniform sampler2D uTex; uniform vec2 uDir; uniform vec3 uS; uniform float uGain;
void main(){ vec3 c=vec3(0.),W=vec3(0.); for(int i=-9;i<=9;i++){ float x=float(i); vec3 w=exp(-.5*x*x/(uS*uS)); c+=w*texture(uTex,vUv+uDir*x).rgb; W+=w; } o=vec4(c/W*uGain,1.); }`;

export const BLIT = HEAD + `
uniform sampler2D uTex; uniform vec4 uSrcRect; uniform vec2 uSize; uniform float uRound, uDim, uP3in; uniform vec3 uBg;
void main(){ vec2 s=uSrcRect.xy+vUv*uSrcRect.zw; vec3 c=texture(uTex,s).rgb*uDim; float a=1.;
  if(uRound>0.){ vec2 q=abs(vUv-.5)*uSize-uSize*.5+uRound; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-uRound; a=smoothstep(.75,-.75,d); }
  o=vec4(mix(uBg,c,a),1.); }`;

// what a phone would make of a scene: its tone curve, 8 bits, Display-P3 (used by the practice scene)
export const PHONE = HEAD + `
uniform sampler2D uTex; uniform float uGain;
vec3 enc(vec3 l){ l=clamp(l,0.,1.); return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
void main(){ vec3 v=max(texture(uTex,vUv).rgb*uGain,1e-6); vec3 s=.18*pow(v/.18,vec3(1.1)); vec3 l=s/(1.+s*.62);
  for(int i=0;i<5;i++){ vec3 p=pow(l,vec3(3.2)); vec3 f=l-s*(1.-.8*p); vec3 d=1.+s*.8*3.2*p/max(l,1e-6); l=clamp(l-f/d,1e-6,1.); }
  o=vec4(enc(l),1.); }`;

export const RAWVIEW = HEAD + `
uniform sampler2D uTex; uniform vec2 uDir; uniform float uP3out;
vec3 enc(vec3 l){ l=clamp(l,0.,1.); return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
void main(){ vec3 c=texture(uTex,vUv).rgb; if(uP3out<.5) c=max(mat3(1.22494,-.04206,-.01964,-.22494,1.04206,-.07864,0.,0.,1.09828)*c,0.); o=vec4(enc(c),1.); }`;

