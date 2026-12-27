import {
  Kit,
  T,
  white,
  dark,
  gold,
  blue,
  green,
  lit,
  cos,
  sin,
  pi,
} from './kit.js'
import { transit } from './access.js'

const red = 0xe64b38,
  aqua = 0x139da2,
  wood = 0xb97648,
  bronze = 0x935336,
  silver = 0xb2c7ce,
  ink = 0x182c41
const screen = lit(0x43bcdf, 0x164b72)

// Dimensions are estimates in metres. The front faces positive Z.
function internet(k, laptop) {
  for (let i = -1; i <= 1; i++) {
    const x = i * 1.12,
      z = i * i * 0.17
    k.box(aqua, x, 0.53, z, 1.12, 1.06, 0.46, -i * 0.29)
    k.box(0xf3cf98, x, 1.08, z, 1.17, 0.09, 0.86, -i * 0.29)
    k.box(ink, x, 1.15, z + 0.22, 0.5, 0.04, 0.18)
    k.ball(white, x + 0.36, 1.16, z + 0.22, 0.1, 0.07, 0.14)
    k.box(silver, x, 1.29, z - 0.1, 0.1, 0.34, 0.09)
    k.box(ink, x, 1.52, z - 0.1, 0.71, 0.45, 0.07)
    k.box(screen, x, 1.52, z - 0.06, 0.64, 0.37, 0.02)
    k.box(white, x, 1.61, z - 0.045, 0.48, 0.04, 0.02)
    if (laptop) {
      k.cyl(wood, x, 0.68, z + 0.74, 0.39, 0.1)
      k.cyl(silver, x, 0.34, z + 0.74, 0.09, 0.68)
    }
  }
  k.box(dark, 0, 1.26, -0.36, 2.6, 2.51, 0.09)
  k.box(aqua, 0, 2.19, -0.43, 2.65, 0.58, 0.08)
  k.box(aqua, 0, 2.19, -0.29, 2.65, 0.58, 0.08)
  for (let i = 0; i < 3; i++)
    k.box(white, 0, 2.06 + i * 0.12, -0.24, 0.13 + i * 0.2, 0.06, 0.03)
}

