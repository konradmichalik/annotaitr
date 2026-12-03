import { createContext } from 'react'

/**
 * Whether images on other hosts may load, and `register(host)` for an image
 * that was held back (it returns the call that takes it back). Without a
 * provider nothing remote loads.
 */
export const RemoteImagesContext = createContext({ allowed: false, register: () => () => {} })
