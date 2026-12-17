import { SdkError } from '../core/sdk-error'

/** Portal, OAuth server and installation identity established by the application. */
export type OAuthInstallation = {
  clientEndpoint: string
  serverEndpoint: string
  memberId: string
}

export function installationError(): SdkError {
  return new SdkError({
    code: 'JSSDK_OAUTH_INSTALLATION_MISMATCH',
    description: 'OAuth data did not match the configured Bitrix24 installation.',
    status: 400
  })
}

export function installationOrigin(value: unknown, kind: 'portal' | 'server'): string {
  if (typeof value !== 'string') throw installationError()
  try {
    const url = new URL(value)
    const paths = kind === 'portal' ? ['/rest', '/rest/'] : ['/', '/rest', '/rest/']
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !paths.includes(url.pathname)) {
      throw installationError()
    }
    return url.origin
  } catch {
    throw installationError()
  }
}

export function bindInstallation(installation: OAuthInstallation) {
  if (!installation || typeof installation !== 'object') throw installationError()
  const portal = installationOrigin(installation.clientEndpoint, 'portal')
  const server = installationOrigin(installation.serverEndpoint, 'server')
  const { memberId } = installation
  if (typeof memberId !== 'string' || !memberId.trim()) throw installationError()

  return {
    portal,
    server,
    verify(clientEndpoint: unknown, serverEndpoint: unknown, member: unknown): void {
      if (member !== memberId || installationOrigin(clientEndpoint, 'portal') !== portal
        || installationOrigin(serverEndpoint, 'server') !== server) {
        throw installationError()
      }
    }
  }
}