function playground(k, p) {
  const bird = p.level === 't1.l2',
    plane = p.level === 't3.b2',
    bear = p.title === '2 Bears Hideout'
  k.cyl(plane ? 0x79bcdc : 0x65cbb8, 0, 0.055, 0, 6.8, 0.11, 5.8)
  for (let i = 0; i < 5; i++) {
    const h = 0.32 + i * 0.27
    k.box(i % 2 ? gold : wood, -2 + i * 0.34, h / 2 + 0.1, -0.43, 0.36, h, 1)
  }
  for (const x of [-0.48, 0.48])
    for (const z of [-1, 0.13]) k.cyl(wood, x, 1.35, z, 0.14, 2.6)
  k.box(wood, 0, 1.52, -0.44, 1.25, 0.17, 1.38)
  for (const s of [-1, 0, 1]) {
    k.box(
      s ? red : gold,
      s * 0.45,
      s ? 1.02 : 0.9,
      1.27,
      s ? 0.1 : 0.84,
      s ? 0.36 : 0.13,
      2.49,
      0,
      0,
      0.59,
    )
    k.box(
      s ? red : gold,
      s * 0.45,
      s ? 0.37 : 0.25,
      2.47,
      s ? 0.1 : 0.84,
      s ? 0.35 : 0.13,
      0.49,
    )
  }
  if (plane) {
    k.ball(red, 0, 2, -0.58, 4.2, 1.34, 1.27)
    k.box(red, 0, 1.88, -0.72, 1, 0.14, 3.6)
    k.box(red, -1.58, 2.63, -0.58, 0.75, 1, 0.16, 0, 0.34)
    for (let i = -2; i <= 2; i++)
      k.ball(ink, i * 0.45, 2.2, 0, 0.31, 0.32, 0.14)
    for (let i = 0; i < 5; i++)
      k.ball(
        white,
        1.8 + 0.65 * cos(i * 1.3),
        0.34,
        0.57 * sin(i * 1.3),
        0.95,
        0.62,
        0.89,
      )
  } else if (bird || bear) {
    k.ball(bear ? wood : aqua, 0, 2.21, -0.64, 2.46, 2.08, 1.96)
    for (const s of [-1, 1]) {
      k.ball(bear ? bronze : gold, s * 0.81, 2.96, -0.6, 0.69, 0.72, 0.54)
      k.ball(white, s * 0.38, 2.59, 0.22, 0.38)
      k.ball(ink, s * 0.38, 2.6, 0.38, 0.18)
      for (let i = 0; i < 3; i++)
        k.ball(
          i % 2 ? wood : bear ? bronze : red,
          s * (1.01 + i * 0.17),
          2.1 - i * 0.18,
          -0.19,
          0.33,
          1,
          0.54,
          0,
          s * 0.52,
        )
    }
    k.ball(bear ? bronze : gold, 0, 2.23, 0.48, 0.7, 0.38, bear ? 0.45 : 1.14)
    if (bear) {
      k.ball(wood, 2, 0.76, 0, 1.34, 1.46, 1.29)
      for (const s of [-1, 1]) {
        k.ball(bronze, 2 + s * 0.45, 1.36, 0, 0.36)
        k.ball(ink, 2 + s * 0.21, 0.91, 0.59, 0.13)
      }
    }
  } else {
    for (const s of [-1, 1])
      k.box(
        s === 1 ? blue : red,
        s * 0.41,
        2.89,
        -0.44,
        1.06,
        0.14,
        1.64,
        0,
        -s * 0.55,
      )
    for (let i = 0; i < 5; i++)
      k.cyl(i % 2 ? gold : blue, i * 0.28 - 0.56, 2, -1, 0.11, 0.9)
    for (let i = 0; i < 3; i++)
      k.cyl(
        [red, gold, blue][i],
        1.63 + i * 0.36,
        0.78,
        -0.44,
        1.4,
        0.35,
        1.4,
        0,
        pi / 2,
      )
    k.cyl(ink, 2.19, 0.78, -0.44, 1.06, 0.04, 1.06, 0, pi / 2)
  }
}

function kiosk(k, title) {
  const atm = /ATM/.test(title),
    post = title === 'Postal',
    charge = /Charging/.test(title)
  const color = post ? red : charge ? green : atm ? blue : aqua
  for (const x of atm && title.includes(',') ? [-0.53, 0.53] : [0]) {
    k.box(dark, x, 0.09, 0, 1, 0.18, 0.69)
    k.box(color, x, 1, 0, 0.91, 1.91, 0.58)
    k.box(white, x, 1.95, 0, 0.96, 0.31, 0.66)
    k.box(color, x, 1.95, 0.34, 0.63, 0.11, 0.025)
    if (post) {
      k.box(ink, x, 1.43, 0.3, 0.67, 0.12, 0.04)
      k.box(white, x, 1.07, 0.3, 0.46, 0.39, 0.04)
    } else {
      k.box(ink, x, 1.33, 0.3, 0.79, atm ? 0.6 : 1.04, 0.08)
      k.box(screen, x, 1.33, 0.35, 0.68, atm ? 0.46 : 0.92, 0.025)
      k.box(white, x, 1.43, 0.37, 0.44, 0.08, 0.02)
      k.box(silver, x, atm ? 1 : 0.76, 0.4, 0.87, 0.08, 0.32)
      if (atm) k.box(ink, x, 0.68, 0.3, 0.57, 0.08, 0.05)
      if (charge)
        for (const u of [-0.23, 0, 0.23])
          k.box(ink, u, 0.91, 0.43, 0.15, 0.24, 0.04)
    }
  }
}

