// The hero is one painting with depth. The name is painted onto the sky behind the cactuses, clouds drift past the moon,
// light falls through the hammock, and on scroll the whole canvas melts into the next one.
{
  const sec = document.getElementById('melt');
  const stick = sec.querySelector('.melt-stick'), cv = stick.querySelector('canvas');
  const cA = sec.querySelector('.mc.a'), cB = sec.querySelector('.mc.b');
  let p = 0;
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function progress() {
    const r = sec.getBoundingClientRect(), span = r.height - innerHeight;
    p = Math.min(1, Math.max(0, -r.top / span));
    const a = 1 - ease(0.08, 0.32, p), b = ease(0.62, 0.86, p);
    stick.style.setProperty('--a', a.toFixed(3)); stick.style.setProperty('--b', b.toFixed(3));
    cB.classList.toggle('on', b > 0.5); cA.style.pointerEvents = a > 0.5 ? '' : 'none';
    cA.inert = a < .05; cB.inert = b < .05;
  }
  addEventListener('scroll', progress, { passive: true }); addEventListener('resize', progress); progress();

  const gl = !SI.reduced && cv.getContext('webgl', { antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (gl) {
    const VS = 'attribute vec2 q;varying vec2 v;void main(){v=q*.5+.5;v.y=1.-v.y;gl_Position=vec4(q,0.,1.);}';
    const FS = `precision highp float;varying vec2 v;
uniform sampler2D A,B,D,X;uniform vec2 R,SA,SB,M;uniform float T,P,MV,Q;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.03+3.1)*.3+n(p*4.1+7.7)*.15;}
vec2 cov(vec2 u,vec2 s,float fx){float r=R.x/R.y,ir=s.x/s.y;vec2 k=r>ir?vec2(1.,ir/r):vec2(r/ir,1.);float hw=k.x*.5;float c=r>ir?.5:clamp(fx,hw,1.-hw);float z=fx<.55?1.:(r<.8?1.:.955);float px=r<.8&&fx>.55?clamp(.505,hw,1.-hw):c;return (u-.5)*k*z+vec2(px,.5);}
vec3 tx(sampler2D s,vec2 u){return texture2D(s,clamp(u,0.,1.)).rgb;}
void main(){
 vec2 u=v;float asp=R.x/R.y;
 vec2 d=(u-M)*vec2(asp,1.);float dl=length(d);
 u+=d/(dl+1e-4)*sin(dl*46.-T*5.)*exp(-dl*7.)*.007*MV;
 float w=.0032+P*P*.045;
 vec2 wv=vec2(fb(u*3.+vec2(T*.05,0.))-.5,fb(u*3.+vec2(5.2,T*.04))-.5);
 float col=fb(vec2(u.x*7.,1.3));
 float drip=pow(n(vec2(u.x*38.,2.)),3.)*.55+pow(n(vec2(u.x*13.,9.)),2.)*.35;
 float front=P*1.55-.25+drip*P*.6-(col-.5)*.18;
 float slide=max(0.,P-.05)*(.25+drip*.9+col*.25)*.9;
 vec2 ua=u+wv*w-vec2(0.,slide);
 // depth: near things move more than the sky
 vec2 par=((M-.5)*vec2(-.085,-.040)+vec2(sin(T*.23)*.003,cos(T*.19)*.0018)+vec2(0.,P*.05))*(1.-P);
 vec2 ia=cov(ua,SA,.6);
 float z=texture2D(D,clamp(ia,0.,1.)).g;ia+=par*(z-.3);z=texture2D(D,clamp(ia,0.,1.)).g;
 vec2 ib=cov(ua,SA,.6)+par*(z-.3);
 vec3 dm=tx(D,ib);float fg=smoothstep(.35,.65,dm.r);
 vec3 a=tx(A,ib);
 vec2 mc=vec2(.6,.4),mv=(ib-mc)*vec2(SA.x/SA.y,1.);float md=length(mv);
 float sky=(1.-fg)*(1.-smoothstep(.655,.69,ib.y));
 // the name, painted on the sky and sagging a little at the foot of each letter
 vec2 xu=ua+par*-.22+wv*.012*min(1.,asp);xu.y-=pow(n(vec2(ua.x*46.*min(1.,asp),4.)),3.)*.022*min(1.,asp);
 float xt=texture2D(X,clamp(xu,0.,1.)).r;
 vec3 a2=tx(A,ib+vec2(.0016,.0022));float rel=clamp(dot(a-a2,vec3(.6)),-.07,.07);
 vec2 cell=floor(ib*vec2(150.,64.)+vec2(h(vec2(floor(ib.y*64.),2.))*9.,0.));
 float dab=h(cell);
 float ink=xt*sky*smoothstep(0.,.34,xt+dab*.18-.05);
 vec3 inkc=mix(vec3(.93,.86,.74),vec3(1.,.90,.72),exp(-md*2.6))*(.92+dab*.045)+rel*2.6;
 a=mix(a,inkc,ink*(.80+.10*exp(-md*3.)));
 // clouds, dragged on with a dry brush
 vec2 cu=ib;float br=n(vec2(ib.x*16.,ib.y*430.))*.6+n(vec2(ib.x*44.,ib.y*760.))*.4;
 float cl=fb(vec2(cu.x*3.1-T*.014,cu.y*12.))*.65+fb(vec2(cu.x*7.-T*.022,cu.y*22.+4.))*.35;
 float ca=smoothstep(.55,.67,cl+(br-.5)*.16)*smoothstep(.02,.16,ib.y)*sky*(.35+.65*smoothstep(.62,.42,ib.y));
 vec3 cc=mix(vec3(.085,.062,.075),vec3(.62,.29,.15),exp(-md*3.4)*.8)*(.78+br*.5)+rel*1.4;
 a=mix(a,cc,ca*.62);
 // light through the hammock
 if(Q>.5){vec2 st=(mc-ib)/14.;vec2 q=ib+st*h(u*R+T)*.9;float L=0.;for(int i=0;i<14;i++){L+=1.-texture2D(D,clamp(q,0.,1.)).r;q+=st;}L/=14.;
  float an=atan(mv.y,mv.x);float sh=.25+1.15*smoothstep(.30,.72,n(vec2(an*15.,T*.10)));
  float below=smoothstep(-.12,.5,mv.y);
  float ray=pow(L,2.6)*exp(-md*1.55)*sh*below*(1.-dm.b*.8);
  a+=vec3(1.,.56,.27)*ray*.95;a+=vec3(1.,.5,.22)*exp(-md*3.2)*.045;}
 vec2 ub=u+wv*w*.6*(1.-P);
 vec3 b=tx(B,cov(ub,SB,.5));
 float m=smoothstep(front+.012,front-.012,u.y);
 float e=u.y-front;float lip=smoothstep(0.,.01,e)*smoothstep(.06,.012,e);
 vec3 c=mix(a,b,m);
 c=mix(c,c*.5,lip*.75*step(.01,P));
 c+=vec3(.9,.8,.7)*smoothstep(.012,.0,abs(e-.004))*.18*step(.01,P);
 c+=h(u*R+T)*.045-.0225;
 gl_FragColor=vec4(c,1.);
}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw gl.getProgramInfoLog(pr);
      gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const q = gl.getAttribLocation(pr, 'q'); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
      const U = {}; ['A', 'B', 'D', 'X', 'R', 'SA', 'SB', 'M', 'T', 'P', 'MV', 'Q'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
      const texs = {};
      function put(unit, img) {
        const t = texs[unit] || (texs[unit] = gl.createTexture()); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
      }
      const load = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
      // the name as a mask: sized to the viewport, so it frames the moon on any screen
      const tc = document.createElement('canvas');
      function name() {
        const w = stick.clientWidth, H = stick.clientHeight, s = Math.min(1, 1600 / w); tc.width = Math.round(w * s); tc.height = Math.round(H * s);
        const g = tc.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, tc.width, tc.height); g.scale(s, s);
        const flat = H <= 500 && w > H * 1.3; // a phone on its side: a smaller name, high in the sky, clear of the words below
        let f = 200; g.font = `400 ${f}px "Faculty Glyphic"`; const m = g.measureText('Ataraxa').width; f = Math.min(f * (w * (w < H ? .93 : .84)) / m, H * (flat ? .27 : .5)); g.font = `400 ${f}px "Faculty Glyphic"`;
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Ataraxa', w * (w < H || flat ? .5 : .455), flat ? 64 + f * .72 : H * (w < H ? .165 : w < H * 1.45 ? .205 : .29) + f * .36); put(3, tc);
      }
      const fbA = stick.querySelector('.fb.a'), fbB = stick.querySelector('.fb.b');
      Promise.all([load(fbA.currentSrc || fbA.src), load(fbB.currentSrc || fbB.src), load('assets/art/hero_depth.png'), document.fonts ? document.fonts.load('400 80px "Faculty Glyphic"', 'Ataraxa') : 0]).then(([ia, ib, id]) => {
        put(0, ia); put(1, ib); put(2, id);
        gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1); gl.uniform1i(U.D, 2); gl.uniform1i(U.X, 3);
        gl.uniform2f(U.SA, ia.naturalWidth, ia.naturalHeight); gl.uniform2f(U.SB, ib.naturalWidth, ib.naturalHeight);
        let W = 0, H = 0, mx = .5, my = .5, sx = .5, sy = .5, mv = 0, mvT = 0, vis = true, q = 1, cap = 1.5;
        const fit = () => { const dpr = Math.min(devicePixelRatio || 1, cap); W = Math.round(stick.clientWidth * dpr); H = Math.round(stick.clientHeight * dpr); if (!W || !H) return; cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); name(); };
        new ResizeObserver(fit).observe(stick); fit(); sec.classList.add('gl');
        stick.addEventListener('pointermove', e => { const r = stick.getBoundingClientRect(); sx = (e.clientX - r.left) / r.width; sy = (e.clientY - r.top) / r.height; mvT = 1; });
        stick.addEventListener('pointerleave', () => { mvT = 0; sx = sy = .5; });
        new IntersectionObserver(es => { vis = es[0].isIntersecting; }).observe(sec);
        cv.addEventListener('webglcontextlost', e => { e.preventDefault(); vis = false; sec.classList.remove('gl'); });
        const t0 = performance.now(); let last = t0, slow = 0, seen = 0;
        function draw(now) {
          mx += (sx - mx) * .06; my += (sy - my) * .06; mv += (mvT - mv) * .05; mvT *= .985;
          gl.uniform2f(U.R, W, H); gl.uniform2f(U.M, mx, my); gl.uniform1f(U.MV, mv); gl.uniform1f(U.Q, q);
          gl.uniform1f(U.T, (now - t0) / 1000 % 3600); gl.uniform1f(U.P, p); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        (function loop(now) {
          requestAnimationFrame(loop); if (!vis || document.hidden || gl.isContextLost()) { last = now; return; }
          // step quality down on slow machines: resolution first, then the light shafts
          const dt = now - last; last = now; if (dt < 400) { seen++; if (dt > 30) slow++; if (seen > 50) { if (slow > 30) { if (cap > 1) { cap = 1; fit(); } else if (q) q = 0; else if (cap > .7) { cap = .7; fit(); } } seen = slow = 0; } }
          draw(now);
        })(t0);
      }).catch(e => console.warn('hero textures', e));
    } catch (e) { console.warn('hero effects off', e); }
  }
}
