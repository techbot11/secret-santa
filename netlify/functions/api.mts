import type { Config } from '@netlify/functions'
import { handle } from '../../server/app'

export default (req: Request) => handle(req)

export const config: Config = {
  path: '/api/*',
}