function counter(k, title) {
  const money = /Changer/.test(title),
    bags = /Baggage|Lost/i.test(title),
    clinic = title === 'Clinic'
  const c = clinic
    ? red
    : money
      ? blue
      : bags || /Hotel|Suite|YOTEL/.test(title)
        ? wood
        : aqua
  k.box(c, 0, 0.53, 0, 2.96, 1.06, 0.76)
  k.box(white, 0, 1.1, 0, 3.08, 0.11, 0.91)
  k.box(dark, 0, 0.16, 0, 3, 0.23, 0.8)
  for (const x of [-0.79, 0.79]) {
    k.box(ink, x, 1.38, 0, 0.59, 0.44, 0.13)
    k.box(screen, x, 1.4, 0.07, 0.52, 0.32, 0.03)
    k.cyl(silver, x * 1.72, 1.2, -0.34, 0.07, 2.4)
    if (bags) {
      k.box(gold, x, 1.46, -0.93, 0.51, 0.86, 0.38)
      k.box(dark, x, 1.94, -0.93, 0.33, 0.14, 0.08)
    }
  }
  k.box(c, 0, 2.34, -0.32, 3.02, 0.51, 0.22)
  k.box(white, 0, 2.34, -0.19, clinic ? 0.4 : 1.74, 0.1, 0.05)
  if (clinic) k.box(white, 0, 2.34, -0.18, 0.1, 0.4, 0.05)
  if (money) {
    k.box(ink, 0, 1.63, -0.19, 0.76, 0.94, 0.07)
    for (let i = 0; i < 6; i++)
      k.box(i % 2 ? gold : green, 0, 1.3 + i * 0.13, -0.14, 0.59, 0.055, 0.03)
  }
}

function lounge(k, title) {
  const tv = /TV|Movie|Theatres/.test(title)
  for (const x of [-1.14, 0, 1.14]) {
    k.box(dark, x, 0.26, 0, 0.79, 0.45, 1.11)
    k.box(wood, x, 0.51, 0, 0.91, 0.15, 1.21)
    k.box(wood, x, 0.94, -0.74, 0.91, 1.14, 0.21, 0, -0.44)
    k.box(0xffcd80, x, 1.23, -0.72, 0.65, 0.29, 0.17, 0, -0.44)
    for (const s of [-1, 1])
      k.box(dark, x + s * 0.47, 0.58, -0.07, 0.09, 0.32, 0.83)
  }
  if (tv) {
    k.box(ink, 0, 1.16, 1.73, 3, 2.32, 0.2)
    k.box(screen, 0, 1.37, 1.61, 2.78, 1.58, 0.05)
    for (let i = 0; i < 4; i++)
      k.box(
        i % 2 ? green : aqua,
        i * 0.66 - 1,
        0.93,
        1.57,
        0.64,
        0.31 + i * 0.17,
        0.04,
      )
  }
}

function exhibit(k, title) {
  const c =
    title === 'Flap Pix' ? ink : title === 'Rhythm of Nature' ? 0xd4a46d : dark
  if (/ST3PS/.test(title))
    for (let i = 0; i < 5; i++)
      k.box(wood, 0, 0.15 + i * 0.14, 1.3 - i * 0.64, 4.6, 0.3 + i * 0.28, 0.66)
  k.box(c, 0, 1.46, -1.71, 4.8, 2.92, 0.19)
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 6; j++) {
      const wave = sin(i * 0.61 + j * 0.77)
      k.box(
        c === ink
          ? wave > 0.3
            ? white
            : dark
          : c === dark
            ? [blue, aqua, green, gold][Math.round(1.5 + 1.5 * wave)]
            : c,
        i * 0.39 - 2.15,
        j * 0.42 + 0.42,
        -1.56,
        0.37,
        0.4,
        0.13 + 0.09 * wave,
      )
    }
}

