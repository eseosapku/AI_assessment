import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({ db: { query: vi.fn() } }))
vi.mock('bcryptjs', () => ({
  default: {
    compare: vi.fn(async (plain: string) => plain === 'right-password'),
    hash: vi.fn(async () => 'new-hash'),
  },
}))

import { db } from '@/lib/db'
import { POST } from './route'

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const existingUser = {
  id: USER_ID,
  name: 'Student',
  email: null,
  student_id: '3796',
  class: 'Grade 12',
  subjects: ['Mathematics'],
  role: 'student',
  country: 'RW',
  password_hash: 'hash',
}

function request(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/auth/update-profile', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: USER_ID, ...body }),
  })
}

beforeEach(() => {
  vi.mocked(db.query).mockReset()
})

describe('adding an account email from Settings', () => {
  it('normalizes and saves a unique email for a student-ID account', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [existingUser] } as any)
      .mockResolvedValueOnce({ rows: [] } as any)
      .mockResolvedValueOnce({ rows: [{ ...existingUser, email: 'payer@example.com' }] } as any)

    const response = await POST(request({ email: '  Payer@Example.com  ', currentPassword: 'right-password' }))
    expect(response.status).toBe(200)
    expect((await response.json()).user.email).toBe('payer@example.com')
    expect(vi.mocked(db.query).mock.calls[1][1]).toEqual(['payer@example.com', USER_ID])
    expect(vi.mocked(db.query).mock.calls[2][0]).toContain('email = $2')
  })

  it('rejects an invalid email', async () => {
    const response = await POST(request({ email: 'not-an-email' }))
    expect(response.status).toBe(400)
    expect(db.query).not.toHaveBeenCalled()
  })

  it('rejects an email already owned by another account', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [existingUser] } as any)
      .mockResolvedValueOnce({ rows: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }] } as any)

    const response = await POST(request({ email: 'used@example.com', currentPassword: 'right-password' }))
    expect(response.status).toBe(409)
    expect((await response.json()).error).toContain('already used')
  })
})

const storedUser = {
  ...existingUser,
  email: 'kid@example.com',
  curriculum: 1,
  gender: 'female',
  avatar_url: '/a.png',
  education_level: 'school',
  auth_provider: 'password',
}

describe('saving class and curriculum', () => {
  it('writes class and curriculum and returns the whole user', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
      .mockResolvedValueOnce({ rows: [{ ...storedUser, class: 'Grade 1', curriculum: 1 }] } as any)

    const response = await POST(request({ curriculum: 1, class: 'Grade1' }))
    expect(response.status).toBe(200)
    const { user } = await response.json()
    const [sql, values] = vi.mocked(db.query).mock.calls[1]
    expect(sql).toContain('curriculum =')
    expect(values).toContain(1)
    expect(values).toContain('Grade 1')
    expect(user.curriculum).toBe(1)
    expect(user.gender).toBe('female')
    expect(user.avatarUrl).toBe('/a.png')
    expect(user.profileComplete).toBe(true)
  })

  it('rejects a curriculum that is not 0, 1 or 2', async () => {
    const response = await POST(request({ curriculum: 7 }))
    expect(response.status).toBe(400)
    expect(db.query).not.toHaveBeenCalled()
  })

  it('clears curriculum with null', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
      .mockResolvedValueOnce({ rows: [{ ...storedUser, curriculum: null }] } as any)
    const response = await POST(request({ curriculum: null }))
    expect(response.status).toBe(200)
    expect(vi.mocked(db.query).mock.calls[1][1]).toContain(null)
    expect((await response.json()).user.curriculum).toBeNull()
  })

  it('retries without curriculum when the column is missing (42703)', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
      .mockRejectedValueOnce(Object.assign(new Error('column "curriculum" does not exist'), { code: '42703' }))
      .mockResolvedValueOnce({ rows: [{ ...storedUser, class: 'Grade 1', curriculum: undefined }] } as any)

    const response = await POST(request({ curriculum: 1, class: 'Grade 1' }))
    expect(response.status).toBe(200)
    const calls = vi.mocked(db.query).mock.calls
    expect(calls).toHaveLength(3)
    expect(calls[2][0]).not.toContain('curriculum')
    expect(calls[2][1]).toContain('Grade 1')
    expect(calls[2][1]).not.toContain(1)
  })
})

describe('changing the email needs the password', () => {
  it('returns 403 without a current password', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [storedUser] } as any)
    const response = await POST(request({ email: 'new@example.com' }))
    expect(response.status).toBe(403)
    expect((await response.json()).error).toBe('Enter your current password to change your email.')
    expect(db.query).toHaveBeenCalledTimes(1)
  })

  it('returns 403 with a wrong password', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [storedUser] } as any)
    const response = await POST(request({ email: 'new@example.com', currentPassword: 'nope' }))
    expect(response.status).toBe(403)
    expect(db.query).toHaveBeenCalledTimes(1)
  })

  it('saves the new email with the right password', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
      .mockResolvedValueOnce({ rows: [] } as any)
      .mockResolvedValueOnce({ rows: [{ ...storedUser, email: 'new@example.com' }] } as any)
    const response = await POST(request({ email: 'new@example.com', currentPassword: 'right-password' }))
    expect(response.status).toBe(200)
    expect((await response.json()).user.email).toBe('new@example.com')
  })

  it('needs no password when only the letter case differs', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
      .mockResolvedValueOnce({ rows: [] } as any)
      .mockResolvedValueOnce({ rows: [storedUser] } as any)
    const response = await POST(request({ email: '  KID@Example.com ' }))
    expect(response.status).toBe(200)
  })

  it('refuses an email change on a Google account', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ ...storedUser, auth_provider: 'google', password_hash: null }],
    } as any)
    const response = await POST(request({ email: 'new@example.com', currentPassword: 'right-password' }))
    expect(response.status).toBe(403)
    expect((await response.json()).error).toBe('Enter your current password to change your email.')
  })
})
