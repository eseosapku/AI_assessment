import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ db: { query: (...a: unknown[]) => query(...a) } }))
const artPathFor = vi.fn((_id: number) => null as string | null)
vi.mock('@/lib/studylab/gap-art', () => ({ artPathFor: (id: number) => artPathFor(id) }))

import { GET } from './route'

const get = (qs: string) => GET(new NextRequest(`http://localhost/api/practice/catalog?${qs}`))

function db(opts: { topics?: any[]; links?: any[] } = {}) {
  const links = opts.links ?? [
    { id: 7, name: 'Grade 10', textbook_id: 11, textbook_name: 'Biology', curriculum: 2, filename: 'b' },
    { id: 7, name: 'Grade 10', textbook_id: 12, textbook_name: 'Biology', curriculum: 2, filename: 'b' },
    { id: 7, name: 'Grade 10', textbook_id: 13, textbook_name: 'Core Math S4 SB', curriculum: 2, filename: 'm' },
    { id: 7, name: 'Grade 10', textbook_id: 14, textbook_name: 'Biology Workbook', curriculum: 1, filename: 'w' },
  ]
  const topics = opts.topics ?? [
    { topic_id: 101, textbook_id: 11, topic: 'Cells' },
    { topic_id: 102, textbook_id: 11, topic: 'Unit contents' },
    { topic_id: 103, textbook_id: 11, topic: 'UNIT 2: CLASSIFICATION' },
    { topic_id: 201, textbook_id: 12, topic: 'Cells' },
    { topic_id: 203, textbook_id: 12, topic: 'UNIT 2: CLASSIFICATION' },
    { topic_id: 301, textbook_id: 13, topic: 'Chapter 1: Algebra' },
  ]
  query.mockImplementation(async (sql: string, params: any[]) => {
    if (/FROM classes/.test(sql)) return { rows: links.filter((l) => l.curriculum === params[1]) }
    if (/FROM topics/.test(sql)) return { rows: topics }
    return { rows: [] }
  })
}

beforeEach(() => { query.mockReset(); artPathFor.mockReset(); artPathFor.mockImplementation((id) => (id === 101 ? '/gap-art/x.v1.svg' : null)) })

describe('practice catalog route', () => {
  it('rejects a missing class or a bad curriculum', async () => {
    expect((await get('curriculum=2')).status).toBe(400)
    expect((await get('class_name=Grade%2010')).status).toBe(400)
    expect((await get('class_name=Grade%2010&curriculum=abc')).status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })

  it('merges identical books, keeps topic order, drops scraps, sets pictures', async () => {
    db()
    const body = await (await get('class_name=Grade%2010&curriculum=2')).json()
    expect(body.books.map((b: any) => b.id)).toEqual([11, 13])
    const bio = body.books[0]
    expect(bio).toMatchObject({ subject: 'Biology', title: 'Biology' })
    expect(bio.chapters).toEqual([
      { id: 101, number: null, name: 'Cells', art: '/gap-art/x.v1.svg' },
      { id: 103, number: 2, name: 'Classification', art: null },
    ])
    expect(body.books[1]).toMatchObject({ title: 'Mathematics', subject: 'Mathematics' })
    const topicSqls = query.mock.calls.filter((c) => /FROM topics/.test(String(c[0])))
    expect(topicSqls).toHaveLength(1)
    expect(String(topicSqls[0][0])).toContain('ORDER BY textbook_id, topic_id')
  })

  it('keeps same-subject books with different chapters apart', async () => {
    db({
      links: [
        { id: 1, name: 'G', textbook_id: 1, textbook_name: 'Physics', curriculum: 2 },
        { id: 1, name: 'G', textbook_id: 2, textbook_name: 'Physics', curriculum: 2 },
      ],
      topics: [{ topic_id: 1, textbook_id: 1, topic: 'Motion' }, { topic_id: 2, textbook_id: 2, topic: 'Heat' }],
    })
    const body = await (await get('class_name=G&curriculum=2')).json()
    expect(body.books.map((b: any) => b.id)).toEqual([1, 2])
  })

  // The class picker sends tidied names ('Grade 1'); the live table stores 'Grade1'.
  it('finds a class by its name whatever its spaces and case', async () => {
    db()
    await get('class_name=Grade%201&curriculum=2')
    const sql = String(query.mock.calls.find((c) => /FROM classes/.test(String(c[0])))?.[0])
    expect(sql).toContain("lower(replace(c.name, ' ', '')) = lower(replace($1, ' ', ''))")
  })

  it('returns 500 on a database failure', async () => {
    query.mockRejectedValue(new Error('boom'))
    const res = await get('class_name=G&curriculum=2')
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBeTruthy()
  })
})