function garden(k, title) {
  const pool = /Swimming/.test(title)
  k.cyl(white, 0, 0.13, 0, 5, 0.26, 3.7)
  k.cyl(aqua, 0, 0.27, 0, 4.69, 0.05, 3.39)
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628
    if (pool)
      k.box(white, 2 * cos(a), 0.31, 1.37 * sin(a), 0.39, 0.03, 0.07, -a)
    else {
      k.ball(
        i % 2 ? red : gold,
        1.36 * cos(a),
        0.31,
        0.96 * sin(a),
        0.41,
        0.09,
        0.17,
        -a,
      )
      k.ball(green, 2.24 * cos(a), 0.48, 1.68 * sin(a), 0.66, 0.77, 0.68)
    }
  }
  if (/Bloom|garden|Vivarium/.test(title))
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698
      k.ball(
        title === 'Steel in Bloom' ? silver : green,
        0.56 * cos(a),
        1.6,
        0.56 * sin(a),
        0.43,
        3,
        0.52,
        -a,
        -0.39,
      )
      k.ball(i % 2 ? gold : red, 1.09 * cos(a), 2.86, 1.09 * sin(a), 0.38)
    }
}

function sculpture(k, title) {
  k.cyl(0x62646b, 0, 0.09, 0, 3.4, 0.18, 2.1)
  if (title === 'Saga Seed') {
    k.ball(bronze, 0, 1.06, 0, 2.6, 1.67, 1.56, 0, 0.47)
  } else if (/Oiseaux|Birds/.test(title)) {
    for (let i = -1; i <= 1; i++) {
      const y = 1.8 + i * 0.66
      k.cyl(silver, i, y / 2, 0, 0.036, y)
      k.ball(silver, i, y, 0, 0.38, 0.45, 1.07)
      k.ball(silver, i, y + 0.23, 0.48, 0.34)
      for (const s of [-1, 1])
        k.ball(silver, i + s * 0.36, y + 0.29, 0, 0.95, 0.12, 0.49, 0, s * 0.81)
    }
  } else if (/Daisy|Flora|Chandelier/.test(title)) {
    for (let i = 0; i < 16; i++) {
      const a = (i * pi) / 8,
        net = title === 'Chandelier'
      k.ball(
        net ? wood : red,
        0.67 * cos(a),
        1.93,
        0.67 * sin(a),
        net ? 0.07 : 0.37,
        net ? 3.62 : 1.74,
        0.19,
        -a,
        net ? -0.24 : -0.87,
      )
    }
    k.cyl(silver, 0, 1, 0, 0.22, 2)
    k.ball(gold, 0, 1.99, 0, 0.81)
  } else if (title === 'Vessel') {
    for (let i = -1; i <= 1; i++) {
      k.ball(i ? wood : aqua, i, 0.72, 0, 0.93, 1.19, 0.92)
      k.cyl(bronze, i, 1.28, 0, 0.52, 0.21)
      k.cyl(ink, i, 1.39, 0, 0.42, 0.03)
    }
  } else {
    if (title === 'Coming Home') {
      for (let i = 0; i < 6; i++)
        k.ball(
          [gold, red, aqua][i % 3],
          1.42 * cos(i * 1.05),
          0.34,
          0.86 * sin(i * 1.05),
          0.34,
          0.24,
          0.21,
        )
    }
    if (/Chek/.test(title)) {
      for (const x of [0.52, 1.38]) {
        k.cyl(bronze, x, 0.59, 0.49, 0.88, 0.09, 0.88, 0, pi / 2)
        k.cyl(ink, x, 0.59, 0.49, 0.68, 0.1, 0.68, 0, pi / 2)
      }
      k.box(bronze, 0.96, 1.99, 0, 1.18, 0.09, 1.37)
      for (const x of [0.52, 1.38]) k.cyl(bronze, x, 1.36, -0.41, 0.06, 1.32)
    }
    for (let i = -1; i <= 1; i++) {
      const h = i === 0 ? 1.14 : 1.7
      k.ball(bronze, i, h + 0.18, 0, 0.36)
      k.ball(bronze, i, h * 0.7, 0, 0.51, h * 0.56, 0.36)
      for (const s of [-1, 1]) {
        k.box(bronze, i + s * 0.13, h * 0.29, 0, 0.17, h * 0.57, 0.2)
        k.box(
          bronze,
          i + s * 0.34,
          h * 0.71,
          0,
          0.13,
          h * 0.47,
          0.16,
          0,
          s * 0.46,
        )
      }
    }
    if (/Chek|Family/.test(title))
      k.box(bronze, 0.56, 0.47, 0.43, 0.52, 0.65, 0.38)
  }
}

