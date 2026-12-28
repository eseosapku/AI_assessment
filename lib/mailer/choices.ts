/** What a person can turn on and off, in the words both Settings and the link in every email use. */
export type EmailChoice = 'reminders' | 'weekly' | 'news'

export const EMAIL_CHOICES: { key: EmailChoice; label: string; help: string }[] = [
  { key: 'reminders', label: 'Reminders', help: 'Today’s session and homework that’s due. One a day at most.' },
  { key: 'weekly', label: 'Your week', help: 'On Sundays: what you did, and one thing to try.' },
  { key: 'news', label: 'Articles and news', help: 'Study tips and what’s new, now and then.' },
]
