/**
 * "Save as PDF": a plain, printable copy of the results, opened in a new tab
 * with the print dialog up. Built from the results model, so the saved page
 * and the screen straight after a quiz print the same thing.
 */

import { describeSource } from '@/lib/question-source'
import { honestWrittenFeedback } from '@/lib/result-review'
import { GRADE_BOUNDARIES, type ResultsModel, type ResultsQuestion } from './model'

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

const LETTERS = 'ABCDEFGH'

function questionBlock(r: ResultsQuestion): string {
  const q = r.q
  const head = `<div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:10px;">
    <span style="font-size:11px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.06em;">Question ${esc(r.label)} · ${esc(r.topic)}</span>
    <span style="font-size:12px;font-weight:800;color:${r.status === 'right' ? '#15803d' : r.status === 'part' ? '#a16207' : '#b91c1c'};">${r.status === 'pending' ? 'Being marked' : `${r.earned}/${r.marks}`}</span></div>`
  const scenario = q.scenario ? `<p style="font-size:13px;color:#374151;margin-bottom:8px;">${esc(q.scenario)}</p>` : ''
  const stem = `<p style="font-size:14px;font-weight:600;color:#111827;margin-bottom:12px;white-space:pre-wrap;">${esc(q.question)}</p>`
  const passage = q.passage
    ? `<div style="background:#f9fafb;border-left:3px solid #d1d5db;padding:10px 14px;margin-bottom:12px;font-size:12.5px;color:#4b5563;white-space:pre-wrap;">${esc(q.passage)}</div>`
    : ''
  const source = describeSource(q.source)
  const sourceHtml = source ? `<p style="margin-top:10px;font-size:11px;color:#6b7280;font-weight:600;">Source: ${esc(source)}</p>` : ''
  const why = q.explanation
    ? `<div style="margin-top:12px;background:#fefce8;border-radius:8px;padding:10px 14px;font-size:13px;color:#713f12;"><strong>Why:</strong> ${esc(q.explanation)}</div>`
    : ''

  let body = ''
  if (r.kind === 'mcq') {
    body = (q.options ?? [])
      .map((opt, i) => {
        const right = i === Number(q.correct_answer)
        const mine = r.mcqAnswer === i
        const bg = right ? '#f0fdf4' : mine ? '#fef2f2' : '#f9fafb'
        const border = right ? '#86efac' : mine ? '#fca5a5' : '#e5e7eb'
        const tag = right && mine ? 'Your answer, right' : right ? 'Right answer' : mine ? 'Your answer' : ''
        return `<div style="padding:9px 12px;border:1px solid ${border};border-radius:8px;background:${bg};margin-bottom:6px;font-size:13px;color:#374151;"><strong>${LETTERS[i] ?? ''}</strong>&nbsp; ${esc(opt)}${tag ? ` <span style="font-size:11px;font-weight:700;">(${tag})</span>` : ''}</div>`
      })
      .join('')
    if (!r.answered) body = `<p style="font-size:12px;font-weight:700;color:#6b7280;margin-bottom:6px;">Not answered</p>${body}`
  } else if (r.kind === 'written') {
    const g = r.writtenGrade
    const rows = g?.criteria_results?.length
      ? g.criteria_results
          .map(
            (c) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${esc(c.criterion)}</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:center;">${c.met ? 'Yes' : 'No'}</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-size:12px;">${esc(c.note)}</td></tr>`,
          )
          .join('')
      : (q.marking_criteria ?? [])
          .map((c) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${esc(c)}</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:center;">?</td><td></td></tr>`)
          .join('')
    const table = rows
      ? `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12.5px;"><thead><tr style="background:#f9fafb;"><th style="padding:6px 10px;text-align:left;font-size:11px;color:#6b7280;">Mark scheme</th><th style="padding:6px 10px;font-size:11px;color:#6b7280;">Met</th><th style="padding:6px 10px;text-align:left;font-size:11px;color:#6b7280;">Note</th></tr></thead><tbody>${rows}</tbody></table>`
      : ''
    const note = g ? honestWrittenFeedback(r.writtenAnswer, g.general_feedback) : ''
    body = `<div style="background:#eff6ff;border-radius:8px;padding:10px 14px;margin-bottom:8px;"><p style="font-size:11px;font-weight:700;color:#2563eb;text-transform:uppercase;margin-bottom:4px;">Your answer</p><p style="font-size:13px;color:#1e3a5f;white-space:pre-wrap;">${r.writtenAnswer ? esc(r.writtenAnswer) : '<em style="color:#9ca3af">No answer written</em>'}</p></div>${table}${note ? `<div style="background:#f0fdf4;border-radius:8px;padding:10px 14px;font-size:13px;color:#166534;"><strong>Feedback:</strong> ${esc(note)}</div>` : ''}${q.model_answer ? `<div style="background:#f8fafc;border-radius:8px;padding:10px 14px;margin-top:10px;font-size:13px;color:#334155;"><strong>Full-marks answer:</strong> ${esc(q.model_answer)}</div>` : ''}`
  } else {
    const items = r.interactiveGrade?.item_results ?? []
    body = `<ul style="font-size:13px;padding-left:18px;margin-bottom:8px;">${items.map((it) => `<li style="color:${it.correct ? '#15803d' : '#b91c1c'};">${it.correct ? '✓' : '✗'} ${esc(it.label)}</li>`).join('')}</ul>`
  }

  return `<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:18px 20px;margin-bottom:14px;break-inside:avoid;">${head}${passage}${scenario}${stem}${body}${why}${sourceHtml}</div>`
}

