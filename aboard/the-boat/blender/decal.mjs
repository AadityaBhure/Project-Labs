/*
 * Draws the sheet of pictures for the boat: dials, the chart, book backs and printed cloth. All of it is our own.
 *
 *   node aboard/the-boat/blender/decal.mjs <folder for passing files>
 *
 * It writes decal.svg next to this file and, with Edge and ffmpeg, ../shared/materials/decal.webp.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
let seed = 1948
const chance = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const between = (a, b) => a + (b - a) * chance()
const n = (v) => +v.toFixed(1)
const out = []
const put = (...s) => out.push(...s)
const at = (x, y, w, h, draw) => {
  put(`<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`)
  draw(w, h)
  put('</svg>')
}
const text = (x, y, size, words, more = '') => put(`<text x="${n(x)}" y="${n(y)}" font-size="${size}" ${more}>${words}</text>`)
const round = (c, r, a) => [c + r * Math.sin(a), c - r * Math.cos(a)]
const tick = (c, a, r0, r1, wide, colour) => {
  const [x0, y0] = round(c, r0, a)
  const [x1, y1] = round(c, r1, a)
  put(`<path d="M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}" stroke="${colour}" stroke-width="${wide}"/>`)
}

// a clock with Roman numerals
at(0, 0, 256, 256, () => {
  put('<rect width="256" height="256" fill="#ece4cf"/>')
  const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
  for (let i = 0; i < 60; i++) tick(128, (i * Math.PI) / 30, i % 5 ? 114 : 110, 120, i % 5 ? 1.2 : 3, '#1d1a16')
  put('<circle cx="128" cy="128" r="121" fill="none" stroke="#1d1a16" stroke-width="1.4"/>')
  roman.forEach((word, i) => put(`<g transform="rotate(${i * 30} 128 128)"><text x="128" y="45" font-size="25" font-family="Georgia,serif" fill="#1d1a16">${word}</text></g>`))
  text(128, 172, 9, 'EIGHT DAYS', 'font-family="Georgia,serif" fill="#1d1a16" letter-spacing="1"')
})

// a barometer, spare
at(256, 0, 256, 256, () => {
  put('<rect width="256" height="256" fill="#ece4cf"/>')
  for (let i = 0; i <= 50; i++) tick(128, -2.3 + (i * 4.6) / 50, i % 10 ? 106 : 98, 116, i % 10 ? 1.2 : 3, '#1d1a16')
  ;['Storm', 'Rain', 'Change', 'Fair', 'Dry'].forEach((word, i) => put(`<g transform="rotate(${-100 + i * 50} 128 128)"><text x="128" y="52" font-size="17" font-family="Georgia,serif" fill="#1d1a16">${word}</text></g>`))
})

// the card of the compass
at(512, 0, 256, 256, () => {
  put('<rect width="256" height="256" fill="#111213"/>')
  for (let i = 0; i < 72; i++) tick(128, (i * Math.PI) / 36, i % 2 ? 114 : 108, 121, i % 6 ? 1.3 : 2.6, '#f1ecdc')
  for (let i = 0; i < 12; i++) if (i % 3) put(`<g transform="rotate(${i * 30} 128 128)"><text x="128" y="38" font-size="17" fill="#f1ecdc">${i * 3}</text></g>`)
  'NESW'.split('').forEach((word, i) => put(`<g transform="rotate(${i * 90} 128 128)"><text x="128" y="42" font-size="30" font-weight="700" fill="${i ? '#f1ecdc' : '#e8503a'}">${word}</text></g>`))
  for (let i = 0; i < 8; i++) {
    const long = i % 2 ? 46 : 78
    put(`<g transform="rotate(${i * 45} 128 128)"><path d="M128 ${128 - long}L137 119L128 128Z" fill="#f1ecdc"/><path d="M128 ${128 - long}L119 119L128 128Z" fill="${i ? '#7d7a70' : '#e8503a'}"/></g>`)
  }
})

const dial = (x, y, size, marks, from, to, names, title, unit, red) =>
  at(x, y, size, size, () => {
    const c = size / 2
    put(`<rect width="${size}" height="${size}" fill="#15171a"/>`)
    const angle = (t) => from + (to - from) * t
    if (red) {
      const [x0, y0] = round(c, c * 0.86, angle(red[0]))
      const [x1, y1] = round(c, c * 0.86, angle(red[1]))
      put(`<path d="M${n(x0)} ${n(y0)}A${n(c * 0.86)} ${n(c * 0.86)} 0 0 1 ${n(x1)} ${n(y1)}" fill="none" stroke="#c8382a" stroke-width="${c * 0.08}"/>`)
    }
    const small = marks * 5
    for (let i = 0; i <= small; i++) tick(c, angle(i / small), i % 5 ? c * 0.83 : c * 0.76, c * 0.92, i % 5 ? c * 0.014 : c * 0.03, '#efeadd')
    names.forEach((word, i) => {
      const [tx, ty] = round(c, c * 0.6, angle(i / (names.length - 1)))
      text(tx, ty + c * 0.07, c * 0.2, word, 'fill="#efeadd" font-weight="500"')
    })
    text(c, c * 1.42, c * 0.15, title, 'fill="#efeadd"')
    if (unit) text(c, c * 1.6, c * 0.12, unit, 'fill="#a9a599"')
  })
dial(768, 0, 256, 12, -2.1, 2.1, ['0', '2', '4', '6', '8', '10', '12'], 'Knots')
dial(0, 256, 192, 5, -2.1, -2.1 + (3.8 * 2500) / 2400, ['0', '5', '10', '15', '20', '25'], 'Engine', 'turns x 100', [0.88, 1])
const fixed = (x, names, title, needle, red) => {
  dial(x, 256, 192, 4, -1.5, 1.5, names, title, '', red)
  at(x, 256, 192, 192, () => {
    const a = -1.5 + 3 * needle
    tick(96, a, -14, 74, 4, '#e8503a')
    put('<circle cx="96" cy="96" r="9" fill="#2b2d30"/>')
  })
}
fixed(192, ['0', '3', '6'], 'Oil', 0.56, [0, 0.18])
fixed(384, ['40', '80', '120'], 'Water', 0.47, [0.82, 1])
fixed(576, ['−', '0', '+'], 'Amps', 0.6)
fixed(768, ['E', '½', 'F'], 'Fuel', 0.78, [0, 0.12])

// a chart of islands that do not exist
at(0, 448, 512, 384, (w, h) => {
  put(`<rect width="${w}" height="${h}" fill="#e9e3d0"/><rect x="14" y="14" width="${w - 28}" height="${h - 28}" fill="#dce6e4" stroke="#4a4638" stroke-width="1.4"/><rect x="19" y="19" width="${w - 38}" height="${h - 38}" fill="none" stroke="#4a4638" stroke-width=".6"/>`)
  for (let i = 0; i < 24; i++) put(`<rect x="${14 + i * 20.17}" y="14" width="10" height="5" fill="#4a4638"/><rect x="${14 + i * 20.17}" y="${h - 19}" width="10" height="5" fill="#4a4638"/>`)
  for (let x = 110; x < w - 20; x += 96) put(`<path d="M${x} 19V${h - 19}" stroke="#6b7f86" stroke-width=".5"/>`)
  for (let y = 90; y < h - 20; y += 80) put(`<path d="M19 ${y}H${w - 19}" stroke="#6b7f86" stroke-width=".5"/>`)
  const island = (x, y, r, rough) => {
    const wave = Array.from({ length: 5 }, () => [between(0, 6.3), between(0.5, 1)])
    const line = (grow) =>
      Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * 2 * Math.PI
        const q = r * grow * (1 + rough * wave.reduce((s, [p, k], j) => s + (k * Math.sin((j + 1) * a + p)) / (j + 1.5), 0))
        return `${n(x + q * Math.cos(a) * 1.25)} ${n(y + q * Math.sin(a))}`
      }).join('L')
    put(`<path d="M${line(1.75)}Z" fill="#c4dade" stroke="#7f9ea6" stroke-width=".6" stroke-dasharray="3 2"/><path d="M${line(1.35)}Z" fill="#a9cbd3" stroke="#7f9ea6" stroke-width=".6"/>`)
    put(`<path d="M${line(1)}Z" fill="#e6cf95" stroke="#4a4638" stroke-width="1.2"/>`)
    for (const k of [0.7, 0.45, 0.22]) put(`<path d="M${line(k)}Z" fill="none" stroke="#a98a4e" stroke-width=".6"/>`)
  }
  const islands = [[150, 130, 46, 0.32], [330, 250, 60, 0.3], [250, 90, 16, 0.4], [420, 110, 26, 0.35], [90, 280, 30, 0.35], [205, 300, 11, 0.4]]
  islands.forEach((i) => island(...i))
  for (let i = 0; i < 150; i++) {
    const x = between(30, w - 34)
    const y = between(32, h - 26)
    if (islands.every(([a, b, r]) => Math.hypot((x - a) / 1.25, y - b) > r * 1.5)) text(x, y, 6.5, Math.round(between(6, 88)), 'fill="#5a5f58"')
  }
  put(`<g transform="translate(445 300)" fill="none" stroke="#8a3a6a" stroke-width=".9"><circle r="38"/><circle r="29"/><path d="M0 -44V44M-44 0H44M-27 -27L27 27M-27 27L27 -27" stroke-width=".5"/></g><path d="M445 254l5 10h-10z" fill="#8a3a6a"/>`)
  put('<path d="M48 338L128 214L238 178L300 150L396 170" fill="none" stroke="#3b3b3b" stroke-width="1.3"/>')
  for (const [x, y] of [[128, 214], [238, 178], [300, 150]]) put(`<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="#3b3b3b"/>`)
  text(330, 253, 11, 'Long Island', 'fill="#4a4638" font-family="Georgia,serif" font-style="italic"')
  text(150, 133, 10, 'Heron Rock', 'fill="#4a4638" font-family="Georgia,serif" font-style="italic"')
  text(256, 48, 14, 'THE QUIET ISLANDS', 'fill="#4a4638" font-family="Georgia,serif" letter-spacing="2"')
  put('<g stroke="#b7ae92" stroke-width="1" opacity=".7"><path d="M170 0V384M341 0V384M0 192H512"/></g>')
})

// the front of the radio: a long dial, and cloth over the loudspeaker. Pages with a working radio draw the dial themselves
at(512, 448, 320, 192, () => {
  put('<rect width="320" height="192" fill="#efe6cf"/>')
  put('<rect x="102" y="97" width="116" height="60" rx="8" fill="#6f5136"/>')
  for (let y = 99; y < 157; y += 4) for (let x = 104; x < 217; x += 4) put(`<rect x="${x}" y="${y}" width="2.4" height="2.4" fill="${(x + y) % 8 ? '#c9a878' : '#a07c50'}"/>`)
  put('<rect x="102" y="97" width="116" height="60" rx="8" fill="none" stroke="#b08d4a" stroke-width="3"/>')
  text(43, 185, 8, 'Volume', 'fill="#5b4a33"')
  text(277, 185, 8, 'Tuning', 'fill="#5b4a33"')
  text(181, 177, 8, 'On', 'fill="#5b4a33"')
})
at(512, 448, 320, 192, () => {
  put('<rect x="13" y="13" width="294" height="74" rx="4" fill="#b08d4a"/><rect x="15" y="15" width="290" height="70" fill="#25211c"/><path d="M28 60H292" stroke="#f3d9a0" stroke-width="1"/>')
  for (let i = 0; i <= 44; i++) put(`<path d="M${28 + i * 6} 60v${i % 4 ? -5 : -12}" stroke="#f3d9a0" stroke-width="1"/>`)
  ;['88', '90', '92', '94', '96', '98', '100', '102', '104', '106', '108'].forEach((word, i) => text(28 + i * 26.4, 75, 10, word, 'fill="#f3d9a0"'))
  put('<path d="M172 22V80" stroke="#e8503a" stroke-width="2"/>')
})

// the phone while it sleeps
at(960, 256, 64, 137, () => {
  put('<rect width="64" height="137" fill="#050607"/><rect x="3" y="3" width="58" height="131" rx="5" fill="#0b1114"/>')
  text(32, 40, 15, '10:10', 'fill="#3a4a50"')
})

// a small painting of the sea
at(832, 448, 192, 144, () => {
  put('<defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#7ba0bd"/><stop offset=".55" stop-color="#e9d3b0"/><stop offset=".56" stop-color="#5f8792"/><stop offset="1" stop-color="#1f4654"/></linearGradient></defs><rect width="192" height="144" fill="url(#s)"/>')
  put('<circle cx="134" cy="62" r="9" fill="#fff0cf"/>')
  for (let i = 0; i < 70; i++) {
    const y = 82 + 62 * chance() ** 1.3
    const x = between(0, 190)
    const long = 3 + (y - 80) * 0.35
    put(`<path d="M${n(x)} ${n(y)}q${n(long / 2)} -2 ${n(long)} 0" stroke="${Math.abs(x - 132) < 16 ? '#f7e3bb' : chance() < 0.5 ? '#86aab0' : '#173a48'}" stroke-width="${n(0.6 + (y - 80) / 50)}" fill="none" opacity=".8"/>`)
  }
  put('<path d="M56 78L90 78L84 86L62 86Z" fill="#5b2f1c"/><path d="M72 76V38L92 74Z" fill="#f4ecd9"/><path d="M70 76V44L54 74Z" fill="#e8dcc2"/>')
})

// the backs of sixteen books
const cloths = ['#6d2320', '#1f3b57', '#2f4a35', '#8a6a3c', '#3c2a3f', '#a8482f', '#20272e', '#5d6b52', '#7a1f2c', '#2b5460', '#b79a63', '#40302a', '#234063', '#8d3b22', '#4a5a3a', '#59364a']
const titles = ['Tides', 'Knots', 'Stars', 'The Sea', 'Birds', 'Harbours', 'Weather', 'Sails', 'Islands', 'Pilotage', 'Whales', 'Songs', 'Engines', 'Cooking', 'Shells', 'Winds']
cloths.forEach((cloth, i) =>
  at(512 + i * 32, 640, 32, 192, () => {
    put(`<rect width="32" height="192" fill="${cloth}"/><path d="M0 16H32M0 22H32M0 160H32" stroke="#d8b463" stroke-width="1.6"/>`)
    put(`<text transform="translate(10.5 90) rotate(90)" font-size="17" font-family="Georgia,serif" fill="#e2c57f">${titles[i]}</text>`)
  }),
)

// printed cloth
at(0, 832, 192, 192, () => {
  put('<rect width="192" height="192" fill="#e8dfcb"/>')
  const spots = []
  for (let i = 0; i < 900 && spots.length < 34; i++) {
    const p = [between(8, 184), between(8, 184)]
    if (spots.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 27)) spots.push(p)
  }
  for (const [x, y] of spots) {
    const colour = ['#a5473a', '#355a78', '#c08a3e'][Math.floor(between(0, 3))]
    const turn = between(0, 360)
    put(`<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${n(between(0.8, 1.15))})"><path d="M0 0Q5 14 -2 22M1 12Q9 10 12 15Q5 18 1 12" stroke="#56704f" stroke-width="1.6" fill="#7d9670"/>`)
    for (let k = 0; k < 6; k++) put(`<ellipse cy="-6.4" rx="3.5" ry="5.6" transform="rotate(${k * 60})" fill="${colour}"/>`)
    put('<circle r="2.9" fill="#e6c368"/></g>')
  }
})
at(192, 832, 192, 192, () => {
  put('<rect width="192" height="192" fill="#5f7f9f"/>')
  for (let x = 0; x < 192; x += 24) put(`<rect x="${x}" width="3" height="192" fill="#dfe6e6"/><rect x="${x + 10}" width="1.4" height="192" fill="#86a3bb"/><rect x="${x + 16}" width="1.4" height="192" fill="#486988"/>`)
})
at(384, 832, 192, 192, () => {
  put('<rect width="192" height="192" fill="#d9cfb8"/>')
  const bands = [[8, 14, '#2d4a68'], [28, 5, '#a5473a'], [60, 24, '#2d4a68'], [92, 5, '#a5473a'], [124, 14, '#2d4a68'], [150, 5, '#a5473a'], [168, 14, '#2d4a68']]
  for (const [p, q, c] of bands) put(`<rect x="${p}" width="${q}" height="192" fill="${c}" opacity=".62"/><rect y="${p}" height="${q}" width="192" fill="${c}" opacity=".62"/>`)
  for (let i = -192; i < 192; i += 3) put(`<path d="M${i} 0l192 192" stroke="#fff" stroke-width=".7" opacity=".16"/>`)
})
// the cover of a magazine
at(576, 832, 144, 192, () => {
  put('<rect width="144" height="192" fill="#e9e2d2"/><rect y="46" width="144" height="146" fill="#4f7f92"/><rect y="118" width="144" height="74" fill="#23505f"/><path d="M34 122H112L100 138H46Z" fill="#7a3a20"/><path d="M72 118V60L108 114ZM69 118V70L42 114Z" fill="#f6efdf"/>')
  text(72, 33, 24, 'Slow Boats', 'font-weight="700" fill="#23505f" font-family="Georgia,serif"')
  text(72, 178, 9, 'Winter on the water', 'fill="#f6efdf"')
})
// words under the switches
at(720, 928, 304, 96, () => {
  put('<rect width="304" height="96" fill="#101113"/>')
  text(57, 28, 18, 'Cabin', 'fill="#efeadd"')
  text(158, 28, 18, 'Deck', 'fill="#efeadd"')
  text(258, 28, 18, 'Running', 'fill="#efeadd"')
  text(51, 73, 18, 'Wipers', 'fill="#efeadd"')
})

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" font-family="Segoe UI,Arial,sans-serif" text-anchor="middle"><rect width="1024" height="1024" fill="#77705f"/>\n${out.join('\n')}\n</svg>\n`
writeFileSync(join(here, 'decal.svg'), svg)
const temp = resolve(process.argv[2] ?? 'decal-temp')
mkdirSync(temp, { recursive: true })
writeFileSync(join(temp, 'decal.html'), `<!doctype html><body style="margin:0;background:#000">${svg}`)
try {
  execFileSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--disable-gpu', `--user-data-dir=${temp}/profile`, '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1024,1024', `--screenshot=${temp}/decal.png`, `file:///${temp.replaceAll('\\', '/')}/decal.html`], { stdio: 'ignore' })
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${temp}/decal.png`, '-vf', 'crop=1024:1024:0:0', '-c:v', 'libwebp', '-quality', '88', join(here, '..', 'shared', 'materials', 'decal.webp')])
} finally {
  rmSync(join(temp, 'profile'), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
