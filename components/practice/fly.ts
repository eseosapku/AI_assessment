import { calm } from '@/components/studylab/gapmap/motion'

const EASE = 'cubic-bezier(.2,.8,.2,1)'

/**
 * The signature: a chapter's tile flies from the grid and settles on the paper
 * as a line. Transform and opacity only; skipped when motion is reduced, or
 * when the line is off screen (the phone's closed paper bar).
 */
export function fly(fromCard: HTMLElement, paper: HTMLElement | null, chapterId: number) {
  const li = paper?.querySelector<HTMLElement>(`[data-line="${chapterId}"]`)
  const to = li?.querySelector<HTMLElement>('.pb-tile')
  const from = fromCard.querySelector<HTMLElement>('.pb-tile')
  if (!li || !to || !from || calm()) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!a.width || !b.width || b.bottom < 0 || b.top > window.innerHeight) return
  const g = from.cloneNode(true) as HTMLElement
  g.classList.add('pb-flyer')
  Object.assign(g.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` })
  g.style.setProperty('--t', `${a.width}px`)
  document.body.appendChild(g)
  li.style.opacity = '0'
  const dx = b.left - a.left
  const dy = b.top - a.top
  const sc = b.width / a.width
  const an = g.animate(
    [
      { transform: 'translate(0,0) scale(1)' },
      { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 28}px) scale(${((1 + sc) / 2) * 1.04})`, offset: 0.55 },
      { transform: `translate(${dx}px,${dy}px) scale(${sc})` },
    ],
    { duration: 520, easing: 'cubic-bezier(.3,.7,.25,1)' },
  )
  an.onfinish = () => {
    li.style.opacity = ''
    li.querySelector('.pb-tl-t')?.animate([{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE })
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 }).onfinish = () => g.remove()
  }
  an.oncancel = () => {
    li.style.opacity = ''
    g.remove()
  }
}