function room(k, title) {
  const care = /Baby|Family|Changing/i.test(title),
    bath = /Toilet|Shower|Powder/i.test(title)
  const c = care ? 0xe69379 : bath ? aqua : wood
  k.box(0xece6dd, 0, 0.06, 0, 3.4, 0.12, 2.7)
  k.box(c, 0, 1.31, -1.29, 3.4, 2.62, 0.12)
  for (const side of [-1, 1]) {
    k.box(white, side * 1.64, 1.31, 0, 0.12, 2.62, 2.7)
    k.box(c, side * 1.14, 1.1, 1.29, 1, 2.2, 0.12)
  }
  if (care || bath) {
    k.box(0xe1f3f1, 0, 2.7, 0, 3.47, 0.18, 2.88)
    k.box(c, 0, 2.4, 1.29, 1.36, 0.42, 0.12)
    k.box(c, 0, 1.3, 0, 1.54, 2.6, 0.13)
    k.box(white, 0, 2.44, 1.37, 0.72, 0.47, 0.04)
    k.ball(c, 0, 2.53, 1.4, 0.14, 0.14, 0.04)
    k.box(c, 0, 2.35, 1.4, 0.23, 0.16, 0.04)
    return
  } else
    for (const x of [-0.71, 0.71]) {
      k.box(0x345d60, x, 0.16, 0, 1.04, 0.08, 1.84)
      k.box(gold, x, 0.21, -0.63, 0.91, 0.03, 0.09)
    }
}

