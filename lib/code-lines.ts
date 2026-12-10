/**
 * A program inside question text.
 *
 * Computer Science questions carry pseudocode or Python in the stem and in the
 * options. Drawn as prose it lost its shape: an option reading
 * "REPEAT / CALL READ_RECORD() / IF RecordValid THEN ..." came out as one long
 * line, with the indents that show what is inside the loop gone. Here the lines
 * that are code are found, so they can be drawn as a block that keeps them.
 *
 * Deliberately cautious. Text on one line is never split, and a block needs two
 * lines of code: a lone "OUTPUT A" between sentences is left as text. Prose is
 * returned exactly as it came in.
 */
export interface Segment {
  kind: 'text' | 'code'
  text: string
}

/** Cambridge-style pseudocode keywords. Upper case only: "If" opens a sentence. */
const UPPER_KEYWORD =
  /^(?:PROCEDURE|ENDPROCEDURE|FUNCTION|ENDFUNCTION|RETURNS?|IF|THEN|ELSE|ELSEIF|ENDIF|CASE|OTHERWISE|ENDCASE|FOR|NEXT|WHILE|ENDWHILE|REPEAT|UNTIL|CALL|INPUT|OUTPUT|PRINT|DECLARE|CONSTANT|TYPE|ENDTYPE|OPENFILE|READFILE|WRITEFILE|CLOSEFILE|BEGIN|END)\b/

/** Python, Java, VB and JavaScript line openers. Lower case: prose does not start so. */
const LOWER_KEYWORD =
  /^(?:def|for|while|if|elif|else|return|print|import|from|class|try|except|function|let|const|var|int|float|double|char|bool|boolean|void|public|private|static|Dim|Sub|Console\.)\b/

function isCodeLine(line: string): boolean {
  const t = line.trim()
  if (!t) return false
  if (/^(?:[-*•]|\d{1,2}[.)])\s/.test(t)) return false // a list item, indented or not
  if (/^(?:\t| {2,})\S/.test(line)) return true // indented under something
  if (UPPER_KEYWORD.test(t) || LOWER_KEYWORD.test(t)) return true
  if (/\S\s*(?:←|<-|:=)\s*\S/.test(t)) return true // pseudocode assignment
  if (/[.?!]$/.test(t)) return false // a sentence
  if (/^[A-Za-z_][\w.]*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\*=|\/=)\s*\S/.test(t)) return true // x = 5
  if (/^[A-Za-z_][\w.]*\(.*\)\s*;?$/.test(t)) return true // a bare call
  if (/^[{}]\s*;?$/.test(t) || /;$/.test(t)) return true
  return false
}

/** Removes the indent every line shares, so a block indented as a whole sits flush. */
function dedent(lines: string[]): string[] {
  const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length)
  const shared = indents.length ? Math.min(...indents) : 0
  return shared ? lines.map((l) => l.slice(Math.min(shared, /^[ \t]*/.exec(l)![0].length))) : lines
}

export function splitCode(value: string): Segment[] {
  const text = String(value ?? '')
  if (!text.includes('\n')) return [{ kind: 'text', text }]

  const lines = text.split('\n')
  const code = lines.map(isCodeLine)
  const nearest = (from: number, step: 1 | -1): number => {
    for (let j = from + step; j >= 0 && j < lines.length; j += step) if (lines[j].trim()) return j
    return -1
  }

  type Run = { kind: 'text' | 'code'; lines: string[] }
  const runs: Run[] = []
  const add = (kind: Run['kind'], line: string) => {
    const last = runs[runs.length - 1]
    if (last?.kind === kind) last.lines.push(line)
    else runs.push({ kind, lines: [line] })
  }
  lines.forEach((line, i) => {
    if (line.trim()) return add(code[i] ? 'code' : 'text', line)
    // A blank line between two lines of code is part of the program; one at the
    // edge of a program only separates it from the prose, and is dropped.
    const before = nearest(i, -1)
    const after = nearest(i, 1)
    if (before >= 0 && after >= 0 && code[before] && code[after]) return add('code', line)
    if (runs[runs.length - 1]?.kind === 'text') add('text', line)
  })

  // One line of "code" among sentences is left as it was.
  for (const run of runs) if (run.kind === 'code' && run.lines.filter((l) => l.trim()).length < 2) run.kind = 'text'
  if (!runs.some((run) => run.kind === 'code')) return [{ kind: 'text', text }]

  const merged: Run[] = []
  for (const run of runs) {
    const last = merged[merged.length - 1]
    if (last?.kind === run.kind) last.lines.push(...run.lines)
    else merged.push({ kind: run.kind, lines: [...run.lines] })
  }
  return merged
    .map((run) => ({
      kind: run.kind,
      text: run.kind === 'code' ? dedent(run.lines).join('\n') : run.lines.join('\n').trim(),
    }))
    .filter((segment) => segment.text.trim())
}
