import { useEffect, useRef } from "react";
import { Rotate3d } from "lucide-react";

const fragment = `
precision highp float;
uniform vec2 size;
uniform vec3 orbit;
uniform sampler2D atlas, belt;
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.24*vec2(size.x/size.y,1.);
  float sn=sin(orbit.x),cs=cos(orbit.x);
  p=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y);
  float zz=1.-dot(p,p),z=sqrt(max(0.,zz)),hit=step(0.,zz);
  float tilt=orbit.y,c=sqrt(1.-tilt*tilt);
  vec3 n=vec3(p,z),light=vec3(-.55,.72,.42);
  float lat=clamp(p.y*c+z*tilt,-1.,1.);
  vec2 uv=vec2(fract(atan(p.x,z*c-p.y*tilt)/6.283185+.5+orbit.z),.5-asin(lat)/3.14159);
  float k=-lat/(c*light.y+tilt*light.z),sr=length(n+k*light);
  float lit=.29+.82*pow(max(dot(n,light),0.),.65);
  if(k>0. && sr>1.2 && sr<1.81)lit*=.81;
  vec3 surface=texture2D(atlas,uv).rgb*lit+pow(1.-z,4.)*.10*vec3(.66,.62,1.);
  float rz=-p.y*c/tilt,r=length(vec2(p.x,p.y/tilt));
  vec4 ring=texture2D(belt,vec2(clamp((r-1.2)/.61,0.,1.),.5));
  ring.a*=step(1.2,r)*step(r,1.81)*max(1.-hit,step(z,rz));
  vec3 place=vec3(p,rz); float along=-dot(place,light);
  if(along>0. && dot(place,place)-along*along<1.)ring.rgb*=.46;
  float a=ring.a+(1.-ring.a)*hit;
  gl_FragColor=vec4((ring.rgb*ring.a+surface*(1.-ring.a)*hit)/max(a,.0001),a);
}`;
export function Planet({ reduced = false }: { reduced?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      powerPreference: "low-power",
    });
    if (!gl) return;
    const shaders: WebGLShader[] = [];
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      shaders.push(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(
      program,
      compile(
        gl.VERTEX_SHADER,
        "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}",
      ),
    );
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(program, "size"),
      orbit = gl.getUniformLocation(program, "orbit");
    let alive = true,
      ready = 0,
      angle = 0.32,
      tilt = 0.3,
      spin = 0,
      px = 0,
      py = 0,
      drag = false;
    function draw() {
      if (ready !== 2 || !alive || !gl) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.max(1, Math.round(el.clientWidth * ratio));
      el.height = Math.max(1, Math.round(el.clientHeight * ratio));
      gl.viewport(0, 0, el.width, el.height);
      gl.uniform2f(size, el.width, el.height);
      gl.uniform3f(orbit, angle, tilt, spin);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      el.classList.add("rendered");
    }
    const textures = ["/atmosphere.webp", "/rings.png"].map((src, i) => {
      const texture = gl.createTexture();
      const img = new Image();
      img.onload = () => {
        if (!alive) return;
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE);
        for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(gl.TEXTURE_2D, param, gl.LINEAR);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          img,
        );
        gl.uniform1i(gl.getUniformLocation(program, i ? "belt" : "atlas"), i);
        ready++;
        draw();
      };
      img.src = src;
      return texture;
    });
    const resize = new ResizeObserver(draw);
    resize.observe(el);
    const down = (e: PointerEvent) => {
      if (ready === 2) {
        drag = true;
        px = e.clientX;
        py = e.clientY;
        el.setPointerCapture(e.pointerId);
      }
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      angle = Math.max(-0.55, Math.min(0.95, angle + (e.clientX - px) * 0.004));
      tilt = Math.max(0.11, Math.min(0.85, tilt + (e.clientY - py) * 0.006));
      spin += (e.clientX - px) * 0.0015;
      px = e.clientX;
      py = e.clientY;
      draw();
    };
    const up = () => {
      drag = false;
    };
    const key = (e: KeyboardEvent) => {
      if (
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(
          e.key,
        )
      )
        return;
      e.preventDefault();
      if (e.key === "Home") {
        angle = 0.32;
        tilt = 0.3;
        spin = 0;
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        angle += e.key === "ArrowRight" ? 0.08 : -0.08;
        spin += 0.03;
      } else
        tilt = Math.max(
          0.11,
          Math.min(0.85, tilt + (e.key === "ArrowUp" ? -0.06 : 0.06)),
        );
      draw();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      el.classList.remove("rendered");
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", up);
    el.addEventListener("keydown", key);
    el.addEventListener("webglcontextlost", lost);
    return () => {
      alive = false;
      resize.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("lostpointercapture", up);
      el.removeEventListener("keydown", key);
      el.removeEventListener("webglcontextlost", lost);
      textures.forEach((t) => gl.deleteTexture(t));
      shaders.forEach((s) => gl.deleteShader(s));
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
    };
  }, []);
  return (
    <div className={"planet-scene" + (reduced ? " still" : "")}>
      <div className="orbital-path orbit-one" />
      <div className="orbital-path orbit-two" />
      <div className="planet-object">
        <img
          src="/saturn.webp"
          alt="A lavender gas giant with finely banded rings"
        />
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Rotate Saturn by dragging or using the arrow keys. Home resets its position."
        />
      </div>
      <span className="orbit-label">
        <Rotate3d size={13} /> Drag to orbit
      </span>
    </div>
  );
}
