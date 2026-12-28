import { plainTitle } from '../actions'

/** A name off a file or a model, as one clean line. */
export function parseTitle(raw: string, max = 110): string {
  const line = plainTitle(raw.replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim())
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/** "Bio_ch4-photosynthesis (1).pptx" as a student would say it. */
export function titleFromFile(name: string): string {
  const t = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/\s*\(\d+\)$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return parseTitle(t) || 'My notes'
}
