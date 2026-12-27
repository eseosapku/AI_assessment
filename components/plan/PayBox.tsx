'use client'

import { type KeyboardEvent, type ReactNode } from 'react'
import { Building2, CreditCard, Hash, Landmark, Loader2, QrCode, Smartphone } from 'lucide-react'
import type { Pay } from './usePay'

const ICON: Record<string, typeof CreditCard> = { card: CreditCard, momo: Smartphone, mpesa: Smartphone, bank: Landmark, ussd: Hash, account: Building2, nqr: QrCode }

function radioKeys(e: KeyboardEvent<HTMLElement>) {
  const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
  if (!(e.key in step)) return
  const opts = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'))
  const at = opts.indexOf(document.activeElement as HTMLButtonElement)
  const to = opts[((at < 0 ? 0 : at + step[e.key]) + opts.length) % opts.length]
  e.preventDefault()
  to.focus()
  to.click()
}

/** The price, the ways to pay and the one button. What happens to the money is said right under it. */
export function PayBox({ pay, children, disabled = false }: { pay: Pay; children?: ReactNode; disabled?: boolean }) {
  return (
    <div className="pl-pay">
      <p className="pl-price">
        {pay.price ? (
          <>
            {pay.was && <s>{pay.was}</s>}
            <b>{pay.price}</b>
            <span>{pay.renews ? 'a month' : 'for 30 days'}</span>
          </>
        ) : pay.priceFailed ? (
          <span role="alert">
            The price didn’t load.{' '}
            <button type="button" className="pl-lnk" onClick={pay.retryPrice}>Try again</button>
          </span>
        ) : (
          <>
            <i className="pl-psk" aria-hidden="true" />
            <span className="sr-only" role="status">Loading the price</span>
          </>
        )}
      </p>

      <div className="pl-ways" role="radiogroup" aria-label="How to pay" onKeyDown={radioKeys}>
        {pay.methods.map((m) => {
          const Icon = ICON[m.id] ?? CreditCard
          const on = m.id === pay.method
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className="pl-way" onClick={() => pay.setMethod(m.id)}>
              <Icon aria-hidden="true" />
              <span>
                <b>{m.label}</b>
                {(on || pay.methods.length < 3) && <small>{m.description}</small>}
              </span>
              <i aria-hidden="true" />
            </button>
          )
        })}
      </div>

      {pay.error && <p className="pl-err" role="alert">{pay.error}</p>}

      <button type="button" className="pl-go" onClick={() => void pay.pay()} disabled={disabled || pay.starting || !pay.price} aria-busy={pay.starting || undefined}>
        {pay.starting ? (
          <>
            <Loader2 className="pl-spin" aria-hidden="true" />
            Opening the checkout
          </>
        ) : pay.price ? (
          `Pay ${pay.price}`
        ) : (
          'Pay'
        )}
      </button>
      <p className="pl-fine">
        {pay.renews ? 'Taken again each month. ' : 'One payment. It never renews by itself. '}
        Paid safely through Flutterwave.
      </p>
      {children}
    </div>
  )
}
