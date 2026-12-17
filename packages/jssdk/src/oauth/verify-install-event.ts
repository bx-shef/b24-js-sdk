import type { OAuthInstallation } from './installation'
import { bindInstallation, installationError } from './installation'
import { isBrowserLikeRuntime } from '../tools/environment'

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

async function portalResult(
  portal: string,
  method: 'app.info' | 'profile',
  accessToken: string
): Promise<Record<string, unknown>> {
  const response = await fetch(portal + '/rest/' + method, {
    method: 'POST',
    body: new URLSearchParams({ auth: accessToken }),
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
    credentials: 'omit'
  })
  if (!response.ok) throw installationError()
  const envelope = record(await response.json())
  const result = record(envelope?.['result'])
  if (!result || envelope?.['error']) throw installationError()
  return result
}

/**
 * Verify the installation and access token before saving credentials.
 * Authenticate delivery separately before trusting refresh_token or application_token.
 * Establish the binding and app code independently of the incoming event.
 */
export async function verifyInstallEvent(
  event: unknown,
  options: OAuthInstallation & { appCode: string, expectedEvent?: 'ONAPPINSTALL' | 'ONAPPUPDATE' }
): Promise<void> {
  if (isBrowserLikeRuntime()) throw installationError()
  const payload = record(event)
  const auth = record(payload?.['auth'])
  const appCode = options.appCode
  if (payload?.['event'] !== (options.expectedEvent ?? 'ONAPPINSTALL') || !auth || !nonempty(appCode)) throw installationError()
  const { client_endpoint, server_endpoint, member_id, access_token, refresh_token, application_token } = auth
  if (!nonempty(access_token) || !nonempty(refresh_token) || !nonempty(application_token)) throw installationError()

  const installation = bindInstallation(options)
  installation.verify(client_endpoint, server_endpoint, member_id)

  try {
    const app = await portalResult(installation.portal, 'app.info', access_token)
    if (app['CODE'] !== appCode || app['INSTALLED'] !== true) throw installationError()
    const profile = await portalResult(installation.portal, 'profile', access_token)
    if (profile['ADMIN'] !== true) throw installationError()
  } catch {
    // Transport errors and portal replies can carry credentials.
    throw installationError()
  }
}
