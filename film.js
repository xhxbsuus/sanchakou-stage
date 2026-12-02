export function createFilm(canvas, video, layer, reducedMotion) {
  const gl = canvas.getContext('webgl', {
    alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true,
  });
  if (!gl) return { load() {}, replay() {}, resume() {}, source: () => null };

  function makeShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, makeShader(gl.VERTEX_SHADER, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = position * vec2(.5, -.5) + .5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `));
  gl.attachShader(program, makeShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D frame;
    void main() {
      vec3 c = texture2D(frame, uv).rgb;
      float excess = c.g - max(c.r, c.b);
      float key = smoothstep(.045, .22, excess);
      float spill = smoothstep(.014, .19, excess);
      c.g -= max(0.0, excess) * spill;
      gl_FragColor = vec4(c, 1.0 - key);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  gl.useProgram(program);

  const geometry = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  let frameId = 0;
  let lastFrameTime = -1;
  let activeKey, from=0, until=Infinity, runOnLoad=true;
  function draw() {
    if (video.readyState < 2 || !video.videoWidth || gl.isContextLost()) return;
    if (video.currentTime === lastFrameTime) return;
    lastFrameTime = video.currentTime;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    layer.classList.add('has-film');
  }
  function animate() {
    draw();
    if(video.currentTime>=until)video.pause();
    frameId = video.paused || video.ended ? 0 : requestAnimationFrame(animate);
  }
  function start() {
    if (!frameId) frameId = requestAnimationFrame(animate);
  }
  video.addEventListener('loadeddata', () => {
    if (from>0)video.currentTime=from;
    draw();
    if (runOnLoad && !reducedMotion.matches) video.play().catch(() => {});
  });
  video.addEventListener('playing', start);
  video.addEventListener('seeked', draw);
  video.addEventListener('ended', draw);
  video.addEventListener('error', () => layer.classList.remove('has-film'));
  canvas.addEventListener('webglcontextlost', () => layer.classList.remove('has-film'));

  return {
    load(key, start=0, end=Infinity, autoplay=true) {
      video.pause();runOnLoad=autoplay;
      from=start;until=end;
      if (activeKey===key && video.readyState>=2) {
        video.currentTime=start;
        if (runOnLoad && !reducedMotion.matches) video.play().catch(()=>{});
        return;
      }
      activeKey = key;
      lastFrameTime = -1;
      layer.classList.remove('has-film');
      video.src = 'assets/' + key + '.mp4';
      video.load();
    },
    resume() {runOnLoad=true;if(!reducedMotion.matches && video.readyState>=2)video.play().catch(()=>{});},
    replay() {
      if (video.readyState < 2) return;
      video.currentTime = from;
      video.play().catch(() => {});
    },
    source: () => layer.classList.contains('has-film') ? canvas : null,
  };
}