export function buildReportHtml(model: ResultsModel): string {
  const cards = model.feedback
  const list = (title: string, items: string[]) =>
    items.length ? `<h3 style="font-size:14px;font-weight:800;margin:12px 0 6px;">${esc(title)}</h3><ul style="padding-left:18px;font-size:13px;line-height:1.6;">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''
  const feedbackHtml =
    cards.well.length + cards.wrong.length + cards.improve.length > 0
      ? `${cards.intro.map((p) => `<p style="font-size:13px;margin-bottom:6px;">${esc(p)}</p>`).join('')}${list('What went well', cards.well)}${list('What went wrong', cards.wrong)}${list('What to improve', cards.improve)}`
      : `<div style="font-size:13px;line-height:1.7;white-space:pre-wrap;">${esc(model.feedbackText)}</div>`
  const gapsHtml = model.gaps.length
    ? `<p style="font-size:13px;margin-top:6px;"><strong>Your gaps from this paper:</strong> ${model.gaps.map((g) => `${esc(g.label)} (${g.accuracy}%, questions ${g.missedQuestions.map((n) => model.questions[n - 1]?.label ?? n).join(', ')})`).join('; ')}</p>`
    : ''
  const kinds = (
    [
      ['Multiple choice', model.byKind.mcq],
      ['Written', model.byKind.written],
      ['Interactive', model.byKind.interactive],
    ] as const
  )
    .filter(([, t]) => t.total > 0)
    .map(([l, t]) => `${l} ${t.earned}/${t.total}`)
    .join(' · ')
  const title = esc(model.title)
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title} results</title>
<style>@page{size:A4;margin:14mm}*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827;background:#f9fafb}.page{max-width:860px;margin:0 auto;padding:36px 24px}@media print{body{background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{padding:12px}}</style>
</head><body><div class="page">
<div style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:26px 28px;margin-bottom:22px;">
<p style="font-size:12px;font-weight:700;color:#6b7280;">${esc(model.meta.join(' · '))}</p>
<h1 style="margin:4px 0 14px;font-size:26px;font-weight:800;">${title}</h1>
<div style="display:flex;gap:36px;align-items:flex-end;">
<div><div style="font-size:52px;font-weight:900;line-height:1;color:#D2343F;">${esc(model.grade ?? '–')}</div><div style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-top:4px;">Grade${model.gradeWord ? ` · ${esc(model.gradeWord)}` : ''}</div></div>
<div><div style="font-size:30px;font-weight:800;line-height:1;">${model.earnedMarks} of ${model.totalMarks} marks</div><div style="font-size:12px;color:#6b7280;margin-top:4px;">${model.percent === null ? 'Still being marked' : `${model.percent}%`}${kinds ? ` · ${esc(kinds)}` : ''}</div></div>
</div>${gapsHtml}
<p style="font-size:11px;color:#6b7280;margin-top:10px;">Grade boundaries: ${GRADE_BOUNDARIES.map((b) => (b.min > 0 ? `${b.grade} ${b.min}%+` : `${b.grade} below 50%`)).join(', ')}</p>
</div>
<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:20px 24px;margin-bottom:22px;"><h2 style="margin:0 0 8px;font-size:17px;font-weight:800;">Examiner’s comment</h2>${feedbackHtml}</div>
<h2 style="font-size:20px;font-weight:800;margin-bottom:14px;">Every question, and why</h2>
${model.questions.map(questionBlock).join('')}
<div style="text-align:center;margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;">StudySquare${model.dateLabel ? ` · ${esc(model.dateLabel)}` : ''}</div>
</div></body></html>`
}

/** Open the printable copy in a new tab and bring up the print dialog. */
export function openPrintableReport(model: ResultsModel): void {
  const html = buildReportHtml(model)
  const name = `${model.title.replace(/[^a-z0-9]+/gi, '_') || 'Results'}_${new Date().toISOString().slice(0, 10)}`
  const blob = new Blob([html], { type: 'text/html' })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, '_blank')
  if (!win) {
    URL.revokeObjectURL(url)
    return
  }
  win.addEventListener('load', () => {
    try {
      win.document.title = name
      win.focus()
      win.print()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  })
}