function model(p) {
  const { title: t, kind } = p
  if (!['fun', 'poi', 'wc', 'food', 'retail', 'lounge'].includes(kind)) return
  const k = new Kit()
  if (/^Pillar /.test(t)) {
    k.cyl(silver, 0, 1.92, 0, 0.9, 3.84)
    k.cyl(dark, 0, 0.24, 0, 1, 0.48)
    k.cyl(gold, 0, 3, 0, 0.94, 0.63)
    k.cyl(white, 0, 2.62, 0, 0.94, 0.09)
  } else if (t === 'Viewing Mall') {
    for (const x of [-1.18, 1.18]) {
      k.box(silver, x, 0.36, 0, 1.9, 0.12, 0.16)
      for (const side of [-1, 1]) {
        const u = x + side * 0.47
        k.box(red, u, 0.5, 0, 0.87, 0.17, 0.69)
        k.box(red, u, 0.92, 0.32, 0.87, 0.91, 0.17, 0, 0.18)
        k.cyl(dark, u, 0.18, 0, 0.09, 0.36)
      }
    }
  } else if (t === 'Fit&Fun Zone') {
    for (const x of [-1.83, 0, 1.83]) {
      k.cyl(0xff7821, x, 0.14, 0, 1.79, 0.28)
      k.cyl(ink, x, 0.29, 0, 1.46, 0.04)
      for (let i = -4; i <= 4; i++)
        k.cyl(
          0xff7821,
          x + 0.82 * sin(i * 0.51),
          1.35,
          -0.82 * cos(i * 0.51),
          0.075,
          2.65,
        )
      k.box(red, x, 2.65, -0.38, 0.13, 0.11, 0.93)
      k.cyl(ink, x, 2.42, 0, 0.044, 0.45)
      k.ball(red, x, 1.67, 0, 0.53, 1.21, 0.53)
    }
  } else if (t === 'Gym') {
    for (const x of [-0.77, 0.77]) {
      k.box(dark, x, 0.2, 0, 1.19, 0.39, 2.36)
      k.box(ink, x, 0.41, 0, 0.93, 0.05, 2.13)
      for (const s of [-1, 1])
        k.box(silver, x + s * 0.52, 0.91, -0.82, 0.07, 1.21, 0.08)
      k.box(aqua, x, 1.5, -0.82, 1.15, 0.28, 0.29)
    }
  } else if (/Locker/.test(t)) {
    for (let i = -2; i <= 2; i++)
      for (let j = 0; j < 4; j++) {
        k.box(
          i === 0 ? dark : aqua,
          i * 0.55,
          0.28 + j * 0.56,
          0,
          0.53,
          0.54,
          0.65,
        )
        k.box(white, i * 0.55 + 0.15, 0.29 + j * 0.56, 0.33, 0.07, 0.13, 0.02)
      }
  } else if (
    kind === 'food' ||
    kind === 'retail' ||
    /Transit Hotel|Suite|YOTEL/.test(t)
  )
    counter(k, t)
  else if (
    kind === 'wc' ||
    /Baby Care|Accessible|Family Room|Prayer Room|Calm Room|Meditation|Showers/i.test(
      t,
    )
  )
    room(k, t)
  else if (t === 'Smoking Area') {
    k.cyl(silver, 0, 0.52, 0, 0.52, 1.04)
    k.cyl(ink, 0, 1.05, 0, 0.44, 0.04)
    k.box(wood, 0, 0.49, -0.73, 2.22, 0.15, 0.52)
    for (const x of [-0.89, 0.89]) k.box(dark, x, 0.22, -0.73, 0.12, 0.44, 0.45)
  } else if (/Play Area|Bears Hideout/.test(t)) playground(k, p)
  else if (/Free internet|Laptop access/.test(t))
    internet(k, t === 'Laptop access')
  else if (/ATM|Postal|Charging station|FITV|vCEA|News and financial/.test(t))
    kiosk(k, t)
  else if (
    /Concierge|Information|Changer|Lost and Found|Baggage Storage|Refund|Changi Rewards|Clinic|Early Check-In|Transfer [A-F]$|Free Singapore Tour|reservations counter|Customs/i.test(
      t,
    )
  )
    counter(k, t)
  else if (
    kind === 'lounge' ||
    /Rest area|Lounge|Movie Theatre|Shaw Theatres/i.test(t)
  )
    lounge(k, t)
  else if (/Koi pond|Swimming|Arrival garden|Steel in Bloom|Vivarium/.test(t))
    garden(k, t)
  else if (
    /Flap Pix|Immersive Wall|Singapore Rojak|Rhythm of Nature|Memory of Lived Space|ST3PS|Experience Studio/.test(
      t,
    )
  )
    exhibit(k, t)
  else if (
    /Spirit of Man|Coming Home|Saga Seed|Birds in Flight|Flora Inspiration|Vessel|Daisy|Chandelier|Les Oiseaux|Hey, Ah Chek|Travelling Family/.test(
      t,
    )
  )
    sculpture(k, t)
  else if (/Art Activities|Entertainment Corner/.test(t)) {
    for (let i = -1; i <= 1; i++) {
      const c = [red, gold, aqua][i + 1]
      k.box(c, i, 0.48, 0, 0.85, 0.96, 0.76)
      k.box(white, i, 1, 0, 0.94, 0.08, 0.9)
      if (t === 'Art Activities') k.cyl(c, i, 1.12, 0, 0.51, 0.16)
      else {
        k.box(c, i, 1.5, -0.27, 0.87, 1, 0.31)
        k.box(ink, i, 1.52, -0.1, 0.73, 0.69, 0.07)
        k.box(screen, i, 1.52, -0.05, 0.63, 0.51, 0.04)
        k.ball(red, i, 1.11, 0.21, 0.13)
      }
    }
  } else return
  return k
}

