'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { COUNTRIES, COUNTRY_GROUP_LABELS, COUNTRY_LIST, type CountryCode } from '@/lib/countries'
import { countryStep } from './model'

const GROUPS = (['international', 'africa'] as const).map((g) => ({ g, label: COUNTRY_GROUP_LABELS[g], list: COUNTRY_LIST.filter((c) => c.group === g) }))
const ORDER = GROUPS.flatMap((x) => x.list.map((c) => ({ code: c.code, name: c.name })))

/**
 * The country: a button that opens a list. The keys (arrows, Home, End, a letter) only move through the
 * list; a country is saved only when it is chosen (Enter, Space or a tap). A native select would save on
 * every arrow press, since a closed select changes as the keys move it.
 */
export default function CountryPicker({ value, pending, onChoose }: {
  value: CountryCode
  /** The country being saved: shown on the button meanwhile. */
  pending: CountryCode | null
  onChoose: (c: CountryCode) => void
}) {
  const uid = useId().replace(/:/g, '')
  const shown = pending ?? value
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<CountryCode>(shown)
  const wrapRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // Opened: the whole list comes into view (clear of a phone's bottom bar, by its scroll margin), and the focus
  // goes to the chosen country; after that the focus moves with the keys, and the list scrolls to keep it in view.
  useEffect(() => {
    const list = listRef.current
    if (open && list) list.scrollIntoView({ block: 'nearest' })
  }, [open])
  useEffect(() => {
    if (!open) return
    const opt = listRef.current?.querySelector<HTMLElement>(`[data-code="${at}"]`)
    opt?.focus({ preventScroll: true })
    opt?.scrollIntoView({ block: 'nearest' })
  }, [open, at])

  // A click anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [open])

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) btnRef.current?.focus()
  }
  const choose = (c: CountryCode) => {
    close(true)
    if (c !== shown && !pending) onChoose(c)
  }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      return close(true)
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      return choose(at)
    }
    if (e.key === 'Tab') return setOpen(false)
    const to = countryStep(ORDER, at, e.key)
    if (!to) return
    e.preventDefault()
    setAt(to as CountryCode)
  }

  return (
    <div ref={wrapRef} className="st-cwrap" onBlur={(e) => { if (open && !wrapRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false) }}>
      <button
        ref={btnRef}
        id={`${uid}-b`}
        type="button"
        className="st-cbtn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-busy={!!pending || undefined}
        aria-label={`Country: ${COUNTRIES[shown]?.name ?? shown}. Change`}
        onClick={() => {
          if (open) return close(false)
          setAt(shown)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) {
            e.preventDefault()
            setAt(shown)
            setOpen(true)
          }
        }}
      >
        <span>{COUNTRIES[shown]?.name ?? shown}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div ref={listRef} className="st-clist" role="listbox" aria-label="Country" onKeyDown={keys}>
          {GROUPS.map(({ g, label, list }) => (
            <div key={g} role="group" aria-labelledby={`${uid}-${g}`}>
              <span className="st-cl-h" id={`${uid}-${g}`}>{label}</span>
              {list.map((c) => (
                <div
                  key={c.code}
                  data-code={c.code}
                  role="option"
                  aria-selected={c.code === shown}
                  tabIndex={c.code === at ? 0 : -1}
                  className="st-co"
                  onClick={() => choose(c.code)}
                  onFocus={() => { if (c.code !== at) setAt(c.code) }}
                >
                  <span>{c.name}</span>
                  {c.code === shown && <Check aria-hidden="true" />}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
