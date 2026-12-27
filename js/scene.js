// A painted winter night: a brick house with lit windows, in real light values, so the film engine
// has true highlights to glow. It is the opening screen and the practice subject when there is no camera.
export const NIGHT = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uT,uAspect,uLit; uniform vec2 uLook;
float h1(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);} float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.03+17.1;a*=.5;}return s;}
float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float fill(float d,float w){return smoothstep(w,-w,d);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,r=b-a;return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.));}
const vec3 WARM=vec3(1.,.56,.22);
// one lit sash window; c centre, h half size
void windw(inout vec3 col,vec2 p,vec2 c,vec2 h,float id,float px){
  float on=smoothstep(id*.09,id*.09+.35,uLit*1.6); vec2 q=(p-c)/h; float dg=box(p,c,h);
  float hal=exp(-max(dg,0.)*58.)*.075; col+=WARM*hal*on*vec3(1.,.8,.6);
  col=mix(col,vec3(.30,.34,.44)*.62,fill(box(p,c,h+vec2(.0062,.0075)),px));                 // frame in moonlight
  col=mix(col,vec3(.52,.60,.78)*.7,fill(box(p,c-vec2(0.,h.y+.0105),vec2(h.x+.012,.0042)),px)); // snow on the sill
  float g=fill(dg,px); vec3 room=WARM*(2.4+2.6*smoothstep(1.2,-.4,length(q-vec2(.2,.25)))); room*=.86+.14*sin(uT*2.1+id*5.)*sin(uT*3.7+id);
  float cur=smoothstep(.36,.62,abs(q.x)+.18*max(q.y,0.)); room=mix(room,vec3(2.2,.36,.12),cur*.82);                  // red curtains, lit through
  float tree=0.; if(id>6.9&&id<7.1){ vec2 t=vec2(q.x*h.x/h.y,q.y); float w=(.78-t.y)*.42; tree=step(abs(t.x),w*(.82+.18*sin(t.y*26.)))*step(-1.,t.y)*step(t.y,.78);
    vec2 gq=floor(t*vec2(9.,7.)); float k=h2(gq+3.); vec3 lc=k<.3?vec3(9.,1.2,.5):k<.55?vec3(1.,7.,1.6):k<.75?vec3(9.,5.,1.2):vec3(1.2,2.4,9.); float d=length(fract(t*vec2(9.,7.))-.5); room=mix(room,vec3(.02,.09,.035)+lc*smoothstep(.34,.10,d)*(.7+.3*sin(uT*1.7+k*40.)),tree); }
  if(id<4.5&&id>.5){ float cd=length((p-c+vec2(0.,h.y*.62))/vec2(.0030,.0062)); room+=vec3(24.,14.,5.)*smoothstep(1.,.2,cd); }                     // a candle on each upper sill
  float mu=min(min(abs(abs(q.x)-.333)*h.x,abs(q.y)*h.y),abs(abs(q.y)-.5)*h.y); room*=mix(.10,1.,smoothstep(px*.6,px*2.0,mu-.0009));
  col=mix(col,mix(vec3(.012,.018,.034),room,on),g);
}
void pine(inout vec3 col,vec2 p,vec2 b,float H,float sd,float px,float lights){
  vec2 q=(p-b)/H; if(abs(q.x)>.42||q.y<-.02||q.y>1.05) return; float y=clamp(q.y,0.,1.); float yy=y+.42*abs(q.x)*(1.-.4*y)+.010*n2(p*60.+sd); float l=fract(yy*6.5+.15); float w=(1.-y)*.33*(.60+.50*(1.-l))+.014*n2(p*150.+sd); float d=(abs(q.x)-w)*H; float m=fill(d,px*1.5);
  float sn=smoothstep(.35,.95,l+.25*n2(p*70.+sd)); vec3 c=mix(vec3(.006,.016,.014),vec3(.16,.23,.42),sn*.85); c*=.55+.6*smoothstep(-.3,.3,-q.x); col=mix(col,c,m*step(.03,y));
  if(lights>0.){ vec2 g=vec2(q.x*13.+y*9.,y*17.); vec2 id=floor(g); float k=h2(id+sd); vec3 lc=k<.28?vec3(20.,2.2,.8):k<.5?vec3(1.6,14.,3.):k<.72?vec3(19.,10.,2.4):vec3(2.2,5.,20.); float tw=.65+.35*sin(uT*1.3+k*60.); col+=lc*tw*smoothstep(.23,.03,length(fract(g)-.5+.25*(vec2(h2(id+7.),h2(id+9.))-.5)))*step(abs(q.x),w*.96)*lights*step(.06,y); }
}
void main(){
  vec2 uv=vec2(vUv.x,1.-vUv.y); float s=min(1.,uAspect/.60); vec2 p=vec2((uv.x-.5)*uAspect,uv.y)/vec2(s); p.y+=(1.-1./s)*.40+ (s<1.?0.:0.); p+=uLook*.006; float px=.0011/s;
  float gy=.300+.012*sin(p.x*5.)+.006*sin(p.x*17.+1.);
  // sky
  float t=clamp((p.y-.28)/.72,0.,1.); vec3 col=mix(vec3(.030,.070,.200),vec3(.0045,.0105,.050),pow(t,.75)); vec2 mo=vec2(-.222-.30*clamp(uAspect-.62,0.,1.2),.738); float md=length(p-mo); col+=vec3(.10,.15,.28)*exp(-md*6.5)*.42; float cl=smoothstep(.42,.86,fbm(p*vec2(2.6,6.)+vec2(uT*.006,0.))); col=mix(col,col*1.35+vec3(.012,.02,.05),cl*.7);
  col+=vec3(3.6,3.8,3.6)*smoothstep(.0255,.0238,md)*(.72+.36*fbm(p*62.+4.));
  for(int k=0;k<2;k++){ float sc=k==0?58.:97.; vec2 g=p*sc,i=floor(g); float r=h2(i+float(k)*31.); if(r>.90){ vec2 f=fract(g)-.5-.6*(vec2(h2(i+3.),h2(i+5.))-.5); float b=smoothstep(.16,.0,length(f))*(r-.90)*10.; col+=vec3(.75,.85,1.)*b*b*3.2*(.7+.3*sin(uT*(1.+3.*r)+r*90.))*smoothstep(.36,.6,p.y)*(1.-cl*.8); } }
  // far hills and woods
  float hl=.395+.05*fbm(vec2(p.x*2.1+3.,1.)); col=mix(col,mix(vec3(.030,.055,.13),vec3(.055,.09,.19),smoothstep(hl-.09,hl,p.y)),fill(p.y-hl,px*2.));
  float wd=.352+.052*n2(vec2(p.x*26.,2.))*(.6+.4*n2(vec2(p.x*7.,5.)))+.022*n2(vec2(p.x*90.,8.)); col=mix(col,vec3(.010,.020,.052),fill(p.y-wd,px*2.));
  // ground: blue snow with warm pools in front of the windows
  float gm=fill(p.y-gy,px*2.); float dep=clamp((gy-p.y)/.30,0.,1.); vec3 snow=mix(vec3(.075,.125,.285),vec3(.135,.205,.40),fbm(vec2(p.x*5.,p.y*22.))*.9)*mix(1.,.62,dep); snow+=vec3(.05,.07,.12)*smoothstep(.62,.72,n2(p*vec2(180.,420.)))*.35;
  float pool=0.; for(int i=0;i<5;i++){ float x=-.20+.10*float(i); float dd=(gy-p.y); pool+=exp(-pow((p.x-x-dd*(x)*1.4)/(.030+dd*.38),2.))*exp(-dd*9.)*(i==2?.8:1.); } snow+=WARM*pool*.55*uLit*vec3(1.,.86,.66);
  float pw=.026+(gy-p.y)*.42; float path=smoothstep(pw,pw*.72,abs(p.x-.0+(gy-p.y)*.12*sin((gy-p.y)*9.))); snow=mix(snow,snow*vec3(.66,.68,.74),path*.55);
  col=mix(col,snow,gm);
  // the house
  vec2 hc=vec2(0.,.300); float W=.262,H=.225; float b0=hc.y+.010, b1=b0+H;
  float smo=0.; { vec2 q=p-vec2(.172,b1+.150); float y=q.y; float dx=.028*sin(y*13.-uT*.7)+y*.30; smo=smoothstep(.030+y*.16,0.,abs(q.x-dx))*smoothstep(-.01,.03,y)*smoothstep(.42,.05,y)*(.35+.65*fbm(vec2(q.x*16.,y*9.-uT*.45))); } col=mix(col,vec3(.10,.13,.22),smo*.62);
  for(int k=0;k<2;k++){ float cx=k==0?-.180:.172; float d=box(p,vec2(cx,b1+.085),vec2(.0215,.060)); vec3 bc=vec3(.060,.022,.024)*(.8+.4*n2(p*vec2(120.,300.))); col=mix(col,bc,fill(d,px)); col=mix(col,vec3(.42,.52,.74)*.72,fill(box(p,vec2(cx,b1+.148),vec2(.026,.0062))-.002,px)); }
  { float ry=(p.y-b1)/.098; float rw=mix(W+.020,W-.078,clamp(ry,0.,1.)); float d=max(abs(p.x)-rw,max(b1-p.y,p.y-b1-.098)); vec3 rc=mix(vec3(.20,.285,.50),vec3(.30,.40,.63),fbm(p*vec2(14.,34.)))*(.70+.30*ry); rc*=.86+.14*smoothstep(.3,.6,n2(vec2(p.x*60.,p.y*8.))); col=mix(col,rc,fill(d,px)); }
  { float d=box(p,vec2(0.,b0+H*.5),vec2(W,H*.5)); vec2 q=p*vec2(105.,260.); float j=floor(q.y); q.x+=mod(j,2.)*.5; vec2 f=fract(q); float mort=step(.055,f.x)*step(.13,f.y); vec3 br=mix(vec3(.062,.015,.016),vec3(.112,.027,.022),h2(vec2(floor(q.x),j))); br=mix(vec3(.060,.046,.050),br,mort); br*=.62+.25*smoothstep(.2,-.3,p.x)+.10*fbm(p*20.);
    br+=br*WARM*11.*uLit*(exp(-pow(length((p-vec2(0.,b0+.085))*vec2(1.,.8))/.066,2.))); col=mix(col,br,fill(d,px)); }
  col=mix(col,vec3(.30,.34,.44)*.66,fill(box(p,vec2(0.,b1-.004),vec2(W+.014,.0070)),px)); col=mix(col,vec3(.36,.46,.70)*.80,fill(box(p,vec2(0.,b1+.0065),vec2(W+.017,.0045))-.0015,px));
  // icicle lights along the eaves
  { float u=(p.x+W+.012)/.0112; float i=floor(u); if(abs(p.x)<W+.012){ float dy=.0042*h1(i+4.); vec2 q=vec2((fract(u)-.5)*.0112,p.y-(b1-.0155-dy)); col+=vec3(17.,10.4,4.4)*smoothstep(.00215,.0004,length(q))*(.75+.25*sin(uT*1.1+i*2.4))*step(i*.006,uLit*.6); } }
  for(int i=0;i<5;i++) windw(col,p,vec2(-.200+.100*float(i),b0+.163),vec2(.0225,.0360),1.+float(i)*.9,px);
  for(int i=0;i<5;i++) if(i!=2) windw(col,p,vec2(-.200+.100*float(i),b0+.066),vec2(.0225,.0410),5.+float(i)*.62+(i==3?.14:0.),px);
  // door, fanlight, wreath, lanterns
  { vec2 dc=vec2(0.,b0+.052); col=mix(col,vec3(.34,.38,.48)*.72,fill(box(p,dc+vec2(0.,.012),vec2(.0335,.0660)),px)); col=mix(col,vec3(.36,.46,.70)*.8,fill(box(p,dc+vec2(0.,.0815),vec2(.040,.0042))-.002,px)); float fl=length((p-dc-vec2(0.,.047))*vec2(1.,1.25)); col=mix(col,WARM*4.6*uLit+.01,fill(fl-.0215,px)*step(dc.y+.047,p.y)*(1.-.75*smoothstep(px*2.,px*.6,abs(fract(atan(p.y-dc.y-.047,p.x)/3.14159*5.)-.5)*.0085)));
    vec3 dcx=vec3(.33,.020,.020)*(.45+1.1*uLit); float pn=min(abs(abs(p.x)-.0105),1.); dcx*=.72+.28*smoothstep(.0,.0035,min(box(p,dc+vec2(-.0105,-.020),vec2(.0072,.016)),box(p,dc+vec2(.0105,-.020),vec2(.0072,.016)))+.0035)+0.*pn; col=mix(col,dcx,fill(box(p,dc-vec2(0.,.0035),vec2(.0225,.0485)),px));
    vec2 w=p-dc-vec2(0.,.016); float r=length(w); col=mix(col,vec3(.018,.085,.030)*(1.+uLit),fill(abs(r-.0115)-.0042-.0012*n2(p*900.),px)); col+=vec3(5.,3.1,1.3)*uLit*smoothstep(.0016,.0003,abs(r-.0115))*step(.55,fract(atan(w.y,w.x)*3.2)); col=mix(col,vec3(.62,.03,.03)*(.5+uLit),fill(length((w+vec2(0.,.0135))*vec2(1.,1.4))-.0042,px));
    for(int k=-1;k<=1;k+=2){ vec2 l=p-vec2(float(k)*.0455,b0+.080); col+=vec3(30.,17.,6.5)*uLit*smoothstep(.0052,.0018,length(l*vec2(1.,.72))); col+=WARM*uLit*.30*exp(-dot(l,l)*900.); }
    col=mix(col,vec3(.26,.33,.52)*(.7+.9*uLit*WARM),fill(box(p,vec2(0.,b0-.004),vec2(.046,.0060)),px)); }
  // trees, with coloured lights
  pine(col,p,vec2(-.318,.272),.33,3.,px,.0); pine(col,p,vec2(.325,.262),.40,9.,px,1.*uLit); pine(col,p,vec2(-.262,.262),.175,21.,px,1.*uLit); pine(col,p,vec2(.46,.258),.30,5.,px,0.); pine(col,p,vec2(-.47,.250),.42,14.,px,0.);
  // lamp post
  { vec2 b=vec2(.168,.196); float d=seg(p,b,b+vec2(0.,.150))-.0021; col=mix(col,vec3(.012,.016,.028),fill(d,px)); vec2 l=p-b-vec2(0.,.165); col=mix(col,vec3(.012,.016,.028),fill(box(l,vec2(0.),vec2(.0100,.0150)),px)); col+=vec3(44.,26.,10.)*uLit*smoothstep(.0085,.0060,length(l*vec2(1.,.68))); col=mix(col,vec3(.40,.50,.74)*.8,fill(box(l,vec2(0.,.0175),vec2(.0115,.0035))-.0015,px)); col+=WARM*uLit*.16*exp(-dot(l,l)*160.); col+=WARM*uLit*.40*gm*exp(-pow((p.x-b.x)/.10,2.)-pow((p.y-b.y+.005)/.035,2.)); }
  // falling snow, near flakes out of focus
  for(int k=0;k<5;k++){ float z=float(k); float sc=mix(30.,5.2,z/4.); vec2 g=p*sc; g.y+=uT*(.55+.16*z); g.x+=.35*sin(uT*.35+z*2.)+uT*.10; vec2 i=floor(g); float r=h2(i+z*19.); vec2 f=fract(g)-.5-.55*(vec2(h2(i+1.),h2(i+2.))-.5)-vec2(.10*sin(uT*.9+r*40.),0.); float rad=mix(.055,.105,z/4.)*(.6+.8*r); float a=smoothstep(rad,rad*mix(.2,.62,z/4.),length(f))*step(.52,r); vec3 fc=mix(vec3(.30,.40,.66),vec3(.95,.70,.44),clamp(uLit*exp(-dot(p-vec2(.0,.38),p-vec2(.0,.38))*9.),0.,1.)*.75); col+=fc*a*mix(.55,.26,z/4.); }
  o=vec4(max(col,0.)*1.55,1.);
}`;
