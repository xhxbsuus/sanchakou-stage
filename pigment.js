// Each vertex follows a point on the current video frame. Its colour and visibility
// come from the actor's makeup and cloth, including as the performer turns.
export function makePigment(canvas, video, poster, layer, reducedMotion) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true});
  if(!gl)return null;
  function shader(type,code){
    const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  if(gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)<1)return null;
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`
    precision highp float;
    attribute vec2 uv;
    uniform sampler2D source;
    uniform vec2 fit;
    uniform float clock, dotScale, keyed;
    varying vec4 pigment;
    float hash(vec2 v){return fract(sin(dot(v,vec2(13.17,71.97)))*4375.15);}
    void main(){
      vec4 c=texture2D(source,uv);
      float excess=c.g-max(c.b,c.r);
      float alpha=mix(c.a,1.-smoothstep(.045,.22,excess),keyed);
      c.g-=max(0.,excess)*smoothstep(.014,.19,excess)*keyed;
      float seed=hash(uv), fringe=pow(seed,4.);
      float wave=sin(clock*1.1+uv.y*18.+uv.x*7.);
      vec2 drift=vec2(.045*wave+.06*(hash(uv.yx)-.45),.022*cos(clock+uv.y*21.));
      vec2 pos=(uv+drift*fringe-.5)*vec2(2.,-2.)*fit;
      gl_Position=vec4(pos,0.,1.);gl_PointSize=max(1.,dotScale*(.66+seed*.83));
      pigment=vec4(c.rgb*(1.02+.24*seed),alpha*(.83-.2*fringe));
    }`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
    precision mediump float;varying vec4 pigment;
    void main(){float a=pigment.a*(1.-smoothstep(.2,1.,length(gl_PointCoord-.5)*2.));gl_FragColor=vec4(pigment.rgb*a,a);}
  `));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const cols=210,rows=370,points=new Float32Array(cols*rows*2);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const i=(y*cols+x)*2;points[i]=(x+Math.random())/cols;points[i+1]=(y+Math.random())/rows;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,points,gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'uv');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  const u=Object.fromEntries(['fit','clock','dotScale','keyed'].map(k=>[k,gl.getUniformLocation(program,k)]));
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
  let raf=0,active=false,last=-Infinity;
  function draw(now){
    if(!active)return;
    raf=requestAnimationFrame(draw);
    if(document.hidden || layer.closest('#stage').querySelector('#scene-screen:not([hidden])') || now-last<32)return;
    const live=layer.classList.contains('has-film')&&video.readyState>=2;
    const src=live?video:poster,w=live?video.videoWidth:poster.naturalWidth,h=live?video.videoHeight:poster.naturalHeight;
    if(!w||!h)return;
    last=now;
    const ratio=Math.min(devicePixelRatio,1.5),cw=Math.round(canvas.clientWidth*ratio),ch=Math.round(canvas.clientHeight*ratio);
    if(!cw||!ch)return;
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;gl.viewport(0,0,cw,ch);}
    const scale=Math.min(cw/w,ch/h);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
    gl.uniform2f(u.fit,w*scale/cw,h*scale/ch);gl.uniform1f(u.clock,reducedMotion.matches?0:now/1000);
    gl.uniform1f(u.dotScale,Math.max(1.4,h*scale/rows*1.85));gl.uniform1f(u.keyed,live?1:0);
    gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.POINTS,0,cols*rows);
  }
  return enabled=>{active=enabled;cancelAnimationFrame(raf);layer.classList.toggle('as-pigment',enabled);if(enabled)raf=requestAnimationFrame(draw);};
}
