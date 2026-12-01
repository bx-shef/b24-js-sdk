import type { ConnectorConfig } from '../types/pull'
import { getDateForLog } from '../tools/text-core'
import { AbstractConnector } from './abstract-connector'
import { ConnectionType } from '../types/pull'

/**
 * How long a socket may stay in CONNECTING before a new connect() replaces it. The
 * browser has no handshake timeout of its own; without this a server that accepts
 * TCP and never answers the upgrade would hold the client until the next `offline`.
 */
const CONNECTING_TIMEOUT_MS = 30_000

export class WebSocketConnector extends AbstractConnector {
  private _socket: null | WebSocket
  // When the current socket was created: a socket stuck in CONNECTING longer than
  // CONNECTING_TIMEOUT_MS is replaced on the next connect() (#61).
  private _socketCreatedAt: number = 0

  private readonly _onSocketOpenHandler: () => void
  private readonly _onSocketCloseHandler: (event: CloseEvent) => void
  private readonly _onSocketErrorHandler: (event: Event) => void
  private readonly _onSocketMessageHandler: (event: MessageEvent) => void

  constructor(config: ConnectorConfig) {
    super(config)

    this._connectionType = ConnectionType.WebSocket
    this._socket = null

    this._onSocketOpenHandler = this._onSocketOpen.bind(this)
    this._onSocketCloseHandler = this._onSocketClose.bind(this)
    this._onSocketErrorHandler = this._onSocketError.bind(this)
    this._onSocketMessageHandler = this._onSocketMessage.bind(this)
  }

  override destroy() {
    super.destroy()

    if (this._socket) {
      this._socket.close()
      this._socket = null
    }
  }

  /**
   * @inheritDoc
   */
  override connect(): void {
    if (this._socket) {
      // OPEN (1) or CONNECTING (0): a second connect() used to close a socket that
      // was still opening and start over, as the core client never does (#61).
      const opening = this._socket.readyState === 0 && Date.now() - this._socketCreatedAt < CONNECTING_TIMEOUT_MS
      if (this._socket.readyState === 1 || opening) {
        /**
         * @memo already connected or connecting
         */
        return
      } else {
        this.clearEventListener()

        this._socket.close()
        this._socket = null
      }
    }

    this._createSocket()
  }

  get socket(): null | WebSocket {
    return this._socket
  }

  /**
   * @inheritDoc
   * @param code
   * @param reason
   */
  override disconnect(code: number, reason: string): void {
    if (this._socket !== null) {
      this.clearEventListener()

      this._socket.close(code, reason)
    }
    this._socket = null
    this._disconnectCode = code
    this._disconnectReason = reason
    this.connected = false
  }

  /**
   * Via websocket connection
   * @inheritDoc
   */
  override send(buffer: ArrayBuffer | string): boolean {
    if (!this._socket || this._socket.readyState !== 1) {
      this.getLogger().error(`${getDateForLog()}: Pull: WebSocket is not connected`).catch(() => {})

      return false
    }

    this._socket.send(buffer)
    return true
  }

  // region Event Handlers ////
  private _onSocketOpen(): void {
    this.connected = true
  }

  private _onSocketClose(event: CloseEvent) {
    this._socket = null
    this._disconnectCode = Number(event.code)
    this._disconnectReason = event.reason
    this.connected = false
  }

  private _onSocketError(event: Event): void {
    this._callbacks.onError(new Error(`Socket error: ${event}`))
  }

  private _onSocketMessage(event: MessageEvent): void {
    this._callbacks.onMessage(event.data)
  }
  // endregion ////

  // region Tools ////
  private clearEventListener(): void {
    if (this._socket) {
      this._socket.removeEventListener('open', this._onSocketOpenHandler)

      this._socket.removeEventListener('close', this._onSocketCloseHandler)

      this._socket.removeEventListener('error', this._onSocketErrorHandler)

      this._socket.removeEventListener('message', this._onSocketMessageHandler)
    }
  }

  private _createSocket(): void {
    if (this._socket) {
      throw new Error('Socket already exists')
    }

    if (!this.connectionPath) {
      throw new Error('Websocket connection path is not defined')
    }

    this._socket = new WebSocket(this.connectionPath)
    this._socketCreatedAt = Date.now()
    this._socket.binaryType = 'arraybuffer'

    this._socket.addEventListener('open', this._onSocketOpenHandler)

    this._socket.addEventListener('close', this._onSocketCloseHandler)

    this._socket.addEventListener('error', this._onSocketErrorHandler)

    this._socket.addEventListener('message', this._onSocketMessageHandler)
  }
  // endregion ////
}
