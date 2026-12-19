const scope = 'https://www.googleapis.com/auth/gmail.compose'

interface TokenResponse {
  access_token?: string
  scope?: string
  error?: string
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string
    scope: string
    include_granted_scopes: boolean
    callback: (response: TokenResponse) => void
    error_callback: () => void
  }): { requestAccessToken(options: { prompt: string }): void }
}

interface DraftContent {
  emails: string[]
  subject: string
  body: string
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
}

export function encodeGmailDraft({ emails, subject, body }: DraftContent): string {
  const characters = Array.from(subject.replace(/[\r\n]+/g, ' '))
  const subjectParts: string[] = []
  for (let offset = 0; offset < characters.length; offset += 10) {
    subjectParts.push(`=?UTF-8?B?${base64(characters.slice(offset, offset + 10).join(''))}?=`)
  }
  const message = [
    emails.length ? `To: ${emails.join(', ')}` : '',
    `Subject: ${subjectParts.join('\r\n ')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ].filter(Boolean).join('\r\n') + '\r\n\r\n'
    + (base64(body.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g) ?? []).join('\r\n')
  return base64(message).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function authorizeGoogle(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const oauth = (window as Window & { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2
    if (!oauth) {
      reject(new Error('Google authorization is unavailable'))
      return
    }
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback: result => {
        if (!result.access_token || result.error || !result.scope?.split(/\s+/).includes(scope)) {
          reject(new Error('Gmail authorization was not granted'))
          return
        }
        resolve(result.access_token)
      },
      error_callback: () => reject(new Error('Google authorization did not complete')),
    })
    client.requestAccessToken({ prompt: 'select_account' })
  })
}

export async function saveGmailDraft(clientId: string, content: DraftContent): Promise<void> {
  const token = await authorizeGoogle(clientId)
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { raw: encodeGmailDraft(content) } }),
  })
  if (!response.ok) throw new Error('Gmail draft creation failed')
  const draft: unknown = await response.json()
  if (!draft || typeof draft !== 'object' || !('id' in draft) || typeof draft.id !== 'string' || !draft.id) {
    throw new Error('Gmail did not return a draft ID')
  }
}
