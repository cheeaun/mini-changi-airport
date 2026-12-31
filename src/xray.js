import { T, V } from './kit.js'

export const XRAY_SLAB_HEIGHT = 0.011

// Flatten hidden storeys into a single depth-tested image before blending.
// This keeps a glass shop with many shelves at the same opacity as a wall.
// Reuse the image while the camera is stationary, even if traffic is moving.
export function xrayScale(width, height, maxSize = 1800) {
  return Math.min(1, maxSize / Math.max(width, height))
}
export function cutaway(renderer, maxSize = 1800) {
  const buffer = new T.WebGLRenderTarget(1, 1, {
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  const size = new T.Vector2()
  const plans = new T.Scene()
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    bounds = new T.Box3()
  const u = { base: { value: 0 }, top: { value: 0 }, weight: { value: 0 } }
  plans.overrideMaterial = new T.ShaderMaterial({
    uniforms: u,
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying float h,light;
      uniform float base;
      void main(){
        vec4 p=vec4(position,1.);
        vec3 n=normal, c=color;
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
          n=mat3(instanceMatrix)*n;
        #endif
        #ifdef USE_INSTANCING_COLOR
          c=instanceColor;
        #endif
        h=(modelMatrix*p).y-base;
        float diffuse=abs(dot(normalize(normalMatrix*n),normalize(vec3(-.45,.7,.6))));
        light=(.32+.68*diffuse)*sqrt(dot(c,vec3(.21,.72,.07)));
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: `
      varying float h,light;
      uniform float weight,top;
      void main(){
        // A slab behind an opening should show through, but it must
        // never mask features from still deeper levels. Reserve zero
        // in the green channel for these background surfaces.
        bool slab=abs(h)<${XRAY_SLAB_HEIGHT};
        if(h<-.001 || (slab && weight<.49)) discard;
        #ifdef USE_REVERSED_DEPTH_BUFFER
        gl_FragDepth=slab?0.:gl_FragCoord.z;
        #else
        gl_FragDepth=slab?.99999:gl_FragCoord.z;
        #endif
        gl_FragColor=vec4(light,slab?0.:clamp(h*3.,.02,1.),(top+2.5)/5.5,weight);
      }`,
  })
  const overlay = new T.Scene()
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    stencilWrite: true,
    stencilFunc: T.EqualStencilFunc,
    stencilRef: 2,
    stencilFuncMask: 2,
    stencilWriteMask: 0,
    uniforms: {
      plans: { value: buffer.texture },
      plane: { value: new T.Vector3() },
    },
    vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      uniform sampler2D plans;
      uniform vec3 plane;
      varying vec2 st;
      void main(){
        vec4 d=texture2D(plans,st);
        if(d.a==0.)discard;
        // Composite only through the walkable slab, behind furniture on
        // the selected floor. Each building can have a different top floor.
        bool slab=d.g<.005;
        gl_FragDepth=dot(plane,vec3(1.,st.y*2.-1.,d.b*5.5-2.5+(slab?-.08:.022)));
        vec3 ink=mix(vec3(.04,.21,.35),vec3(.49,.83,.97),d.r);
        if(slab)ink=vec3(.81,.92,.96);
        // Keep the lower-floor overlay smooth. A screen-space stipple crawls
        // over the carpet while the camera pans.
        gl_FragColor=vec4(ink*(.86+.14*d.g),d.a*(slab?.10:.22));
      }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
  quad.frustumCulled = false
  overlay.add(quad)
  let key
  return function draw(camera, world) {
    renderer.getDrawingBufferSize(size)
    const ratio = xrayScale(size.x, size.y, maxSize)
    size.multiplyScalar(ratio).floor()
    const next = [
      world.revision,
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements,
      size.x,
      size.y,
    ].join('/')
    renderer.autoClear = false
    if (key !== next) {
      key = next
      buffer.setSize(size.x, size.y)
      renderer.setRenderTarget(buffer)
      renderer.clear()
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      )
      // Render actual geometry, at its true elevation, without reparenting
      // or cloning the instanced buffers owned by each cached floor plan.
      const rendered = new Set()
      for (const { model, opacity, top } of world.lower) {
        const { l, r, t, b } = model.extent
        bounds.min.set(l - 1, -3, t - 1)
        bounds.max.set(r + 1, 6, b + 1)
        if (!frustum.intersectsBox(bounds)) continue
        u.base.value = model.group.position.y
        u.top.value = top
        u.weight.value = opacity
        // Borrow a plan without changing its cached visibility. Draw
        // flights separately from the slab, including the descent from
        // the selected floor. Their base may be two storeys below.
        plans.children.push(model.group)
        model.group.visible = true
        const decals = model.decals ?? []
        const shown = decals.map((d) => d.visible)
        for (const decal of decals) decal.visible = false
        try {
          renderer.render(plans, camera)
        } finally {
          decals.forEach((d, i) => (d.visible = shown[i]))
          model.group.visible = false
          plans.children.length = 0
        }
        for (const link of model.links) {
          if (!link.up) continue
          const bank = world.bankFor(link)
          if (rendered.has(bank)) continue
          rendered.add(bank)
          plans.children.push(bank.group)
        }
        if (!plans.children.length) continue
        const saved = plans.children.map((g) => g.visible)
        for (const group of plans.children) group.visible = true
        u.weight.value = Math.min(0.88, opacity * 1.72)
        camera.layers.set(2)
        try {
          renderer.render(plans, camera)
        } finally {
          camera.layers.set(0)
          plans.children.forEach((g, i) => (g.visible = saved[i]))
          plans.children.length = 0
        }
      }
      renderer.setRenderTarget(null)
      // Orthographic depth at a horizontal plane is affine in screen Y
      // and plane elevation. Compute its coefficients from three rays.
      function depth(y, h) {
        const p = V(0, y, 0).unproject(camera),
          ray = camera.getWorldDirection(V())
        p.addScaledVector(ray, (h - p.y) / ray.y)
        return 0.5 + 0.5 * p.project(camera).z
      }
      const z = depth(0, 0)
      mat.uniforms.plane.value.set(z, depth(1, 0) - z, depth(0, 1) - z)
    }
    renderer.render(overlay, camera)
    renderer.autoClear = true
  }
}
