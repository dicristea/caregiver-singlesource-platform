import type { CareCircleApi } from './contract'
import { httpApi } from './httpApi'

/**
 * The one place the app chooses its backend.
 * httpApi reads real photos with Claude (api/extract.ts) and keeps the rest
 * on the device. Swap in another CareCircleApi implementation here.
 */
export const api: CareCircleApi = httpApi

export * from './contract'
