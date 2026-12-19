import { maxShortcutBytes, shortcutContent, shortcutMime, shortcutPath } from './utils/projectShortcut'

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
const key = process.env.NEXT_PUBLIC_GOOGLE_PICKER_KEY
const appId = process.env.NEXT_PUBLIC_GOOGLE_APP_ID
export const driveEnabled = Boolean(clientId && key && appId)

export function driveToken(scope = 'https://www.googleapis.com/auth/drive.file') {
  return new Promise<string>((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: clientId!,
      scope,
      include_granted_scopes: false,
      callback: result => result.access_token ? resolve(result.access_token) : reject(new Error(`OAuth: ${result.error || 'no_token'}`)),
      error_callback: error => reject(new Error(`OAuth: ${error.type}`)),
    }).requestAccessToken()
  })
}

export async function installDriveApp() {
  await driveToken('https://www.googleapis.com/auth/drive.install')
}

function pickFolder(token: string) {
  return new Promise<string | undefined>((resolve, reject) => {
    const folder = (shared: boolean) => new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setIncludeFolders(true).setSelectFolderEnabled(true).setEnableDrives(shared)
    new google.picker.PickerBuilder()
      .setAppId(appId!).setDeveloperKey(key!).setOAuthToken(token).setOrigin(window.location.origin)
      .addView(folder(false)).addView(folder(true))
      .setCallback(result => {
        if (result.action === google.picker.Action.PICKED) {
          const id = result.docs?.[0]?.id
          if (id) resolve(id)
          else reject(new Error('Picker: missing_folder'))
        }
        if (result.action === google.picker.Action.CANCEL) resolve(undefined)
        if (result.action === google.picker.Action.ERROR) reject(new Error('Picker: error'))
      }).build().setVisible(true)
  })
}

export async function saveToDrive(projectId: string, name: string) {
  const token = await driveToken()
  const folder = await pickFolder(token)
  if (!folder) return null
  const boundary = crypto.randomUUID()
  const metadata = { name, parents: [folder], mimeType: shortcutMime }
  const body = [
    '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
    '--' + boundary, 'Content-Type: ' + shortcutMime, '', shortcutContent(projectId),
    '--' + boundary + '--', '',
  ].join('\r\n')
  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
  })
  if (!response.ok) throw new Error(`Drive upload: HTTP ${response.status}`)
  const { id } = await response.json()
  if (typeof id !== 'string' || !/^[\w-]{1,256}$/.test(id)) throw new Error('Drive upload: missing_file_id')
  return id
}

export async function openFromDrive(id: string) {
  const token = await driveToken()
  const url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id)
  const headers = { Authorization: 'Bearer ' + token }
  const response = await fetch(url + '?supportsAllDrives=true&fields=name,size,trashed', { headers })
  if (!response.ok) throw new Error(`Drive metadata: HTTP ${response.status}`)
  const meta = await response.json()
  if (meta.trashed || !/\.gantt$/i.test(meta.name) || !(Number(meta.size) <= maxShortcutBytes)) {
    throw new Error('Invalid file')
  }
  const file = await fetch(url + '?alt=media&supportsAllDrives=true', {
    headers: { ...headers, Range: 'bytes=0-' + maxShortcutBytes },
  })
  if (!file.ok) throw new Error(`Drive download: HTTP ${file.status}`)
  return shortcutPath(await file.text())
}
