import { LatexText } from '@/lib/latex-text'
import { splitCode } from '@/lib/code-lines'
import { mathText } from '@/lib/math-text'
import styles from './QuestionText.module.css'

/**
 * A question or an option, with any program in it drawn as code.
 *
 * Pseudocode drawn as prose lost its line breaks and indents, so a loop with an
 * IF inside it read as one long sentence. Lines that are code go in a block that
 * keeps them, in a fixed-width face, and never through the maths renderer.
 * Text with no code in it renders exactly as before.
 *
 * Spans, not <pre>: this sits inside headings and option buttons.
 */
export default function QuestionText({ children }: { children: unknown }) {
  const text = mathText(children)
  const segments = text.includes('\n') ? splitCode(text) : null
  if (!segments || !segments.some((segment) => segment.kind === 'code')) return <LatexText>{children}</LatexText>

  return (
    <>
      {segments.map((segment, i) =>
        segment.kind === 'code' ? (
          <span key={i} className={styles.code} translate="no">
            {segment.text}
          </span>
        ) : (
          <span key={i} className={styles.prose}>
            <LatexText>{segment.text}</LatexText>
          </span>
        ),
      )}
    </>
  )
}
