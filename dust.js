// Sample the keyed performer so the moving grains carry the actual makeup and textile colours.
export function createDust(canvas, layer) {
  const gl = canvas.getContext('webgl', {alpha:true, premultipliedAlpha:false, antialias:false});
  if (!gl) return null;
  function shader(type, source) {
    const item = gl.createShader(type);
    gl.shaderSource(item, source); gl.compileShader(item);
    if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(item));
    return item;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    precision highp float;
    attribute vec2 origin, destination;
    attribute vec3 oldColor, newColor, seed;
    uniform vec2 viewport;
    uniform float progress, pixelRatio, direction;
    varying vec3 pigment;
    varying float opacity;
    void main(){
      float t=smoothstep(0.,1.,clamp((progress-.12*seed.x)/.88,0.,1.));
      float cloud=sin(t*3.14159);
      vec2 p=mix(origin,destination,t);
      float band=origin.y/viewport.y;
      float curl=sin(band*11.+t*5.+seed.x*2.);
      p.x+=direction*viewport.x*cloud*(.18*curl+.45*(seed.y-.48));
      p.y+=viewport.y*cloud*(.19*(seed.z-.7)+.055*cos(band*16.+t*7.+seed.y*3.));
      gl_Position=vec4(p.x/viewport.x*2.-1.,1.-p.y/viewport.y*2.,0.,1.);
      gl_PointSize=pixelRatio*(1.1+2.1*seed.z)*(1.-.28*cloud);
      pigment=mix(oldColor,newColor,smoothstep(.36,.76,t));
      opacity=smoothstep(.0,.13,progress)*(1.-smoothstep(.82,1.,progress))*(.67+.28*seed.y);
    }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec3 pigment; varying float opacity;
    void main(){float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(pigment,opacity*(1.-smoothstep(.38,1.,r)));}`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const buffers = {};
  for (const [name,size] of Object.entries({origin:2,destination:2,oldColor:3,newColor:3,seed:3})) {
    buffers[name]=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffers[name]);
    const loc=gl.getAttribLocation(program,name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,size,gl.FLOAT,false,0,0);
  }
  const uniform = Object.fromEntries(['viewport','pixelRatio','progress','direction'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const scratch=document.createElement('canvas'), ctx=scratch.getContext('2d',{willReadFrequently:true});
  function sample(source) {
    const w=source.naturalWidth || source.width, h=source.naturalHeight || source.height;
    if (!w || !h) return [];
    const view=canvas.getBoundingClientRect(), box=layer.getBoundingClientRect(), scale=Math.min(box.width/w,box.height/h);
    scratch.height=300; scratch.width=Math.max(1,Math.round(w/h*300)); ctx.drawImage(source,0,0,scratch.width,300);
    const rgba=ctx.getImageData(0,0,scratch.width,300).data, points=[];
    const x0=box.left-view.left+(box.width-scale*w)/2, y0=box.top-view.top+(box.height-scale*h)/2;
    for(let y=0;y<300;y++) for(let x=0;x<scratch.width;x++) {
      const i=4*(y*scratch.width+x);
      if(rgba[i+3]>130 && Math.random()<.72) points.push([x0+x*scale*w/scratch.width,y0+y*scale*h/300,rgba[i]/255,rgba[i+1]/255,rgba[i+2]/255]);
    }
    return points;
  }
  let count=0;
  return {
    prepare(from,to,direction) {
      const a=sample(from), b=sample(to); count=a.length && b.length ? Math.min(24000,Math.max(a.length,b.length)):0;
      if (!count) return;
      const data={origin:[],destination:[],oldColor:[],newColor:[],seed:[]};
      for(let i=0;i<count;i++){
        const p=a[Math.floor(i*a.length/count)], q=b[Math.floor(i*b.length/count)];
        data.origin.push(p[0],p[1]); data.destination.push(q[0],q[1]);
        data.oldColor.push(...p.slice(2)); data.newColor.push(...q.slice(2)); data.seed.push(Math.random(),Math.random(),Math.random());
      }
      for(const name of Object.keys(data)){gl.bindBuffer(gl.ARRAY_BUFFER,buffers[name]);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data[name]),gl.DYNAMIC_DRAW);}
      const dpr=Math.min(window.devicePixelRatio,2);
      canvas.width=Math.round(canvas.clientWidth*dpr); canvas.height=Math.round(canvas.clientHeight*dpr);
      gl.viewport(0,0,canvas.width,canvas.height); gl.uniform2f(uniform.viewport,canvas.clientWidth,canvas.clientHeight);
      gl.uniform1f(uniform.pixelRatio,dpr); gl.uniform1f(uniform.direction,direction);
    },
    draw(t){gl.clear(gl.COLOR_BUFFER_BIT);if(count && t<1){gl.uniform1f(uniform.progress,t);gl.drawArrays(gl.POINTS,0,count);}}
  };
}
