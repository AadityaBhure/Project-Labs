/*
 * The stations on the dial. All but one are real, and sent out by the broadcasters themselves for anyone to hear;
 * nothing goes through this site. Each was tried in a page before it was listed: it has to be AAC, because live MP3
 * did not start in Edge, and it has to allow other pages to work on its sound, for the small speaker and the cabin.
 */

export interface Station {
  name: string
  from: string
  /** What stands on the dial. */
  short: string
  /** Where on the dial, MHz. These are not the places where they send on air. */
  at: number
  url: string | null
  home: string
  /** Louder or softer, in decibels, so that all of them are about as loud. */
  trim: number
}

const list: [name: string, from: string, short: string, url: string | null, home: string, trim: number][] = [
  ['Our own tunes', 'made on this page', 'Our own', null, '', 0],
  ['Radio Paradise, the mellow mix', 'California', 'Paradise', 'https://stream.radioparadise.com/mellow-128', 'https://radioparadise.com', -7],
  ['FIP', 'Paris', 'FIP', 'https://icecast.radiofrance.fr/fip-hifi.aac', 'https://www.radiofrance.fr/fip', 1],
  ['Radio Swiss Classic', 'Switzerland', 'Swiss Classic', 'https://stream.srg-ssr.ch/srgssr/rsc_de/aac/96', 'https://www.radioswissclassic.ch', 7],
  ['Radio Swiss Jazz', 'Switzerland', 'Swiss Jazz', 'https://stream.srg-ssr.ch/srgssr/rsj/aac/96', 'https://www.radioswissjazz.ch', 5],
  ['KCSM Jazz 91', 'California', 'KCSM', 'https://ice5.securenetsystems.net/KCSM', 'https://kcsm.org', 0],
  ['Smooth FM Bossa Nova', 'Portugal', 'Bossa Nova', 'https://stream-icy.rayo.pt/smobossa.aac', 'https://smoothfm.pt', -3],
  ['NovaBrasil FM', 'São Paulo', 'NovaBrasil', 'https://playerservices.streamtheworld.com/api/livestream-redirect/NOVABRASIL_SPAAC.aac', 'https://novabrasilfm.com.br', -1],
  ['FIP Monde', 'Paris', 'Monde', 'https://icecast.radiofrance.fr/fipworld-hifi.aac', 'https://www.radiofrance.fr/fip/radio-monde', 1],
  ['Radio Paradise, the world mix', 'California', 'World', 'https://stream.radioparadise.com/world-etc-128', 'https://radioparadise.com', -5],
  ['Radio Mirchi, in Hindi', 'San Francisco Bay', 'Mirchi', 'https://playerservices.streamtheworld.com/api/livestream-redirect/SFO_HIN_PSTAAC.aac', 'https://www.radiomirchi.com', 7],
  ['Humm FM, in Hindi', 'Auckland', 'Humm', 'https://mediaworks.streamguys1.com/humm_net_icy', 'https://www.rova.nz', -4],
  ['Radio Suravi, in Odia', 'Odisha', 'Suravi', 'https://dhkxi1xp7j48l.cloudfront.net/suravifmodisha.aac', '', -2],
  ['KEXP', 'Seattle', 'KEXP', 'https://kexp.streamguys1.com/kexp160.aac', 'https://www.kexp.org', -2],
  ['Classical KING, the evergreen channel', 'Seattle', 'KING', 'https://classicalking.streamguys1.com/evergreen-aac-128k', 'https://www.king.org', 0],
]

export const [LOW, HIGH] = [88, 108]
export const STATIONS: Station[] = list.map(([name, from, short, url, home, trim], i) => ({ name, from, short, url, home, trim, at: 88.6 + (18.8 * i) / (list.length - 1) }))
