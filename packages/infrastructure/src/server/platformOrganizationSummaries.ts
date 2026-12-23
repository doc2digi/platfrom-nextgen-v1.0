import { adminFirestore } from './firebaseRuntime';
import { projectedDocuments } from './projectedDocuments';
import { timeStage } from './requestTiming';

export const ORGANIZATION_LIST_FIELDS = ['name', 'type', 'adminEmail', 'allowedDomains', 'createdAt', 'updatedAt',
  'ltiConfig.enabled', 'ltiConfig.issuerUrl', 'ltiConfig.keysetUrl', 'webhookConfig.enabled', 'webhookConfig.webhookUrl'];
const controlFields = ['status', 'seatLimit', 'creditBalance', 'creditsGranted', 'creditsConsumed', 'updatedAt'];

/** Preserve the overview's 200-organization catalog and response shape. */
export async function platformOrganizationSummaries() {
  const snapshot = await timeStage('organization_summaries', () => adminFirestore.collection('organizations')
    .orderBy('createdAt', 'desc').limit(200).select(...ORGANIZATION_LIST_FIELDS).get());
  const controls = new Map((await timeStage('organization_controls', () => projectedDocuments('platformTenantControls', snapshot.docs.map(doc => doc.id), controlFields)))
    .map(doc => [doc.id, doc.data()]));
  return snapshot.docs.map(doc => {
    const data = doc.data(); const control = controls.get(doc.id);
    return { id: doc.id, name: String(data.name || 'Unnamed organization'),
      type: ['higher_ed', 'tutoring_agency', 'corporate', 'individual'].includes(String(data.type)) ? String(data.type) : 'individual',
      adminEmail: String(data.adminEmail || ''), allowedDomains: Array.isArray(data.allowedDomains) ? data.allowedDomains.map(String) : [],
      createdAt: Number(data.createdAt || 0), updatedAt: Number(data.updatedAt || data.createdAt || 0),
      integrations: { ltiConfigured: Boolean(data.ltiConfig?.enabled && data.ltiConfig?.issuerUrl && data.ltiConfig?.keysetUrl), webhookConfigured: Boolean(data.webhookConfig?.enabled && data.webhookConfig?.webhookUrl) },
      control: { status: control?.status || 'active', seatLimit: typeof control?.seatLimit === 'number' ? control.seatLimit : null,
        creditBalance: Number(control?.creditBalance || 0), creditsGranted: Number(control?.creditsGranted || 0), creditsConsumed: Number(control?.creditsConsumed || 0), updatedAt: Number(control?.updatedAt || 0) } };
  });
}
