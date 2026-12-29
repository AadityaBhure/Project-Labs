/*
 * Patience, the old game for one: seven piles, built downwards in turns of red and black, and four homes built up
 * from the ace. One card is turned at a time, and the pack may be gone through as often as one likes. No browser.
 */

/** 0 to 51: thirteen of each of spades, hearts, clubs and diamonds, from the ace up. */
export type Card = number
export const suit = (c: Card) => Math.floor(c / 13)
export const rank = (c: Card) => c % 13
const red = (c: Card) => suit(c) % 2 === 1

/** `shut` is how many cards of a pile lie face down. */
export interface Layout {
  stock: Card[]
  waste: Card[]
  homes: Card[][]
  piles: { cards: Card[]; shut: number }[]
}
export type Spot = { on: 'stock' | 'waste' } | { on: 'home'; at: number } | { on: 'pile'; at: number; from: number }

export function createPatience(chance: () => number = Math.random, saved?: Layout) {
  let now: Layout
  let past: string[] = []
  let moves = 0

  function deal() {
    const pack = Array.from({ length: 52 }, (_, i) => i)
    for (let i = 51; i > 0; i--) {
      const k = Math.floor(chance() * (i + 1))
      ;[pack[i], pack[k]] = [pack[k], pack[i]]
    }
    now = { stock: [], waste: [], homes: [[], [], [], []], piles: Array.from({ length: 7 }, (_, i) => ({ cards: pack.splice(0, i + 1), shut: i })) }
    now.stock = pack
    past = []
    moves = 0
  }
  if (saved && sound(saved)) now = saved
  else deal()

  const keep = () => {
    past.push(JSON.stringify(now!))
    if (past.length > 400) past.shift()
    moves++
  }
  const top = (cards: Card[]) => cards[cards.length - 1]

  /** What would be lifted from there. */
  function lifted(s: Spot): Card[] {
    if (s.on === 'waste') return now.waste.slice(-1)
    if (s.on === 'home') return now.homes[s.at].slice(-1)
    if (s.on === 'pile') {
      const p = now.piles[s.at]
      return s.from >= p.shut ? p.cards.slice(s.from) : []
    }
    return []
  }
  function fits(cards: Card[], to: Spot): boolean {
    if (!cards.length) return false
    const first = cards[0]
    if (to.on === 'home') {
      const home = now.homes[to.at]
      return cards.length === 1 && (home.length ? suit(top(home)) === suit(first) && rank(first) === rank(top(home)) + 1 : rank(first) === 0)
    }
    if (to.on !== 'pile') return false
    const { cards: pile } = now.piles[to.at]
    return pile.length ? red(top(pile)) !== red(first) && rank(first) === rank(top(pile)) - 1 : rank(first) === 12
  }
  function move(from: Spot, to: Spot): boolean {
    const cards = lifted(from)
    if (!fits(cards, to) || (from.on === to.on && 'at' in from && 'at' in to && from.at === to.at)) return false
    keep()
    if (from.on === 'waste') now.waste.pop()
    else if (from.on === 'home') now.homes[from.at].pop()
    else if (from.on === 'pile') {
      const p = now.piles[from.at]
      p.cards.length = from.from
      if (p.shut && p.shut === p.cards.length) p.shut--
    }
    if (to.on === 'home') now.homes[to.at].push(...cards)
    else if (to.on === 'pile') now.piles[to.at].cards.push(...cards)
    return true
  }
  /** Where a card goes by itself when it is only pressed: home first, then onto a pile, and a king to an empty place. */
  function best(from: Spot): Spot | null {
    const cards = lifted(from)
    if (!cards.length) return null
    if (from.on !== 'home') for (let at = 0; at < 4; at++) if (fits(cards, { on: 'home', at })) return { on: 'home', at }
    const places = now.piles.map((p, at) => ({ at, empty: !p.cards.length })).filter(({ at }) => !(from.on === 'pile' && from.at === at) && fits(cards, { on: 'pile', at, from: 0 }))
    // Moving a whole pile from one empty place to another changes nothing.
    const found = places.find((p) => !p.empty) ?? (from.on === 'pile' && from.from === 0 ? undefined : places[0])
    return found ? { on: 'pile', at: found.at, from: 0 } : null
  }
  /** One card from the pack, or the pack turned over again. */
  function turn(): boolean {
    if (!now.stock.length && !now.waste.length) return false
    keep()
    if (now.stock.length) now.waste.push(now.stock.pop()!)
    else {
      now.stock = now.waste.reverse()
      now.waste = []
    }
    return true
  }
  return {
    deal, lifted, fits, move, best, turn,
    back(): boolean {
      const was = past.pop()
      if (!was) return false
      now = JSON.parse(was) as Layout
      moves++
      return true
    },
    /** The next card that can go home when everything lies open, so that the end plays itself. */
    ending(): [Spot, Spot] | null {
      if (now.piles.some((p) => p.shut) || now.stock.length || now.waste.length > 1) return null
      const from: Spot[] = [...(now.waste.length ? [{ on: 'waste' } as Spot] : []), ...now.piles.flatMap((p, at): Spot[] => (p.cards.length ? [{ on: 'pile', at, from: p.cards.length - 1 }] : []))]
      for (const f of from) for (let at = 0; at < 4; at++) if (fits(lifted(f), { on: 'home', at })) return [f, { on: 'home', at }]
      return null
    },
    get now() { return now },
    get moves() { return moves },
    get won() { return now.homes.every((h) => h.length === 13) },
  }
}
export type Patience = ReturnType<typeof createPatience>

/** Whether what was stored is a whole pack. */
function sound(l: Layout): boolean {
  try {
    const all = [...l.stock, ...l.waste, ...l.homes.flat(), ...l.piles.flatMap((p) => p.cards)]
    return l.homes.length === 4 && l.piles.length === 7 && all.length === 52 && new Set(all).size === 52 && all.every((c) => Number.isInteger(c) && c >= 0 && c < 52) && l.piles.every((p) => p.shut >= 0 && p.shut <= Math.max(0, p.cards.length - 1))
  } catch {
    return false
  }
}
