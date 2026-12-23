import { createApiApp } from '../../../packages/infrastructure/src/server/app';
import { netlifyApi } from '../../../packages/infrastructure/src/server/netlifyApi';
export default netlifyApi(() => createApiApp('vlearn'));
