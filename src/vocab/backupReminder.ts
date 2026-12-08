// Reminder in the library to download a backup. Books and vocabulary live only in this browser
// (IndexedDB): a cleared browser, a lost phone or "clear site data" takes everything. With Google Drive
// connected the app syncs by itself, so only devices without Drive get the reminder.
//
// Both timestamps are per device (LOCAL_SETTING_KEYS): a backup made on the tablet says nothing about
// the phone's data.

import { db, STATUS_IGNORED } from '../db/schema'
import { getDriveState } from '../drive/driveSync'
import { getSettings, setSetting } from '../settings/settings'

const DAY = 24 * 60 * 60 * 1000
export const REMIND_AFTER_DAYS = 30
export const SNOOZE_DAYS = 7

export interface ReminderInput {
  /** saved words (not ignored ones) */
  words: number
  /** when the oldest of them was saved */
  firstWordAt: number | null
  /** last backup downloaded on this device, 0 = never */
  lastBackupAt: number
  /** "Später" until then */
  snoozedUntil: number
  driveConnected: boolean
  now: number
}

/** Days without a backup, if the reminder is due; else null. */
export function backupDue(i: ReminderInput): number | null {
  if (i.driveConnected || i.words === 0 || i.now < i.snoozedUntil) return null
  // never backed up: count from the first saved word, so a new user is not asked on day one
  const since = i.lastBackupAt || i.firstWordAt
  if (!since) return null
  const days = Math.floor((i.now - since) / DAY)
  return days >= REMIND_AFTER_DAYS ? days : null
}

export async function reminderInput(now = Date.now()): Promise<ReminderInput> {
  const [settings, drive] = await Promise.all([getSettings(), getDriveState()])
  const words = db.terms.filter(t => t.status !== STATUS_IGNORED)
  const first = await db.terms
    .orderBy('createdAt')
    .filter(t => t.status !== STATUS_IGNORED)
    .first()
  return {
    words: await words.count(),
    firstWordAt: first?.createdAt ?? null,
    lastBackupAt: settings.lastBackupAt,
    snoozedUntil: settings.backupSnoozedUntil,
    driveConnected: !!drive.connected,
    now,
  }
}

export const snoozeBackupReminder = (now = Date.now()) => setSetting('backupSnoozedUntil', now + SNOOZE_DAYS * DAY)
