'use client'

import { Check, FileText } from 'lucide-react'
import ExamPrepForm from '@/components/ExamPrepForm'
import type { PaperView } from './Paper'

/**
 * Past papers: the exam-prep form as it is, in the middle column. It keeps its
 * own steps and its own Start button, so the paper on the right only says so.
 * Rebuilding it as paper options is a later step.
 */
export default function PastPapers() {
  return (
    <div className="pb-past">
      <ExamPrepForm />
    </div>
  )
}

/** The paper while past papers are open: they build their own, on the left. */
export function pastView(classLabel: string): PaperView {
  return {
    kind: 'Past paper style',
    title: 'Past papers',
    ghost: true,
    meta: classLabel,
    lines: [],
    empty: '',
    ok: false,
    body: (
      <div className="pb-src">
        <FileText aria-hidden="true" />
        <span className="pb-tl-t"><b>Past papers build their own paper</b><span>Use the form on the left</span></span>
      </div>
    ),
    note: (
      <p className="pb-op-note">
        <Check aria-hidden="true" />
        <span><b>The form has its own Start.</b> Pick the exam, the subject and the paper there. The real paper sets the time and the marks.</span>
      </p>
    ),
    offLabel: 'Create (past papers start from the form on the left)',
    sum: 'Built on the left',
  }
}
