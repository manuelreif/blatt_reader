import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, STATUS_IGNORED, type Term } from '../src/db/schema'
import { getSettings, LOCAL_SETTING_KEYS } from '../src/settings/settings'
import { backupDue, reminderInput, REMIND_AFTER_DAYS, snoozeBackupReminder, type ReminderInput } from '../src/vocab/backupReminder'
import { backupJson, downloadBackup } from '../src/vocab/export'

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 8)

const input = (over: Partial<ReminderInput> = {}): ReminderInput => ({
  words: 12,
  firstWordAt: now - 100 * DAY,
  lastBackupAt: 0,
  snoozedUntil: 0,
  driveConnected: false,
  now,
  ...over,
})

const term = (id: string, createdAt: number, status = 1): Term => ({
  id,
  lemma: id,
  forms: [id],
  translation: '',
  dictSenses: [],
  status,
  tags: [],
  createdAt,
  updatedAt: createdAt,
})

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()))
})

describe('backup reminder', () => {
  it('asks after a month without a backup', () => {
    expect(backupDue(input({ lastBackupAt: now - 40 * DAY }))).toBe(40)
    expect(backupDue(input({ lastBackupAt: now - (REMIND_AFTER_DAYS - 1) * DAY }))).toBeNull()
    expect(backupDue(input({ lastBackupAt: now - REMIND_AFTER_DAYS * DAY }))).toBe(REMIND_AFTER_DAYS)
  })

  it('never backed up: counts from the first saved word, so nobody is asked on day one', () => {
    expect(backupDue(input({ firstWordAt: now - 2 * DAY }))).toBeNull()
    expect(backupDue(input({ firstWordAt: now - 31 * DAY }))).toBe(31)
  })

  it('stays away with Drive, without words and while snoozed', () => {
    expect(backupDue(input({ driveConnected: true }))).toBeNull()
    expect(backupDue(input({ words: 0, firstWordAt: null }))).toBeNull()
    expect(backupDue(input({ snoozedUntil: now + 1 }))).toBeNull()
    expect(backupDue(input({ snoozedUntil: now }))).toBe(100)
  })

  it('reads words (not ignored ones), the first of them and this device’s backup state', async () => {
    await db.terms.bulkAdd([term('old', now - 50 * DAY, STATUS_IGNORED), term('bank', now - 35 * DAY), term('shore', now - 3 * DAY)])
    const i = await reminderInput(now)
    expect(i).toMatchObject({ words: 2, firstWordAt: now - 35 * DAY, lastBackupAt: 0, driveConnected: false })
    expect(backupDue(i)).toBe(35)
  })

  it('a downloaded backup resets it, "Später" puts it off for a week; both stay on this device', async () => {
    await db.terms.add(term('bank', now - 35 * DAY))
    const save = vi.fn()
    await downloadBackup(save, now)
    expect(save).toHaveBeenCalledWith('vokabeln-backup-2026-12-08.json', expect.stringContaining('"bank"'), 'application/json')
    expect((await getSettings()).lastBackupAt).toBe(now)
    expect(backupDue(await reminderInput(now + 29 * DAY))).toBeNull()

    await snoozeBackupReminder(now)
    expect((await getSettings()).backupSnoozedUntil).toBe(now + 7 * DAY)

    expect(LOCAL_SETTING_KEYS.has('lastBackupAt')).toBe(true)
    expect(LOCAL_SETTING_KEYS.has('backupSnoozedUntil')).toBe(true)
    expect(await backupJson()).not.toContain('lastBackupAt')
  })
})
