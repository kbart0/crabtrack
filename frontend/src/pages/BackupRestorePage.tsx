import BackupRestoreSection from '../components/BackupRestoreSection'

export default function BackupRestorePage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Backup &amp; Restore</h2>
          <p>
            Download a full-app backup zip, or restore one to replace this instance&apos;s data.
            Restores are full-replace and save a safety copy of the current data on the server first.
          </p>
        </div>
      </div>
      <BackupRestoreSection />
    </div>
  )
}
