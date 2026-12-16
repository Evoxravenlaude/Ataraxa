// Liquid melt: the hero painting ripples under the cursor, then drips away on scroll to reveal the next painting.
{
  const sec = document.getElementById('melt');
  const stick = sec.querySelector('.melt-stick');
  const cv = stick.querySelector('canvas');
  const cA = sec.querySelector('.mc.a'), cB = sec.querySelector('.mc.b');
  let p = 0;
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function progress() {
    const r = sec.getBoundingClientRect();
    const span = r.height - innerHeight;
    p = Math.min(1, Math.max(0, -r.top / span));
    const a = 1 - ease(0.08, 0.32, p), b = ease(0.62, 0.86, p);
    stick.style.setProperty('--a', a.toFixed(3));
    stick.style.setProperty('--b', b.toFixed(3));
    cB.classList.toggle('on', b > 0.5);
    cA.style.pointerEvents = a > 0.5 ? '' : 'none';
  }
  addEventListener('scroll', progress, { passive: true });
  addEventListener('resize', progress);
  progress();

  const gl = !SI.reduced && cv.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (gl) {
    const VS = 'attribute vec2 q;varying vec2 v;void main(){v=q*.5+.5;v.y=1.-v.y;gl_Position=vec4(q,0.,1.);}';
    const FS = `precision highp float;varying vec2 v;
uniform sampler2D A,B;uniform vec2 R,SA,SB,M;uniform float T,P,MV;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.03+3.1)*.3+n(p*4.1+7.7)*.15;}
vec2 cov(vec2 u,vec2 s,float fx){float r=R.x/R.y,ir=s.x/s.y;vec2 k=r>ir?vec2(1.,ir/r):vec2(r/ir,1.);vec2 c=vec2(r>ir?.5:fx,.5);return (u-.5)*k+c;}
void main(){
 vec2 u=v;float asp=R.x/R.y;
 vec2 d=(u-M)*vec2(asp,1.);float dl=length(d);
 float rip=sin(dl*46.-T*5.)*exp(-dl*7.)*.010*MV;
 u+=d/(dl+1e-4)*rip;
 float w=.0035+P*P*.045;
 vec2 wv=vec2(fb(u*3.+vec2(T*.05,0.))-.5,fb(u*3.+vec2(5.2,T*.04))-.5);
 float col=fb(vec2(u.x*7.,1.3));
 float drip=pow(n(vec2(u.x*38.,2.)),3.)*.55+pow(n(vec2(u.x*13.,9.)),2.)*.35;
 float front=P*1.55-.25+drip*P*.6-(col-.5)*.18;
 float slide=max(0.,P-.05)*(.25+drip*.9+col*.25)*.9;
 vec2 ua=u+wv*w-vec2(0.,slide);
 vec4 a=texture2D(A,clamp(cov(ua,SA,.6),0.,1.));
 vec2 ub=u+wv*w*.6*(1.-P);
 vec4 b=texture2D(B,clamp(cov(ub,SB,.5),0.,1.));
 float m=smoothstep(front+.012,front-.012,u.y);
 float e=u.y-front;float lip=smoothstep(0.,.01,e)*smoothstep(.06,.012,e);
 vec3 c=mix(a.rgb,b.rgb,m);
 c=mix(c,c*.5,lip*.75*step(.01,P));
 c+=vec3(.9,.8,.7)*smoothstep(.012,.0,abs(e-.004))*.18*step(.01,P);
 float g=h(u*R+T)*.035-.0175;
 gl_FragColor=vec4(c+g,1.);
}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const q = gl.getAttribLocation(pr, 'q'); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
      const U = {}; ['A', 'B', 'R', 'SA', 'SB', 'M', 'T', 'P', 'MV'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
      const sizes = {};
      function tex(unit, src, key) {
        return new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => {
            const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            sizes[key] = [im.naturalWidth, im.naturalHeight]; res();
          };
          im.onerror = rej; im.src = src;
        });
      }
      const fbA = stick.querySelector('.fb.a'), fbB = stick.querySelector('.fb.b');
      Promise.all([tex(0, fbA.currentSrc || fbA.src, 'A'), tex(1, fbB.currentSrc || fbB.src, 'B')]).then(() => {
        gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1);
        gl.uniform2fv(U.SA, sizes.A); gl.uniform2fv(U.SB, sizes.B);
        sec.classList.add('gl');
        let W = 0, H = 0, mx = .5, my = .5, tx = .5, ty = .5, mv = 0, mvT = 0, vis = true;
        const fit = () => { const dpr = Math.min(devicePixelRatio || 1, 1.5); W = Math.round(stick.clientWidth * dpr); H = Math.round(stick.clientHeight * dpr); cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); };
        const ro = new ResizeObserver(fit); ro.observe(stick); fit();
        stick.addEventListener('pointermove', e => { const r = stick.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width; ty = (e.clientY - r.top) / r.height; mvT = 1; });
        stick.addEventListener('pointerleave', () => { mvT = 0; });
        const io = new IntersectionObserver(es => { vis = es[0].isIntersecting; }); io.observe(sec);
        const t0 = performance.now();
        (function loop(now) {
          requestAnimationFrame(loop);
          if (!vis) return;
          mx += (tx - mx) * .08; my += (ty - my) * .08; mv += (mvT - mv) * .05; mvT *= .985;
          gl.uniform2f(U.R, W, H); gl.uniform2f(U.M, mx, my); gl.uniform1f(U.MV, mv);
          gl.uniform1f(U.T, (now - t0) / 1000); gl.uniform1f(U.P, p);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        })(t0);
      }).catch(e => console.warn('melt textures', e));
    } catch (e) { console.warn('melt off', e); }
  }
}
