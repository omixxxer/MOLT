/**
 * Said when Molt's own server cannot be reached and the model has never been downloaded on this device. Molt is
 * served by Cloudflare, and some Spanish operators block Cloudflare's addresses during football matches: the app,
 * kept on the device, still opens, but what it has not downloaded yet cannot arrive.
 */
export const MODEL_UNREACHABLE_MESSAGE = 'No se llega al servidor de Molt para descargar el modelo, que solo hace falta la primera vez. Algunas operadoras lo bloquean durante los partidos de fútbol: prueba con otra red (wifi o datos) o más tarde.'

export class ModelUnreachableError extends Error {
  constructor() {
    super(MODEL_UNREACHABLE_MESSAGE)
    this.name = 'ModelUnreachableError'
  }
}

/** Also for errors that crossed from a worker, where only the message arrives. */
export function isModelUnreachable(error: unknown): boolean {
  return error instanceof ModelUnreachableError || (error instanceof Error && error.message === MODEL_UNREACHABLE_MESSAGE)
}
