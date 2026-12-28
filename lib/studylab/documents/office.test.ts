import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { readSlides, readText, readWord } from './office'
import { readZip } from './zip'

const file = (n: string) => new Uint8Array(readFileSync(path.join(__dirname, '__fixtures__', n)))

describe('readSlides', () => {
  it('reads every slide in the order the deck shows them, with titles, tables and speaker notes', async () => {
    const pages = await readSlides(file('cells.pptx'))
    expect(pages.map((p) => [p.n, p.heading])).toEqual([[1, 'Active transport'], [2, 'Osmosis'], [3, 'Plant cells in different solutions']])
    expect(pages[1].text).toBe('Osmosis\nNet movement of water molecules\nFrom a region of higher water potential to lower\nThrough a partially permeable membrane\nSpeaker notes: Remind them: water & only water.')
    expect(pages[2].text).toContain('Pure water | Turgid')
  })
  it('refuses a file that is not a deck', async () => {
    await expect(readSlides(file('rivers.docx'))).rejects.toThrow(/PowerPoint/)
    await expect(readSlides(new Uint8Array(200))).rejects.toThrow()
  })
})

describe('readWord', () => {
  it('cuts at headings and keeps tables; an empty paragraph swallows nothing', async () => {
    const pages = await readWord(file('rivers.docx'))
    expect(pages.map((p) => p.heading)).toEqual(['Rivers', 'Erosion', 'Deposition'])
    expect(pages[1].text).toContain('Abrasion is when the river’s load scrapes the bed & banks.')
    expect(pages[2].text).toContain('Delta | Deposition')
  })
})

describe('readText', () => {
  it('cuts long notes at blank lines, and one long block at sentence ends', () => {
    const para = 'Enzymes are biological catalysts. '.repeat(40).trim()
    const pages = readText([para, para, para, para].join('\n\n'))
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.every((p) => p.text.length <= 3000)).toBe(true)
    const block = readText('Water moves in. '.repeat(600))
    expect(block.length).toBeGreaterThan(2)
    expect(block.every((p) => p.text.endsWith('.'))).toBe(true)
  })
})

describe('readZip', () => {
  it('lists entries and inflates them', async () => {
    const zip = readZip(file('cells.pptx'))
    expect(await zip.get('ppt/presentation.xml')!.text()).toContain('<p:sldIdLst>')
  })
})
