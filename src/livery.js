import { paintMap } from './paint.js'
import * as T from 'three'
import carriers from '../data/airlines.json' with { type: 'json' }

const aliases = new Map()

for (const [code, record] of Object.entries(carriers)) {
  aliases.set(code, code)
  aliases.set(record.icao, code)
}
export function airline(flight = '') {
  const prefix = flight
    .trim()
    .toUpperCase()
    .match(/^([A-Z]{3}|[A-Z0-9]{2})\s*\d/)
  return aliases.get(prefix?.[1]) ?? ''
}
export const demoFleet = [
  'SQ',
  'TR',
  'QF',
  'CX',
  'EK',
  'NH',
  'AK',
  'BA',
  'KL',
  'TG',
  'MH',
  'QR',
  'VN',
  'AI',
  'UA',
  'AF',
  'BR',
  'NZ',
  'JL',
  'LH',
  'GA',
  'MU',
  'KE',
  'FD',
  'TK',
  'LX',
  'CA',
  'CZ',
  'JQ',
  '5J',
  'AC',
  'VJ',
]
const textures = new Map(),
  paints = new Map()
function logo(name) {
  if (!textures.has(name)) {
    const ext = carriers[name]?.svg || name.endsWith('-tail') ? 'svg' : 'png'
    const url =
      (import.meta.env?.BASE_URL || '/') + 'airlines/' + name + '.' + ext
    const map =
      typeof Image === 'undefined'
        ? new T.Texture()
        : new T.TextureLoader().load(url)
    map.colorSpace = T.SRGBColorSpace
    map.name = name
    textures.set(name, map)
  }
  return textures.get(name)
}
// Project the colours onto the curved barrel and both faces of the rudder.
// Only lettering changes direction on the opposite side of the aircraft.
const titles = {
  K6: ['AIR CAMBODIA', '#14368c'],
  JL: ['JAPAN AIRLINES', '#15161a'],
  AI: ['AIR INDIA', '#c21e3f'],
  AK: ['airasia.com', 'white'],
  FD: ['airasia.com', 'white'],
  QZ: ['airasia.com', 'white'],
  D7: ['airasia.com', 'white'],
  EK: ['Emirates', '#ba8c37'],
  KE: ['KOREAN', '#122c64'],
  TW: ['TRINITY', '#514d49'],
  VN: ['Vietnam Airlines', '#ffdc81'],
  VJ: ['VietJetAir.com', '#b31123'],
  VZ: ['VietJetAir.com', '#b31123'],
  KL: ['KLM', 'white'],
  '9G': ['SPA', '#cb241d'],
  QR: ['QATAR', '#682037'],
  '5Y': ['ATLAS', '#183d84'],
  PO: ['Polar', '#1d4687'],
  '5X': ['Worldwide Services', '#392419'],
  K4: ['KALITTA AIR', '#211e1f'],
  VA: ['virgin australia', '#eb2534'],
}
const finText = {
  AQ: '9',
  FX: 'FedEx',
  PN: 'W',
  KZ: 'NCA',
  VA: 'Virgin',
  UO: 'e',
  HB: 'GBA',
  '6E': 'IndiGo',
  GJ: 'LOONG',
  '5Y': 'ATLAS',
  CV: 'Cargolux',
  PO: 'Polar',
}
const artOnly = new Set([
  'K6',
  'JQ',
  'EK',
  'EY',
  'ID',
  'OD',
  'IX',
  '7C',
  '9G',
  '8G',
  'K4',
  'TW',
  'IP',
  'ZG',
  'SB',
  'GA',
  '7L',
  'OQ',
  'SL',
  '8B',
  'DV',
  'BX',
  'HU',
  'JD',
  'ZH',
  'UB',
  'BS',
  'PR',
])
function word(key, words, color, ratio) {
  if (textures.has(key)) return textures.get(key)
  let map
  if (typeof Image === 'undefined') map = new T.Texture()
  else {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = Math.ceil(512 / ratio)
    const ctx = c.getContext('2d')
    const serif = ['EK', 'VN', 'QR'].includes(key.slice(0, 2))
    ctx.font = 'bold ' + c.height * 1.17 + 'px ' + (serif ? 'Georgia' : 'Arial')
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(words, 256, c.height * 0.55, 504)
    map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
  }
  map.name = key
  textures.set(key, map)
  return map
}
export function painted(base, operator, fin, upper) {
  const record = carriers[operator]
  if (!record) return base
  const key = operator + (fin ? ' fin' : upper ? ' upper' : ' body')
  if (paints.has(key)) return paints.get(key)
  const tail = fin && record.tail
  const icon = fin && record.icon
  const full = fin && artOnly.has(operator)
  const text = fin ? finText[operator] : titles[operator]
  const ratio = fin
    ? text?.length <= 1
      ? 1
      : 3
    : operator === 'EK'
      ? 5
      : operator === 'KL'
        ? 3
        : operator === '9G'
          ? 4
          : 8
  const name = tail ? tail + '-tail' : icon ? operator + '-icon' : operator
  const skin = paintMap(operator, fin)
  const stamp = full
    ? skin
    : text
      ? word(
          key,
          ...(fin
            ? [text, ['CV', 'VA'].includes(operator) ? '#bf182e' : 'white']
            : text),
          ratio,
        )
      : logo(name)
  const material = base.clone()
  material.name = key
  material.userData.livery = true
  const reverse = fin && operator === 'SV'
  const mode = reverse
    ? 'reverse'
    : full
      ? 'field'
      : ['SQ', 'TR'].includes(operator)
        ? operator
        : tail
          ? 'tail'
          : fin
            ? 'badge'
            : 'title'
  material.customProgramCacheKey = () => mode + fin
  const aspect = text ? ratio : icon ? icon[2] / icon[3] : (record.aspect ?? 1)
  const asia = !fin && ['AK', 'FD', 'QZ', 'D7'].includes(operator)
  const width = asia
    ? 4.8
    : Math.min(fin ? 0.96 : 3.85, aspect * (fin ? 1.12 : 0.365))
  const size = new T.Vector2(width, width / aspect)
  const bounds = new T.Vector4(
    ...(text || tail ? [0, 0, 1, 1] : icon || record.bounds || [0, 0, 1, 1]),
  )
  const centre = new T.Vector2(
    fin ? -5.49 : 1.43,
    fin ? 2.37 : upper ? 2.065 : 1.745,
  )
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      emblem: { value: stamp },
      skin: { value: skin },
      logoSize: { value: size },
      logoBounds: { value: bounds },
      centre: { value: centre },
    })
    shader.vertexShader =
      'attribute float airframeLocal;\n' +
      'attribute vec4 airframeCol0;\n' +
      'attribute vec4 airframeCol1;\n' +
      'attribute vec4 airframeCol2;\n' +
      'attribute vec4 airframeCol3;\n' +
      'varying vec3 airframePoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
   vec4 airframePosition=instanceMatrix*vec4(transformed,1.);
   if(airframeLocal>.5)
    airframePosition=airframeCol0*transformed.x+airframeCol1*transformed.y+airframeCol2*transformed.z+airframeCol3;
   airframePoint=airframePosition.xyz;`,
      )
    let uv = 'vec2(.5)+vec2(-sign(p.x)*(p.z-centre.x),p.y-centre.y)/logoSize'
    if (mode === 'SQ')
      uv = fin
        ? 'vec2((p.z+6.01)/1.03,(p.y-1.98)/1.28)'
        : 'vec2(.5-sign(p.x)*(p.z-1.03)/3.04,(p.y-centre.y+.155)/.31)'
    if (mode === 'TR')
      uv = fin
        ? 'vec2(.5-sign(p.x)*(p.z+5.6)/.87,(p.y-2.13)/.77)'
        : 'vec2(.5-sign(p.x)*(p.z-1.98)/.67,(p.y-1.31)/.592)'
    if (mode === 'tail') uv = 'vec2(mix(.205,.02,h)+(.74-.49*h)*u,h)'
    shader.fragmentShader =
      'uniform sampler2D skin,emblem; uniform vec2 logoSize,centre; uniform vec4 logoBounds; varying vec3 airframePoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
   vec3 p=airframePoint;
   ${fin ? 'float h=clamp((p.y-1.3)/2.49,0.,1.);float u=clamp((p.z+5.82+.64*h)/(2.17-1.63*h),0.,1.);vec2 surface=vec2(u,h);' : 'vec2 surface=vec2(.5-p.z/13.,clamp((p.y-.35)/1.62,0.,1.));'}
   diffuseColor.rgb=texture2D(skin,surface).rgb;
   ${
     full
       ? ''
       : `vec2 decal=${uv};
   vec4 ink=texture2D(emblem,logoBounds.xy+decal*logoBounds.zw);
   if(all(greaterThanEqual(decal,vec2(0.)))&&all(lessThanEqual(decal,vec2(1.))))
    diffuseColor.rgb=mix(diffuseColor.rgb,${reverse ? 'vec3(1.)' : 'ink.rgb'},ink.a);`
   }`,
      )
  }
  paints.set(key, material)
  return material
}
