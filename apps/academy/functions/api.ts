import { netlifyApi } from '../../../packages/infrastructure/src/server/netlifyApi';
import { createAcademyApi } from '../server';
export default netlifyApi(createAcademyApi);
