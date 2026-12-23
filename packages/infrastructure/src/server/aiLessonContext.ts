import { adminFirestore } from './firebaseRuntime';
import { accessibleDeployment } from './learnerLibraryRoutes';
import { AIProtectionError } from './aiProtection';

export async function aiLessonContext(actor: { uid: string; email?: string }, body: Record<string, any>): Promise<Record<string, any>> {
  if (body.deploymentId) {
    if (typeof body.deploymentId !== 'string' || !/^[\w-]{1,150}$/.test(body.deploymentId)) throw new AIProtectionError('Invalid lesson.', 400);
    const demos = await adminFirestore.collection('platformDemoLessons').where('deploymentId', '==', body.deploymentId).where('status', '==', 'published').limit(1).get();
    if (demos.docs.length > 0) throw new AIProtectionError('Public demos use prepared tutor previews. Open an assigned lesson for live AI.', 403);
    const deployment = await accessibleDeployment(actor.uid, actor.email, body.deploymentId);
    if (!deployment) throw new AIProtectionError('Lesson access denied.', 403);
    return { ...(deployment.projectSnapshot as Record<string, any>), title: deployment.manifest.project.title, aiContextId: `deployment:${body.deploymentId}`, aiRequiredInteractionIds: (deployment.manifest.interactions || []).filter((item: any) => item.rule.required).map((item: any) => item.id), aiFundingOwner: deployment.orgId ? { kind: 'organization', id: deployment.orgId } : { kind: 'individual', id: deployment.ownerUid } };
  }
  if (typeof body.projectId !== 'string' || !/^[\w-]{1,150}$/.test(body.projectId)) throw new AIProtectionError('Open a saved lesson before using AI.', 400);
  const project = (await adminFirestore.collection('projects').doc(body.projectId).get()).data();
  if (!project || project.creatorId !== actor.uid) throw new AIProtectionError('Lesson access denied.', 403);
  return { ...project, aiContextId: `project:${body.projectId}` };
}
