import { interactiveCapabilities,INTERACTIVE_SCHEMA } from '../../../../../contracts/interactiveAsset';
import { validateInteractiveDefinition } from '../../../../../domain/src/interactive/validation';
import type { RuntimeRegistry } from '../registry';
import type { RuntimeView } from '../RuntimeHost';
import { interactiveDriver } from './driver';
import { InteractiveView } from './InteractiveView';
export function registerInteractive(registry:RuntimeRegistry<RuntimeView>){
 return registry.register({
  id:'interactive-asset-v2',kind:'interactive',version:INTERACTIVE_SCHEMA,
  capabilities:['reset','restore','play','pause','seek','speed','parameter','text','answer'],
  validate:asset=>{validateInteractiveDefinition(asset.content);},
  capabilitiesFor:asset=>interactiveCapabilities(validateInteractiveDefinition(asset.content)),
  create(asset,notify){
   const definition=validateInteractiveDefinition(asset.content);
   const driver=interactiveDriver(definition,{now:()=>performance.now(),schedule:callback=>requestAnimationFrame(callback),cancel:id=>cancelAnimationFrame(id)},notify);
   return {driver,view:({runtime})=><InteractiveView definition={definition} state={driver.state()} runtime={runtime}/>};
  }
 });
}
