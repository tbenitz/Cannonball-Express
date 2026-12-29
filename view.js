import * as T from './vendor/three.module.min.js';
import { makePod, makeStation, makeCockpit } from './machines.js';
import { createLandscape, ground, water, buildingAt } from './landscape.js';
import { makeProp } from './props.js';
import { clamp } from './data.js';
import { floorAt } from './run.js';
const V = T.Vector3,
  pi = Math.PI,
  unitY = new V(0, 1, 0),
  vector = new V(),
  matrix = new T.Object3D();
const dir = (h) => new V(Math.sin(h), 0, -Math.cos(h));
const colors = ['#00d6f6', '#ed354b', '#a8df33', '#763bf1', '#ffe42a', '#dfedf2', '#314c5b'];
const blend = (a, b, s) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * s;
function dispose(group) {
  group.removeFromParent();
  const seen = new Set();
  group.traverse((o) => {
    if (o.userData.sharedProp) return;
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    for (const m of [o.material].flat())
      if (m && !seen.has(m)) {
        seen.add(m);
        m.map?.dispose();
        m.normalMap?.dispose();
        m.roughnessMap?.dispose();
        m.dispose();
      }
  });
}
// Floating point panoramic studio/sky reflection probe with a warm lower hemisphere.
function probe(c) {
  const h = 64 << Math.min(c.reflection, 2),
    w = h * 2,
    data = new Float32Array(w * h * 4);
  const dark = c.weather === 10 || c.world === 11 || c.world === 13;
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const v = i / h,
        u = j / w,
        k = (i * w + j) * 4,
        a = Math.sin(pi * (v - 0.5)),
        m = Math.max(0, a);
      const sky = a > 0,
        l = (dark ? 0.15 : 0.9) * (sky ? 1.2 : 0.44) * (1 - 0.6 * Math.abs(a));
      const sun =
        9 * Math.exp(-900 * ((v - 0.68) ** 2 + (u - 0.42) ** 2)) +
        (v > 0.56 && v < 0.64 && (u * 4) % 1 < 0.13 ? 2 : 0);
      data[k] = l * (sky ? 0.94 - 0.58 * m : 1) + sun;
      data[k + 1] = l * (sky ? 1.09 - 0.42 * m : 0.65) + sun * 0.96;
      data[k + 2] = l * (sky ? 1.32 : 0.45) + sun * 0.91;
      data[k + 3] = 1;
    }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}
