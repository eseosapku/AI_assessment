'use client'

import { use } from 'react'
import NotesPage from '@/components/studylab/notes/NotesPage'

export default function StudyNotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <NotesPage id={id} />
}
