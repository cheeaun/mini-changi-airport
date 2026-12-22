import * as T from 'three'
import schemes from '../data/paint.json' with { type: 'json' }
export { schemes }

// Orthographic side elevations. X runs from nose to tail, Y from crown
// to belly. Project the same paint from both sides, then add readable titles.
const white = '#ffffff',
  gold = '#efbd43',
  red = '#da1933',
  navy = '#132e61'
export function bodyArt({ pattern, body, fin, engine, tip }, p) {
  const low = (color, y = 14) =>
    p(color, `M0 ${y} Q50 ${y + 1} 100 ${y - 3} V20 H0Z`)
  const sweep = (color, x = 60, y = 17) =>
    p(color, `M${x} ${y} Q82 ${y} 89 0 H100 V20 H${x}Z`)
  const band = (color, y, h) => p(color, `M0 ${y}H100v${h}H0Z`)
  const rear = (color, x = 70) => p(color, `M${x} 20L90 0H100V20Z`)
  switch (pattern) {
    case 'ibis':
      rear(red, 67)
      rear(gold, 69)
      rear(fin, 71)
      break
    case 'plain':
      break
    case 'singapore':
      band(gold, 5.9, 3.1)
      band(fin, 6.4, 2.15)
      band(white, 8.55, 0.17)
      p(fin, 'M40 7 Q78 7 87 0 H100 V9 L68 8Z')
      break
    case 'scoot':
      p(fin, 'M0 1 Q16 22 52 12 Q83 6 100 -4V20H0Z')
      break
    case 'malaysia':
      for (let i = 0; i < 4; i++)
        p(
          red,
          `M${42 + i * 3} ${6 + i * 3} c17 -8 28 13 56 0 v1.5 c-28 13 -39 -8 -56 0Z`,
        )
      p('#123473', 'M51 0H100V8Q81 16 67 9Z')
      p(
        gold,
        'M75 0A5 5 0 1 0 80 7A4.6 4.6 0 0 1 75 0 M78 1l1 2 2 .2 -1.6 1.2 .5 2 -1.9 -1.2 -1.9 1.2 .5 -2 -1.6 -1.2 2 -.2Z',
      )
      break
    case 'korean':
      low(white, 16)
      break
    case 'emirates':
      p(red, 'M24 18H72V20H24Z')
      break
    case 'roo':
      rear('#bdc2c6', 68)
      rear(fin, 71)
      break
    case 'belly':
      low(engine, 14.5)
      break
    case 'twin':
      band(navy, 9.6, 1.1)
      band(navy, 11.25, 0.49)
      low('#d3d9de', 13)
      break
    case 'ana':
      band('#1755a4', 10, 2)
      band('#00ade0', 12, 1)
      low('#d1d5dd')
      rear(fin, 78)
      break
    case 'klm':
      low('#163976', 10)
      low(white, 10.75)
      p('#04a9ea', 'M0 0H100V4Q50 15 0 10Z')
      break
    case 'united':
      low('#b5bbc0', 15)
      p('#1463b0', 'M1 13 Q40 19 100 9 Q75 17 26 16Z')
      break
    case 'vista':
      p(gold, 'M52 20Q79 18 83 0H90L80 20Z')
      p('#622447', 'M61 20Q78 16 84 0H89L80 20Z')
      rear(fin, 72)
      break
    case 'brush':
      low('#acd5d3', 16)
      rear(fin, 82)
      break
    case 'fern':
      rear('#151618', 52)
      for (let i = 0; i < 12; i++)
        p(
          i % 2 ? white : '#adb2b3',
          `M${52 + i * 2.7} ${19 - i * 0.7}l-5 -8 7 7Z`,
        )
      p(white, 'M45 20L89 7L55 19Z')
      break
    case 'orchid':
      p(gold, 'M46 0 Q62 4 77 20H100V0Z')
      p('#c62569', 'M49 0 Q66 6 79 20H100V0Z')
      p(fin, 'M52 0Q70 6 82 20H100V0Z')
      break
    case 'qatar':
      low(white, 14.5)
      break
    case 'lotus':
      low(gold, 15)
      low('#eae5cf', 16)
      break
    case 'asia':
      p(white, 'M0 0H10L16 20H0Z M69 0H73L81 20H77Z')
      break
    case 'eva':
      low('#f48d34', 13)
      low(fin, 14)
      sweep(fin, 56, 14)
      break
    case 'garuda':
    case 'lagoon':
    case 'oman':
    case 'ocean':
    case 'wave':
      sweep('#65d4da', 37, 14)
      sweep('#087ebe', 50, 15)
      sweep(fin, 61, 16)
      if (pattern === 'ocean') low(navy, 13)
      break
    case 'sun':
      low('#ffd419', 16)
      rear('#119cbc', 63)
      rear('#a9ce35', 72)
      rear(fin, 80)
      break
    case 'crane':
      rear(fin, 76)
      p(gold, 'M12 7h2v2h-2Z')
      break
    case 'lion':
      p(red, 'M39 19Q65 19 73 7Q69 20 39 19Z')
      break
    case 'vietjet':
      p(gold, 'M10 20Q53 11 68 0H100V20Z')
      p(fin, 'M21 20Q60 11 70 0H100V20Z')
      break
    case 'lanka':
      low('#c8d2dc', 17)
      p('#e83047', 'M67 20L90 3Q84 18 67 20Z')
      break
    case 'phoenix':
      p(gold, 'M8 12Q62 21 81 0H100V19Z')
      p(fin, 'M12 13Q64 20 84 0H100V18Z')
      break
    case 'ribbon':
      rear('#eb333c', 76)
      rear('#e8b92a', 80)
      rear('#493877', 83)
      break
    case 'saudia':
    case 'uzbek':
    case 'shandong':
    case 'xiamen':
      band(white, 8, 5)
      band(pattern === 'uzbek' ? red : navy, 12, 0.6)
      low(
        pattern === 'uzbek' ? '#66aa44' : pattern === 'xiamen' ? fin : white,
        13,
      )
      if (pattern === 'saudia') {
        band(fin, 10, 1)
        band(fin, 14, 0.7)
      }
      break
    case 'beach':
      low(navy, 13)
      sweep('#46b977', 46, 14)
      sweep('#179fdb', 59, 16)
      break
    case 'indigo':
      p(engine, 'M0 17Q40 7 64 13L91 1H100V20H0Z')
      break
    case 'plum':
      low('#4d4c89', 16)
      low('#dddfee', 17)
      break
    case 'biman':
      p('#08673e', 'M0 13Q31 2 80 15L100 8Q78 23 42 13Q19 8 0 13')
      p(red, 'M0 15Q20 6 46 15Q21 10 0 15')
      break
    case 'dots':
      rear(fin, 76)
      for (let i = 0; i < 8; i++)
        p(
          ['#f68627', '#d43575', '#4bbbbb', fin][i % 4],
          `M${42 + i * 5} ${4 + (i % 3) * 4}a2 2 0 1 0 .01 0`,
        )
      break
    case 'jetstar':
      low(fin, 14)
      rear(fin, 82)
      break
    case 'silkway':
    case 'silk':
    case 'bay':
    case 'fedex':
    case 'brunei':
    case 'gold':
    case 'premia':
    case 'scat':
    case 'bird':
    case 'tapa':
    case 'dragon':
    case 'batik':
      sweep(fin, 64, 17)
      break
    case 'timor':
    case 'kalitta':
      rear(gold, 69)
      rear(red, 72)
      rear('#212025', 80)
      break
    case 'textile':
      rear('#11a2ba', 66)
      rear(fin, 71)
      break
    case 'facets':
    case 'falcon':
    case 'horse':
      rear(gold, 73)
      rear(fin, 78)
      break
    case 'jeju':
    case 'firefly':
    case 'sunflower':
    case 'leaf':
    case 'spring':
    case 'express':
    case 'cargo':
    case 'polar':
      rear(fin, 70)
      break
    case 'shanghai':
    case 'sichuan':
      band(red, 10, 3)
      sweep(red, 47, 12)
      break
    case 'pelita':
      rear('#006aaf', 51)
      rear(red, 68)
      rear(fin, 82)
      break
    case 'shenzhen':
      rear(gold, 56)
      rear(fin, 62)
      break
    case 'loong':
      p(red, 'M47 0H52L64 20H59Z')
      break
    case 'star':
      low('#554239', 15)
      low('#b78b62', 16.2)
      break
    case 'trinity':
      rear(tip, 71)
      rear(fin, 73)
      break
    case 'peach':
      p(fin, 'M0 16Q25 20 41 0H100V20H0Z')
      break
    case 'jin':
    case 'west':
    case 'delta':
      low(pattern === 'delta' ? engine : fin, 14)
      break
    case 'busan':
      p('#2897aa', 'M0 13Q30 3 80 14Q30 6 0 13')
      break
    case 'bangla':
    case 'ethiopia':
    case 'zip':
      band('#159164', 11, 0.8)
      sweep(pattern === 'zip' ? white : tip, 70, 17)
      break
    case 'ups':
      p(gold, 'M0 16Q58 24 80 0H100V10Q80 23 0 16')
      rear(fin, 67)
      break
    case 'atlas':
      low('#f4c430', 16)
      low(engine, 17)
      break
    case 'nca':
      band('#0953a3', 10, 1.5)
      band(red, 12, 0.8)
      break
    case 'virgin':
      p(red, 'M2 16H11L14 20H4Z')
      break
    case 'transnusa':
      band('#e0cf29', 10, 1)
      rear(fin, 83)
      break
    default:
      throw Error('Unknown fleet scheme ' + pattern)
  }
}

