import { useLiveQuery } from 'dexie-react-hooks'
import { driveConfigured } from '../drive/googleAuth'
import { backupDue, reminderInput, snoozeBackupReminder } from '../vocab/backupReminder'
import { downloadBackup } from '../vocab/export'

/** In the library, once the vocabulary has gone a month without a backup (src/vocab/backupReminder.ts). */
export function BackupReminder() {
  const due = useLiveQuery(async () => {
    const input = await reminderInput()
    const days = backupDue(input)
    return days === null ? null : { days, words: input.words, never: !input.lastBackupAt }
  }, [])
  if (!due) return null
  return (
    <div className="backup-reminder" role="status" data-testid="backup-reminder">
      <p>
        <b>Zeit für eine Sicherung.</b> {due.words === 1 ? 'Dein Wort' : `Deine ${due.words} Wörter`} und dein Lernstand
        liegen nur in diesem Browser
        {due.never ? ', bisher ohne Sicherung' : `, die letzte Sicherung ist ${due.days} Tage alt`}. Eine Sicherungsdatei
        schützt sie, falls der Browser seine Daten löscht oder das Gerät verloren geht.
        {driveConfigured() && ' Oder verbinde Google Drive, dann gleicht die App von selbst ab.'}
      </p>
      <div className="row">
        <button className="primary" onClick={() => void downloadBackup()} data-testid="backup-reminder-download">
          Sicherung herunterladen
        </button>
        <button onClick={() => void snoozeBackupReminder()} data-testid="backup-reminder-later">
          Später
        </button>
      </div>
    </div>
  )
}
