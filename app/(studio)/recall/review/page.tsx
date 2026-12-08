import RecallReview from '@/components/recall/RecallReview'

/** /recall/review, or /recall/review?limit=20 for a shorter session (the hub's "Or just 20 now"). */
export default async function RecallReviewPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const raw = (await searchParams).limit
  const n = Math.floor(Number(Array.isArray(raw) ? raw[0] : raw))
  return <RecallReview limit={Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : null} />
}