// Fin coordinates run from the trailing edge to the leading edge.
// Draw flag bands, patterned fields and lettering independently of logos.
export function finArt(code, p) {
  const stripe = (c, y, w) => p(c, `M0 ${y}L100 ${y - 28}v${w}L0 ${y + w}Z`)
  switch (code) {
    case 'K6':
      p(
        gold,
        'M12 22 Q48 51 58 46 Q77 35 85 54 L100 66 Q74 51 65 59 Q45 80 13 83 L42 65 Q19 55 12 22Z',
      )
      p('#14368c', 'M24 42L59 56Q35 56 24 42Z')
      break
    case 'JQ':
      p(
        '#15161a',
        'M48 12L59 42L94 42L66 61L76 93L48 73L20 93L30 61L2 42L37 42Z',
      )
      break
    case 'EK':
      p('#008445', 'M0 0H100V57Q40 29 0 55Z')
      p('#161c21', 'M0 70Q39 44 100 79V100H0Z')
      p('#eb182a', 'M0 0Q60 4 100 87V100Q58 32 0 28Z')
      break
    case 'EY':
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 5; i++) {
          const c = [
            '#96683d',
            '#f3d58f',
            '#d0a465',
            '#af926a',
            '#fff0ce',
            '#e4c78f',
          ]
          p(c[(j * 7 + i * 3) % 6], `M${20 * i} ${20 * j}h20v20Z`)
          p(c[(i * 7 + j * 3 + 2) % 6], `M${20 * i} ${20 * j}v20h20Z`)
        }
      break
    case 'IP':
    case '8G':
    case 'K4':
      stripe(red, 40, 27)
      stripe(code === 'IP' ? '#056ba3' : '#22202a', 67, 70)
      break
    case 'PR':
      p('#123b83', 'M0 80L100 22V100H0Z')
      p(red, 'M0 100L100 66V100Z')
      p(gold, 'M100 18L80 40L98 36L60 71L100 50Z')
      break
    case 'SB':
    case 'GA':
    case 'MF':
    case 'WY':
    case '7L':
    case 'OQ':
      for (let j = 0; j < 6; j++)
        stripe(
          ['#74d6ec', '#309abc', '#0c67aa', '#1b4090', '#203774', '#18abb1'][j],
          24 + j * 16,
          17,
        )
      break
    case 'JD':
    case 'HU':
    case 'ZH':
    case '9G':
    case 'BS':
      stripe(code === 'BS' ? '#1ca76a' : gold, 66, 9)
      stripe(red, 77, 24)
      if (code === '9G')
        for (let j = 0; j < 12; j++) {
          const a = (j * Math.PI) / 6,
            x = Math.cos(a) * 44,
            y = Math.sin(a) * 44
          p(
            gold,
            `M50 58q${x / 2 - y * 0.25} ${y / 2 + x * 0.25} ${x} ${y}q${-x / 2 + y * 0.22} ${-y / 2 - x * 0.22} ${-x} ${-y}`,
          )
        }
      break
    case 'ID':
    case 'OD':
    case 'IX':
    case '7C':
      for (let y = 0; y <= 100; y += 20)
        for (let x = 0; x <= 100; x += 20) {
          p(gold, `M${x} ${y - 9}l9 9 -9 9 -9 -9Z`)
          p(
            code === 'IX' ? '#218d9e' : '#83132a',
            `M${x} ${y - 6}l6 6 -6 6 -6 -6Z`,
          )
        }
      break
    case 'ZG':
      for (let i = 0; i < 4; i++) stripe('#315353', 12 + 19 * i, 7)
      break
    case 'TW':
      for (let j = 0; j < 3; j++) stripe('#ce9985', 42 + j * 12, 5)
      break
    case 'GJ':
    case 'BX':
    case 'DV':
      stripe('#115db8', 53, 15)
      stripe('#1ac2bd', 68, 19)
      break
    case '8B':
      stripe('#f5d900', 67, 6)
      stripe('#54abac', 74, 14)
      break
    case 'JX':
    case 'UB':
      stripe(gold, 72, 5)
      break
    case 'PX':
      stripe(red, 95, 12)
      break
    case 'SL':
      p(
        red,
        'M8 77Q32 59 6 44Q47 39 43 10Q67 21 69 43L98 52L82 73Q60 64 51 88Z',
      )
      break
    case 'OZ':
      p('#efc43d', 'M18 100L100 20V100Z')
      p(red, 'M44 100L100 47V100Z')
      break
  }
}
const skins = new Map()
export function paintMap(code, fin) {
  const key = code + (fin ? 'fin' : 'body')
  if (skins.has(key)) return skins.get(key)
  const s = schemes[code]
  const w = fin ? 192 : 768,
    h = fin ? 192 : 128
  let map
  if (typeof Image === 'undefined') map = new T.Texture()
  else {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = fin ? s.fin : s.body
    if (code === 'KE' && !fin) {
      const blue = ctx.createLinearGradient(0, 0, 0, h * 0.83)
      blue.addColorStop(0, s.body)
      blue.addColorStop(1, '#dcf3ff')
      ctx.fillStyle = blue
    }
    ctx.fillRect(0, 0, w, h)
    ctx.scale(w / 100, h / (fin ? 100 : 20))
    const path = (colour, d) => {
      ctx.fillStyle = colour
      ctx.fill(new Path2D(d))
    }
    if (fin) finArt(code, path)
    else bodyArt(s, path)
    map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
  }
  map.name = key
  skins.set(key, map)
  return map
}
