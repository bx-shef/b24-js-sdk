import type { TypeHttp } from '../types/http'
import { ApiVersion } from '../types/b24'
import { SdkError } from '../core/sdk-error'

export class OAuthProfile {
  #isAdmin: null | boolean = null

  get isAdmin(): boolean {
    if (null === this.#isAdmin) {
      throw new SdkError({ code: 'JSSDK_OAUTH_IS_ADMIN_NOT_INIT', description: 'isAdmin not init. You need call B24OAuth::initIsAdmin().', status: 0 })
    }

    return this.#isAdmin
  }

  public async initIsAdmin(http: TypeHttp, requestId?: string): Promise<void> {
    // set def value
    this.#isAdmin = false

    // region ver3 ////
    /**
     * This is just a template. When API.v3 arrives, we'll replace it.
     * @todo fix then the new API will be available
     */
    if (http.apiVersion === ApiVersion.v3) {
      const response = await http.call('profile', {}, requestId)
      if (!response.isSuccess) {
        throw new SdkError({ code: 'JSSDK_OAUTH_PROFILE_FAILED', description: response.getErrorMessages().join(';'), status: 0 })
      }

      const data: { profile: { id: number, admin: boolean } } = response.getData()!.result as any

      if (data.profile?.admin) {
        this.#isAdmin = true
      }

      return
    }
    // endregion ////

    // region ver2 ////
    const response = await http.call('profile', {}, requestId)
    if (!response.isSuccess) {
      throw new SdkError({ code: 'JSSDK_OAUTH_PROFILE_FAILED', description: response.getErrorMessages().join(';'), status: 0 })
    }

    const data: { ID: number, ADMIN: boolean } = response.getData()!.result as any

    if (data?.ADMIN) {
      this.#isAdmin = true
    }
    // endregion ////
  }
}
