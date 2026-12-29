/* The panel of every single setting: groups that open, a slider for each, and a way back to the usual. */

import type { Changes, Fine } from './fine.ts'
import { FINE, position, valueAt } from './fine.ts'

/** Settings that belong to the clock. They have no usual value to go back to. */
export interface Direct {
  label: string
  min: number
  max: number
  step: number
  get(): number
  set(position: number): void
  show(): string
}
export interface Holder {
  changes(): Changes
  /** What a setting is now, if nobody touched it. */
  live(key: string): number
  /** Undefined gives it back to the weather or to the usual. `done` is false while the slider is still moving. */
  set(key: string, value: number | undefined, done: boolean): void
  reset(): void
  direct: Direct[]
}

export function createAdvanced({ changes, live, set, reset, direct }: Holder) {
  const box = Object.assign(document.createElement('details'), { className: 'fine' })
  box.innerHTML = `<summary>Advanced</summary>
    <p class="help">What you move stays where you put it. The rest follows the weather and the world.</p>
    <div class="fine__top"><input type="search" placeholder="Find a setting" aria-label="Find a setting"><button type="button" hidden>Reset all</button></div>
    <p class="help" role="status" hidden>Nothing has that name.</p>`
  const search = box.querySelector('input')!
  const [none, clear] = [box.querySelector<HTMLElement>('[role=status]')!, box.querySelector('button')!]
  const rows: { fine: Fine; group: Group; row: HTMLElement; input: HTMLInputElement; output: HTMLOutputElement; back: HTMLButtonElement; held: boolean }[] = []
  interface Group { box: HTMLDetailsElement; count: HTMLElement; name: string; opened: boolean }
  const groups: Group[] = []
  const clocks: (() => void)[] = []

  function slider(label: string, min: number, max: number, step: number) {
    const row = Object.assign(document.createElement('div'), { className: 'fine__row' })
    row.innerHTML = '<label><span></span><output></output><input type="range"></label><button type="button" hidden>Reset</button>'
    row.querySelector('span')!.textContent = label
    const input = row.querySelector('input')!
    Object.assign(input, { min, max, step })
    const back = row.querySelector('button')!
    back.setAttribute('aria-label', `Reset: ${label}`)
    return { row, input, output: row.querySelector('output')!, back }
  }

  for (const { name, about, items } of FINE) {
    const own = document.createElement('details')
    own.innerHTML = '<summary><span></span> <small></small></summary>'
    own.querySelector('span')!.textContent = name
    const group: Group = { box: own, count: own.querySelector('small')!, name: name.toLowerCase(), opened: false }
    groups.push(group)
    if (about) own.append(Object.assign(document.createElement('p'), { className: 'help', textContent: about }))
    if (own === groups[0].box) {
      for (const d of direct) {
        const { row, input, output } = slider(d.label, d.min, d.max, d.step)
        input.addEventListener('input', () => {
          d.set(Number(input.value))
          output.textContent = d.show()
        })
        input.addEventListener('change', () => input.blur())
        clocks.push(() => {
          if (document.activeElement !== input) input.value = String(d.get())
          output.textContent = d.show()
        })
        own.append(row)
      }
    }
    for (const fine of items) {
      const it = { fine, group, held: false, ...slider(fine.label, fine.min, fine.max, fine.step) }
      it.input.addEventListener('input', () => {
        it.held = true
        const value = valueAt(fine, Number(it.input.value))
        it.output.textContent = fine.show(value)
        set(fine.key, value, false)
      })
      it.input.addEventListener('change', () => {
        it.held = false
        set(fine.key, valueAt(fine, Number(it.input.value)), true)
        // Or the walking keys would go on moving it.
        it.input.blur()
      })
      it.back.addEventListener('click', () => {
        it.back.blur()
        set(fine.key, undefined, true)
      })
      own.append(it.row)
      rows.push(it)
    }
    box.append(own)
  }

  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
    let any = false
    for (const g of groups) {
      const all = words.every((w) => g.name.includes(w))
      let found = 0
      for (const r of [...g.box.querySelectorAll<HTMLElement>('.fine__row')]) {
        const text = `${g.name} ${r.querySelector('span')!.textContent!.toLowerCase()}`
        r.hidden = !all && !words.every((w) => text.includes(w))
        if (!r.hidden) found++
      }
      g.box.hidden = !found
      any ||= found > 0
      if (words.length) {
        if (!g.box.dataset.found) g.opened = g.box.open
        g.box.dataset.found = 'yes'
        g.box.open = found > 0
      } else if (g.box.dataset.found) {
        delete g.box.dataset.found
        g.box.open = g.opened
      }
    }
    none.hidden = any
    write()
  })
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') search.blur()
  })
  clear.addEventListener('click', () => {
    clear.blur()
    reset()
  })

  /** Shows where everything stands now. Closed groups cost nothing. */
  function write() {
    const now = changes()
    clear.hidden = !Object.keys(now).length
    for (const g of groups) {
      const many = rows.filter((r) => r.group === g && r.fine.key in now).length
      g.count.textContent = many ? `${many} changed` : ''
    }
    if (!box.open) return
    if (groups[0].box.open) clocks.forEach((c) => c())
    for (const { fine, group, input, output, back, row, held } of rows) {
      if (!group.box.open || row.hidden || held) continue
      const own = fine.key in now
      const value = own ? now[fine.key] : live(fine.key)
      input.value = String(position(fine, value))
      output.textContent = fine.show(value)
      row.classList.toggle('own', own)
      back.hidden = !own
    }
  }
  box.addEventListener('toggle', write, true)
  return { box, write }
}
