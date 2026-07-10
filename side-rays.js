(function () {
  "use strict";

  const container = document.getElementById("sideRaysBg");
  if (!container) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas");
  container.append(canvas);

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) return;

  const vertexSource = `
    attribute vec2 position;
    void main() {
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const fragmentSource = `
    precision highp float;

    uniform float iTime;
    uniform vec2 iResolution;
    uniform float iSpeed;
    uniform vec3 iRayColor1;
    uniform vec3 iRayColor2;
    uniform float iIntensity;
    uniform float iSpread;
    uniform float iFlipX;
    uniform float iFlipY;
    uniform float iTilt;
    uniform float iSaturation;
    uniform float iBlend;
    uniform float iFalloff;
    uniform float iOpacity;

    float rayStrength(vec2 raySource, vec2 rayRefDirection, vec2 coord, float seedA, float seedB, float speed) {
      vec2 sourceToCoord = coord - raySource;
      float cosAngle = dot(normalize(sourceToCoord), rayRefDirection);
      return clamp(
        (0.45 + 0.15 * sin(cosAngle * seedA + iTime * speed)) +
        (0.3 + 0.2 * cos(-cosAngle * seedB + iTime * speed)),
        0.0,
        1.0
      ) * clamp((iResolution.x - length(sourceToCoord)) / iResolution.x, 0.5, 1.0);
    }

    void main() {
      vec2 fragCoord = gl_FragCoord.xy;
      if (iFlipX > 0.5) fragCoord.x = iResolution.x - fragCoord.x;
      if (iFlipY > 0.5) fragCoord.y = iResolution.y - fragCoord.y;

      vec2 coord = vec2(fragCoord.x, iResolution.y - fragCoord.y);
      vec2 rayPos = vec2(iResolution.x * 1.1, -0.5 * iResolution.y);

      float tiltRad = iTilt * 3.14159265 / 180.0;
      float cs = cos(tiltRad);
      float sn = sin(tiltRad);
      vec2 rel = coord - rayPos;
      vec2 tiltedCoord = vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs) + rayPos;

      float halfSpread = iSpread * 0.275;
      vec2 rayRefDir1 = normalize(vec2(cos(0.785398 + halfSpread), sin(0.785398 + halfSpread)));
      vec2 rayRefDir2 = normalize(vec2(cos(0.785398 - halfSpread), sin(0.785398 - halfSpread)));

      vec4 rays1 = vec4(iRayColor1, 1.0) * rayStrength(
        rayPos, rayRefDir1, tiltedCoord, 36.2214, 21.11349, iSpeed
      );
      vec4 rays2 = vec4(iRayColor2, 1.0) * rayStrength(
        rayPos, rayRefDir2, tiltedCoord, 22.3991, 18.0234, iSpeed * 0.2
      );

      vec4 color = rays1 * (1.0 - iBlend) * 0.9 + rays2 * iBlend * 0.9;
      float distanceToLight = length(
        fragCoord.xy - vec2(rayPos.x, iResolution.y - rayPos.y)
      ) / iResolution.y;
      float brightness = iIntensity * 0.4 / pow(max(distanceToLight, 0.001), iFalloff);
      color.rgb *= brightness;

      float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
      color.rgb = mix(vec3(gray), color.rgb, iSaturation);
      color.a = max(color.r, max(color.g, color.b)) * iOpacity;
      gl_FragColor = color;
    }
  `;

  function hexToRgb(hex) {
    const value = hex.replace("#", "");
    return [
      parseInt(value.slice(0, 2), 16) / 255,
      parseInt(value.slice(2, 4), 16) / 255,
      parseInt(value.slice(4, 6), 16) / 255,
    ];
  }

  function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  const vertexShader = createShader(gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertexShader || !fragmentShader) return;

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    time: gl.getUniformLocation(program, "iTime"),
    resolution: gl.getUniformLocation(program, "iResolution"),
    speed: gl.getUniformLocation(program, "iSpeed"),
    rayColor1: gl.getUniformLocation(program, "iRayColor1"),
    rayColor2: gl.getUniformLocation(program, "iRayColor2"),
    intensity: gl.getUniformLocation(program, "iIntensity"),
    spread: gl.getUniformLocation(program, "iSpread"),
    flipX: gl.getUniformLocation(program, "iFlipX"),
    flipY: gl.getUniformLocation(program, "iFlipY"),
    tilt: gl.getUniformLocation(program, "iTilt"),
    saturation: gl.getUniformLocation(program, "iSaturation"),
    blend: gl.getUniformLocation(program, "iBlend"),
    falloff: gl.getUniformLocation(program, "iFalloff"),
    opacity: gl.getUniformLocation(program, "iOpacity"),
  };

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  gl.uniform1f(uniforms.speed, reduceMotion ? 0 : 2.5);
  gl.uniform3fv(uniforms.rayColor1, hexToRgb("#ff5000"));
  gl.uniform3fv(uniforms.rayColor2, hexToRgb("#f97316"));
  gl.uniform1f(uniforms.intensity, 2.0);
  gl.uniform1f(uniforms.spread, 2.0);
  gl.uniform1f(uniforms.flipX, 0.0);
  gl.uniform1f(uniforms.flipY, 0.0);
  gl.uniform1f(uniforms.tilt, 0.0);
  gl.uniform1f(uniforms.saturation, 1.5);
  gl.uniform1f(uniforms.blend, 0.75);
  gl.uniform1f(uniforms.falloff, 1.6);
  gl.uniform1f(uniforms.opacity, 1.0);

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const width = Math.max(1, Math.floor(container.clientWidth * dpr));
    const height = Math.max(1, Math.floor(container.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.resolution, width, height);
    }
  }

  let animationFrame = null;

  function render(time) {
    resize();
    gl.uniform1f(uniforms.time, time * 0.001);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    animationFrame = requestAnimationFrame(render);
  }

  function updateAnimationState() {
    if (document.hidden) {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = null;
      return;
    }
    if (!animationFrame) animationFrame = requestAnimationFrame(render);
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", updateAnimationState);
  resize();
  if (reduceMotion) {
    render(0);
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = null;
  } else {
    animationFrame = requestAnimationFrame(render);
  }
})();
