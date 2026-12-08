import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { pgErrorMessage } from '@/lib/pg-errors'
import { isLearningTitle } from '@/lib/curriculum-title'
import { artPathFor } from '@/lib/studylab/gap-art'
import { tidyBookTitle, tidyChapterName, tidySubject } from '@/lib/practice/names'

export type PracticeChapter = { id: number; number: number | null; name: string; art: string | null }
export type PracticeBook = { id: number; subject: string; title: string; chapters: PracticeChapter[] }

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url)
        const className = String(searchParams.get('class_name') ?? '').trim()
        const curriculumParam = String(searchParams.get('curriculum') ?? '').trim()
        if (!className) return NextResponse.json({ error: 'class_name is required' }, { status: 400 })
        const curriculum = Number(curriculumParam)
        if (curriculumParam === '' || !Number.isFinite(curriculum)) {
            return NextResponse.json({ error: 'Invalid curriculum' }, { status: 400 })
        }

        // The class (by name) and its books, for this curriculum only. Names compare without spaces or case:
        // the class picker sends 'Grade 1', the table stores 'Grade1'.
        const linked = await db.query(
            `SELECT c.id, ct.textbook_id, t.textbook_name, t.curriculum
             FROM classes c
             JOIN class_textbooks ct ON ct.class_id = c.id
             JOIN textbooks t ON t.textbook_id = ct.textbook_id
             WHERE lower(replace(c.name, ' ', '')) = lower(replace($1, ' ', '')) AND t.curriculum = $2
             ORDER BY c.id, ct.textbook_id`,
            [className, curriculum],
        )
        // Same-named classes can exist in other curricula; the curriculum filter picks the right one.
        const firstClass = linked.rows[0] ? Number(linked.rows[0].id) : null
        const bookRows = linked.rows.filter((r: any) => Number(r.id) === firstClass && r.textbook_id != null)
        if (bookRows.length === 0) return NextResponse.json({ books: [] })

        const ids = [...new Set(bookRows.map((r: any) => Number(r.textbook_id)))].sort((a, b) => a - b)
        const topicRows = await db.query(
            'SELECT topic_id, textbook_id, topic FROM topics WHERE textbook_id = ANY($1) ORDER BY textbook_id, topic_id',
            [ids],
        )
        const byBook = new Map<number, PracticeChapter[]>()
        for (const t of topicRows.rows) {
            if (!isLearningTitle(t.topic)) continue
            const { number, name } = tidyChapterName(String(t.topic ?? ''))
            if (!name) continue
            const id = Number(t.topic_id)
            const list = byBook.get(Number(t.textbook_id)) ?? []
            list.push({ id, number, name, art: artPathFor(id) })
            byBook.set(Number(t.textbook_id), list)
        }

        const books: PracticeBook[] = []
        const seen = new Set<string>()
        for (const id of ids) {
            const row = bookRows.find((r: any) => Number(r.textbook_id) === id)
            const subject = tidySubject(String(row.textbook_name ?? ''))
            const title = tidyBookTitle(String(row.textbook_name ?? ''), subject)
            const chapters = byBook.get(id) ?? []
            const key = `${title.toLowerCase()}|${chapters.map((c) => c.name.toLowerCase()).join('|')}`
            if (seen.has(key)) continue
            seen.add(key)
            books.push({ id, subject, title, chapters })
        }
        return NextResponse.json({ books })
    } catch (err) {
        console.error('Practice catalog error:', err)
        return NextResponse.json({ error: pgErrorMessage(err, 'Failed to load the practice catalog') }, { status: 500 })
    }
}
