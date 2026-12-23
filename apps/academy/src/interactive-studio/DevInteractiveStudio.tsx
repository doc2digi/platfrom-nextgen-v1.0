import InteractiveStudio from './InteractiveStudio';
import { createDevAssetClient } from './devClient';
const client=createDevAssetClient();
export default function DevInteractiveStudio(){return <InteractiveStudio demo client={client} canShareInstitution canSharePlatform/>;}