export function amenities(
  k,
  points,
  available,
  space,
  placed,
  support,
  entrySpace,
  clear,
) {
  const bounds = new T.Box3(),
    part = new T.Box3(),
    transform = new T.Matrix4()
  for (const p of points) {
    const item = model(p)
    if (!item) continue
    bounds.makeEmpty()
    for (const [g, parts] of item.parts) {
      if (!g.boundingBox) g.computeBoundingBox()
      for (const [m] of parts)
        bounds.union(part.copy(g.boundingBox).applyMatrix4(m))
    }
    const side = transit(p.level, p.x, p.z)
    const desk = p.title === 'Free internet'
    const bathroom = p.kind === 'wc' || /Baby care|Accessible/i.test(p.title)
    // Try the map position first. Keep small rooms close to their entrances.
    const limit = /^Pillar /.test(p.title)
      ? 0
      : desk ||
          p.title === 'Play Area' ||
          (p.kind === 'wc' && !support(p.x, p.z))
        ? 13
        : p.kind === 'wc' || /Baby|Accessible/i.test(p.title)
          ? 12
          : 11
    const width = bounds.max.x - bounds.min.x,
      depth = bounds.max.z - bounds.min.z
    const center = bounds.getCenter(new T.Vector3())
    function fits(x, z, rx, rz) {
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          const a = x + u * rx,
            b = z + v * rz
          if (!available(a, b) || transit(p.level, a, b) !== side) return false
        }
      return true
    }
    search: for (let ring = 0; ring <= limit; ring++)
      for (let i = 0; i < Math.max(1, ring * 6); i++) {
        const a = i * 2.4,
          x = p.x + ring * 0.1 * cos(a),
          z = p.z + ring * 0.1 * sin(a)
        if (
          !space(x, z, 0.04) ||
          !available(x, z) ||
          transit(p.level, x, z) !== side
        )
          continue
        for (const scale of [0.1, 0.08, 0.067])
          for (const turn of bathroom ? [0, 1, 2, 3] : [0, 1]) {
            const rx = ((turn % 2 ? depth : width) * scale) / 2 + 0.025
            const rz = ((turn % 2 ? width : depth) * scale) / 2 + 0.025
            if (!space(x, z, rx, rz)) continue
            if (
              desk &&
              (!space(x, z, rx + (turn ? 0.19 : 0), rz + (turn ? 0 : 0.19)) ||
                !available(
                  x + (turn ? rx + 0.14 : 0),
                  z + (turn ? 0 : rz + 0.14),
                ))
            )
              continue
            if (
              placed.some(
                (f) =>
                  Math.abs(f.x - x) < f.rx + rx &&
                  Math.abs(f.z - z) < f.rz + rz,
              )
            )
              continue
            if (!fits(x, z, rx, rz)) continue
            let entrance
            if (
              placed.some(
                (q) =>
                  q.approach &&
                  Math.abs(q.approach.x - x) < rx + 0.155 &&
                  Math.abs(q.approach.z - z) < rz + 0.155,
              )
            )
              continue
            if (bathroom) {
              const yaw = (turn * pi) / 2,
                dx = sin(yaw),
                dz = cos(yaw)
              const a = x + dx * 1.35 * scale,
                b = z + dz * 1.35 * scale
              let ok = true
              for (let j = 0; j <= 13; j++) {
                const u = a + dx * j * 0.02,
                  v = b + dz * j * 0.02
                if (
                  !entrySpace(u, v, 0.05) ||
                  !clear(u, v) ||
                  transit(p.level, u, v) !== side
                ) {
                  ok = false
                  break
                }
              }
              if (!ok) continue
              entrance = {
                scale,
                yaw,
                approach: { x: a + dx * 0.14, z: b + dz * 0.14 },
                entry: (u, v) =>
                  (u - a) * dx + (v - b) * dz > -0.68 * scale &&
                  Math.abs((u - a) * dz - (v - b) * dx) < 0.42 * scale,
              }
            }
            transform
              .makeRotationY((turn * pi) / 2)
              .scale(new T.Vector3(scale, bathroom ? 0.1 : scale, scale))
            const offset = center.applyMatrix4(transform)
            transform.setPosition(x - offset.x, 0.026, z - offset.z)
            for (const [g, parts] of item.parts) {
              if (!k.parts.has(g)) k.parts.set(g, [])
              for (const [m, c] of parts)
                k.parts.get(g).push([m.premultiply(transform), c])
            }
            placed.push({ p, x, z, rx, rz, ...entrance })
            break search
          }
      }
  }
}