function contact() {
  const a = document.createElement('canvas');
  a.width = a.height = 96;
  const g = a.getContext('2d'),
    s = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  s.addColorStop(0, '#000f');
  s.addColorStop(0.5, '#000a');
  s.addColorStop(1, '#0000');
  g.fillStyle = s;
  g.fillRect(0, 0, 96, 96);
  const m = new T.Mesh(
    new T.PlaneGeometry(5, 5),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(a),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  m.rotation.x = -pi / 2;
  return m;
}
class Effects {
  constructor(scene, c) {
    this.c = c;
    this.items = [];
    this.ripples = [];
    this.count = 130 + c.particles * 170;
    const dots = (this.dots = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial({ toneMapped: false }),
      this.count,
    ));
    dots.instanceMatrix.setUsage(T.DynamicDrawUsage);
    dots.frustumCulled = false;
    dots.count = 0;
    scene.add(dots);
    this.scene = scene;
    if ([3, 4, 5, 6, 11].includes(c.weather)) {
      const snow = c.weather >= 5 && c.weather <= 6;
      const geo = new T.BufferGeometry(),
        p = Float32Array.from({ length: (220 + c.particles * 500) * 3 }, () => Math.random() * 70 - 35);
      geo.setAttribute('position', new T.BufferAttribute(p, 3));
      this.snow = snow;
      const rain = (this.rain = new T.Points(
        geo,
        new T.PointsMaterial({
          size: snow ? 0.16 : 0.09,
          transparent: true,
          color: c.weather === 11 ? 0xefae76 : 0xe9f6ff,
          opacity: snow ? 0.8 : 0.55,
          depthWrite: false,
        }),
      ));
      rain.frustumCulled = false;
      scene.add(rain);
    }
  }
  add(p, v, color, r, lifetime, gravity = 9) {
    if (this.items.length >= this.count) this.items.shift();
    this.items.push({ p: p.clone(), v, color: new T.Color(color), r, l: lifetime, life: lifetime, g: gravity });
  }
  burst(k, d) {
    const splash = k === 'splash' || k === 'skip',
      wood = k === 'break',
      metal = d.mat === 'metal' || d.mat === 'concrete',
      snow = d.mat === 'snow';
    const colors = splash
      ? [0x82e1ff, 0xecfeff]
      : wood
        ? metal
          ? [0x445864, 0xb3b6b8]
          : d.mat === 'glass'
            ? [0xc7fbff, 0x88bfe9]
            : [0xde8e42, 0x673627]
        : metal
          ? [0xffdb6b, 0xff5b15]
          : snow
            ? [0xe3f4ff, 0xfafcff]
            : [0xb97e59, 0xf9c087];
    if (splash) {
      const ring = new T.Mesh(
        new T.RingGeometry(0.93, 1, 48),
        new T.MeshBasicMaterial({ color: 0xefffff, transparent: true, depthWrite: false, side: T.DoubleSide }),
      );
      ring.rotation.x = -pi / 2;
      ring.position.copy(d.p);
      ring.position.y = water(d.p.x, d.p.z, 0, this.c) + 0.22;
      ring.life = 1.2;
      this.ripples.push(ring);
      this.scene.add(ring);
    }
    for (let i = 0; i < Math.min(48, 7 + d.speed * 1.2) * (this.c.particles + 0.8) * 0.53; i++) {
      const v = new V(Math.random() - 0.5, Math.random() * 0.98, Math.random() - 0.5).multiplyScalar(
        Math.min(26, d.speed * 0.45 + 4),
      );
      this.add(
        d.p,
        v,
        colors[i % 2],
        (wood ? 0.42 : splash ? 0.14 : 0.088) * (0.4 + Math.random()),
        0.4 + Math.random() * 0.69,
        18,
      );
    }
  }
  tick(dt, b, camera, boost) {
    if (boost || b.v.length() > 97 || (b.grounded && b.v.length() > 10)) {
      for (let i = 0; i <= this.c.particles; i++) {
        const v = b.v
          .clone()
          .multiplyScalar(-0.1)
          .add(new V(Math.random() * 2 - 1, Math.random(), Math.random() - 0.5));
        this.add(b.p, v, boost ? 0x42eaff : b.grounded ? 0xeeb68c : 0xe5f8ff, 0.12, 0.19);
      }
    }
    if (this.rain) {
      const rain = this.rain;
      rain.position.copy(camera.position);
      const a = rain.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        a.setY(i, ((a.getY(i) + 105 - dt * (this.snow ? 5 : 31)) % 70) - 35);
        a.setX(i, ((a.getX(i) + 35 + dt * 7) % 70) - 35);
      }
      a.needsUpdate = true;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life -= dt;
      r.scale.setScalar(1 + (1.2 - r.life) * 14);
      r.material.opacity = r.life * 0.6;
      if (r.life <= 0) {
        dispose(r);
        this.ripples.splice(i, 1);
      }
    }
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const a = this.items[i];
      a.l -= dt;
      if (a.l < 0) {
        this.items.splice(i, 1);
        continue;
      }
      a.p.addScaledVector(a.v, dt);
      a.v.y -= dt * a.g;
      matrix.position.copy(a.p);
      matrix.rotation.set(a.l * 3, i + a.l * 4, i * 9);
      matrix.scale.setScalar(a.r * Math.sqrt(a.l / a.life));
      matrix.updateMatrix();
      this.dots.setMatrixAt(n, matrix.matrix);
      this.dots.setColorAt(n++, a.color);
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    if (n) this.dots.instanceColor.needsUpdate = true;
  }
}
export class View {
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      powerPreference: 'high-performance',
      antialias: true,
      alpha: false,
    });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.camera = new T.PerspectiveCamera(56, 1, 0.09, 2500);
    this.orbit = [0.4, 0.29, 10];
    this.scale = 1;
    this.shake = 0;
    this.postScene = new T.Scene();
    this.postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // Keep the target linear until the final ACES pass. Some integrated GPUs expose
    // a filterable half float target but only support MSAA on 8-bit attachments.
    const gl = this.renderer.getContext();
    this.hdr =
      this.renderer.extensions.has('EXT_color_buffer_float') ||
      this.renderer.extensions.has('EXT_color_buffer_half_float');
    this.sampleCounts = Array.from(
      gl.getInternalformatParameter(gl.RENDERBUFFER, this.hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES) || [],
    );
    const m = (this.post = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        img: { value: null },
        speed: { value: 0 },
        soft: { value: 0 },
        px: { value: new T.Vector2() },
        aa: { value: 0 },
      },
      vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
  varying vec2 v;
  uniform sampler2D img;
  uniform float speed,soft,aa;
  uniform vec2 px;
  float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  void main(){
   vec2 p=v-vec2(.5,.54);
   float radius=dot(p,p);
   vec2 travel=p*speed*radius;
   vec2 footprint=px*(.72+soft*11.*radius);
   vec3 a=texture2D(img,v).rgb;
   vec3 n=texture2D(img,v+travel+vec2(0.,footprint.y)).rgb;
   vec3 e=texture2D(img,v+2.*travel+vec2(footprint.x,0.)).rgb;
   vec3 s=texture2D(img,v+3.*travel-vec2(0.,footprint.y)).rgb;
   vec3 w=texture2D(img,v+4.*travel-vec2(footprint.x,0.)).rgb;
   vec3 around=(n+e+s+w)*.25;
   float edge=abs(lum(a)-lum(around))/max(.14,lum(a)+lum(around));
   float blend=clamp(speed*20.+soft*radius*1.53,0.,.7);
   vec3 c=mix(a,around,max(blend,aa*smoothstep(.12,.55,edge)));
   vec3 glow=min(max(around-vec3(1.15),vec3(0.)),vec3(4.5));
   gl_FragColor=vec4((c+glow*.055)*(1.-.23*radius),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
    }));
    this.postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), m));
  }
  load(run) {
    if (this.scene) {
      this.land.dispose();
      dispose(this.scene);
      this.env?.dispose();
      this.rt?.dispose();
    }
    this.g = run;
    const c = (this.c = run.c);
    const s = (this.scene = new T.Scene());
    this.objs = new Map();
    this.renderer.shadowMap.enabled = c.shadow > 0;
    this.renderer.shadowMap.type = c.shadow > 1 ? T.PCFSoftShadowMap : T.PCFShadowMap;
    if (c.reflection > 0) {
      this.env = probe(c);
      s.environment = this.env;
      s.environmentIntensity = 0.84;
    }
    this.land = createLandscape(s, c);
    this.fx = new Effects(s, c);
    this.dots = new T.InstancedMesh(
      new T.SphereGeometry(1, 8, 6),
      new T.MeshBasicMaterial({ color: 0xdeffff, toneMapped: false }),
      220,
    );
    this.dots.frustumCulled = false;
    s.add(this.dots);
    this.dest = new T.Mesh(
      new T.RingGeometry(5.3, 6, 36),
      new T.MeshBasicMaterial({ color: 0x7bffed, side: T.DoubleSide, toneMapped: false }),
    );
    this.dest.rotation.x = -pi / 2;
    s.add(this.dest);
    this.pods = run.drivers.map((d, i) => {
      const m = makePod(
        d.b.spec.index,
        i ? colors[i - 1] : c.paint,
        i ? '#ffffff' : c.light,
        i ? 0 : c.surface,
        !!i,
      );
      s.add(m);
      return m;
    });
    this.cockpit = makeCockpit();
    s.add(this.cockpit);
    this.shadow = contact();
    s.add(this.shadow);
    this.h = run.me.aim.yaw;
    this.snap = true;
    this.shake = 0;
    this.scale = 1;
    this.install = 0;
    this.rt = null;
    this.path = null;
    this.track = null;
    this.resize();
  }
  replacePod(c) {
    const p = makePod(c.pod, c.paint, c.light, c.surface);
    dispose(this.pods[0]);
    this.pods[0] = p;
    this.scene.add(p);
    this.install = 1;
  }
  resize() {
    const c = this.c;
    if (!c) return;
    const ratio = Math.min(devicePixelRatio, 1.35) * (c.scale || 1) * this.scale;
    const w = Math.max(4, Math.round(innerWidth * ratio)),
      h = Math.max(4, Math.round(innerHeight * ratio));
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.post.uniforms.px.value.set(1 / w, 1 / h);
    if (this.rt) this.rt.setSize(w, h);
  }
  project(p) {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, behind: v.z > 1 || v.z < -1 };
  }
  sync(time, d, b, replay) {
    const c = this.c,
      g = this.g,
      used = new Set(),
      pos = b.p;
    let closest = null,
      near = 155;
    for (const n of g.nodes) {
      const dst = n.p.distanceTo(pos);
      if (!n.target && !n.finish && dst < near) {
        near = dst;
        closest = n;
      }
    }
    for (const e of g.entries) {
      const station = e.kind === 'station',
        p = e.p || e;
      if ((station && (e.target || e.finish)) || e.active === false || e.hit) continue;
      const dx = p.x - pos.x,
        dz = p.z - pos.z,
        r = e.kind === 'crate' ? 365 : 720 + c.draw * 130;
      if (dx * dx + dz * dz > r * r) continue;
      used.add(e.id);
      let m = this.objs.get(e.id);
      const lod = e !== closest;
      if (m && station && m.lod !== lod) {
        dispose(m);
        m = null;
      }
      if (!m) {
        m = station ? makeStation(e.type, lod) : makeProp(e, c);
        if (!m) continue;
        this.scene.add(m);
        this.objs.set(e.id, m);
        m.lod = lod;
      }
      m.position.copy(p);
      if (station) {
        const here = e.i === d.index;
        const next = g.nodes[e.i + 1];
        const yaw = here ? d.aim.yaw : next ? Math.atan2(next.p.x - p.x, p.z - next.p.z) : 0;
        m.rotation.y = -yaw;
        m.userData.update(
          time,
          here ? d.aim.angle : 0.34,
          here && d.phase === 'charge' ? d.charge : 0,
          here ? d.aim.power : 0.65,
        );
      } else if (e.kind === 'pin') {
        m.quaternion.setFromAxisAngle(e.axis, e.lean);
        m.position.y += 2.25 * Math.sin(e.lean) ** 8;
      } else m.userData.tick?.(time);
    }
    for (const [id, m] of this.objs)
      if (!used.has(id)) {
        dispose(m);
        this.objs.delete(id);
      }
  }
  trajectory(points, replay) {
    const dots = this.dots;
    dots.visible = this.dest.visible = !!points?.length;
    if (!dots.visible) return;
    if (this.path === points) return;
    this.path = points;
    let count = 0,
      prev = points[0];
    for (const p of points) {
      const d = p.distanceTo(points[0]);
      if (d < 2.8 || prev.distanceTo(p) < (replay ? 6 : 1.8 + d * 0.024)) continue;
      matrix.position.copy(p);
      matrix.scale.setScalar(Math.min(1.15, 0.065 + d * 0.004));
      matrix.updateMatrix();
      dots.setMatrixAt(count++, matrix.matrix);
      prev = p;
      if (count >= 220) break;
    }
    dots.count = count;
    dots.instanceMatrix.needsUpdate = true;
    this.dest.position.copy(points.at(-1));
  }
  pose(dt, d, b, cam, garage) {
    const g = this.g,
      c = this.c,
      fly = d.phase === 'fly' || d.phase === 'finished',
      h0 = d.aim.yaw;
    const speed = b.v.length(),
      h1 = fly && Math.hypot(b.v.x, b.v.z) > 4 ? Math.atan2(b.v.x, -b.v.z) : fly ? this.h : h0;
    const snap = this.snap || this.lastCamera !== cam || this.garage !== garage;
    this.h = blend(this.h, h1, snap ? 1 : 1 - Math.exp(-dt * (fly ? 4 : 12)));
    const h = this.h,
      p = b.p,
      fw = dir(h),
      rt = dir(h + pi / 2),
      to = p.clone(),
      from = p.clone(),
      camera = this.camera;
    const speedFactor = clamp(speed / 108),
      push = fly ? 1 : 0;
    let fov = 64 + speedFactor * 12;
    switch (cam) {
      case 1:
        from.y += 0.32;
        to.addScaledVector(fw, 30);
        to.y += fly ? clamp(b.v.y * 0.21, -12, 14) : 1;
        fov = 78;
        break;
      case 2:
        from.addScaledVector(fw, -9).y += 0.62;
        to.addScaledVector(fw, 4);
        break;
      case 3:
        from.addScaledVector(rt, 18).addScaledVector(fw, -2).y += 3;
        to.addScaledVector(fw, 4);
        break;
      case 4:
        from.addScaledVector(fw, -24).y += 59;
        to.addScaledVector(fw, 10);
        break;
      case 5:
        from
          .copy(g.nodes[d.index]?.p || p)
          .addScaledVector(fw, -10)
          .addScaledVector(rt, 12).y += 6;
        fov = 48;
        break;
      case 6:
      case 7: {
        const [yaw, elev, r] = this.orbit,
          a = garage ? this.elapsed * 0.41 : cam === 7 ? this.elapsed * 0.22 : yaw;
        const radius = garage ? 5.8 : cam === 7 ? 25 : r,
          height = garage ? 0.19 : cam === 7 ? 0.36 : elev;
        from.addScaledVector(dir(a), -radius * Math.cos(height)).y += radius * Math.sin(height);
        if (garage) {
          if (innerWidth > 710)
            to.addScaledVector(
              dir(a + pi / 2),
              Math.min(2.9, (2.1 * innerWidth) / Math.max(900, innerHeight * 1.4)),
            );
          else {
            from.addScaledVector(dir(a), -4);
            to.y -= 3.6;
          }
        }
        break;
      }
      default: {
        from.addScaledVector(fw, -(8.3 + push * 2 + speedFactor * 4.9)).addScaledVector(rt, fly ? 0 : 1.23);
        from.y += 2.78 + push * 1.1 + (fly ? clamp(b.v.y * 0.068, -2.75, 3.5) * -1 : 0);
        to.addScaledVector(fw, fly ? 8 : 2.1);
        to.y += fly ? clamp(1.4 + b.v.y * 0.1, -4, 6) : 1.66;
        if (d.phase === 'charge') from.addScaledVector(fw, -d.charge * 1.2);
      }
    }
    if (cam !== 1) {
      from.y = Math.max(from.y, floorAt(from.x, from.z, c) + 0.63);
      const structure = buildingAt(from.x, from.z, c);
      if (
        structure &&
        Math.abs(from.x - structure.x) < structure.w * 0.5 + 0.5 &&
        Math.abs(from.z - structure.z) < structure.d * 0.5 + 0.5 &&
        from.y < structure.y + structure.h * 0.5 + 0.5
      )
        from.y = structure.y + structure.h * 0.5 + 0.5;
      for (const o of g.colliders) {
        if (!o.active || (o.kind === 'deck' && d.phase !== 'fly')) continue;
        if (
          Math.abs(from.x - o.x) < o.w * 0.5 + 0.45 &&
          Math.abs(from.z - o.z) < o.d * 0.5 + 0.45 &&
          Math.abs(from.y - o.y) < o.h * 0.5 + 0.45
        )
          from.y = o.y + o.h * 0.5 + 0.65;
      }
    }
    if (snap || !this.loc) {
      this.loc = from.clone().sub(p);
      this.look = to.clone().sub(p);
    }
    const k = 1 - Math.exp(-dt * (cam === 1 || cam === 5 ? 46 : 7.5));
    this.loc.lerp(from.sub(p), k);
    this.look.lerp(to.sub(p), k);
    camera.position.copy(p).add(this.loc);
    camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z, c) + 0.32);
    this.shake *= Math.exp(-dt * 7);
    if (this.shake > 0.005)
      camera.position.addScaledVector(rt, Math.sin(this.elapsed * 102) * this.shake * c.shake);
    camera.lookAt(to.copy(p).add(this.look));
    if (cam === 1 && c.spinCam) {
      camera.rotateZ(b.rot.z);
      camera.rotateX(b.rot.x);
    }
    camera.fov = snap ? fov : camera.fov + (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.snap = false;
    this.lastCamera = cam;
    this.garage = garage;
  }
  render(dt, t, { cam, boost = false, replay = null, garage = false }) {
    this.elapsed = t;
    const r = this.renderer,
      g = this.g,
      c = this.c;
    const d = replay?.d || g.me,
      b = d.b;
    if (garage) cam = 6;
    this.pose(dt, d, b, cam, garage);
    this.cockpit.userData.update(this.camera, cam === 1, b.hp, b.energy);
    this.land.update(this.camera, t);
    this.sync(t, d, b, replay);
    for (const [id, m] of this.objs) m.visible = !garage || !m.userData.update;
    this.install = Math.max(0, this.install - dt * 1.65);
    for (let i = 0; i < this.pods.length; i++) {
      const m = this.pods[i],
        a = i ? g.drivers[i] : d,
        p = a.b;
      m.visible = i
        ? !garage && a.phase !== 'finished' && p.p.distanceTo(b.p) < 640 && p.p.distanceTo(b.p) > 2
        : cam !== 1;
      if (!m.visible) continue;
      m.position.copy(p.p);
      if (garage) m.position.y += 0.3;
      if (a.phase === 'charge') {
        m.position.addScaledVector(dir(a.aim.yaw), -0.45 * a.charge);
        if (a.aim.type === 2) {
          const cycle = a.charge * pi * 2,
            radius = Math.sin(a.charge * pi) * 1.38;
          m.position.addScaledVector(dir(a.aim.yaw + cycle), radius);
        }
      }
      m.userData.update(
        dt,
        p.rot,
        p.gear || p.buffs[6] > g.time,
        i ? a.controls?.boost : boost,
        1 - p.hp / 100,
        i ? Math.atan2(p.v.x, -p.v.z || 1) : this.h,
        Math.sin(this.install * pi),
      );
    }
    const floor = floorAt(b.p.x, b.p.z, c),
      gap = b.p.y - floor;
    this.shadow.visible = gap < 23 && cam !== 1;
    this.shadow.position.set(b.p.x, floor + 0.12, b.p.z);
    this.shadow.scale.setScalar(1 + Math.max(0, gap - 1) * 0.11);
    this.shadow.material.opacity = clamp(0.8 - gap * 0.04);
    this.trajectory(
      garage ? null : replay ? replay.path : d.phase === 'ready' || d.phase === 'charge' ? g.preview : null,
      !!replay,
    );
    this.fx.tick(dt, b, this.camera, boost);
    const blur = c.blur * clamp(b.v.length() / 128) * 0.08;
    // Select the render path per preset, never by velocity. This avoids a shader
    // rebuild and a jump in brightness on every launch and landing.
    if (c.quality >= 1) {
      if (!this.rt) {
        const limit = [0, 0, 2, 4, 4][c.quality] || 0;
        const samples = Math.max(0, ...this.sampleCounts.filter((n) => n <= limit));
        this.rt = new T.WebGLRenderTarget(r.domElement.width, r.domElement.height, {
          type: this.hdr ? T.HalfFloatType : T.UnsignedByteType,
          colorSpace: T.LinearSRGBColorSpace,
          samples,
          resolveDepthBuffer: false,
          resolveStencilBuffer: false,
        });
        this.post.uniforms.aa.value = samples ? 0 : 0.36;
        this.post.uniforms.img.value = this.rt.texture;
      }
      r.setRenderTarget(this.rt);
      r.render(this.scene, this.camera);
      r.setRenderTarget(null);
      this.post.uniforms.speed.value = blur;
      this.post.uniforms.soft.value = garage || (c.quality === 4 && !!replay) ? 1 : 0;
      r.render(this.postScene, this.postCam);
    } else r.render(this.scene, this.camera);
  }
}
