import type { Express, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { authenticateServerUser, type AuthenticatedRequest, type AuthenticatedUser } from './rbacMiddleware';
import { adminFirestore, adminAuth } from './firebaseRuntime';
import { sendEmail, supportTicketEmail } from './emailTemplates';
import { canHandleTicket, canReadTicket, handlerQueues, supportQueue, assertTicketLock } from './supportPolicy';
import type { SupportTicket, TicketCategory, TicketPriority } from '../../../domain/src/admin/types';

const tickets = () => adminFirestore.collection('supportTickets');
const fail = (message: string, status = 400): never => { throw Object.assign(new Error(message), { status }); };
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const categories = ['lms_integration', 'video_playback', 'ai_generation', 'billing_credits', 'user_access', 'general'];
const priorities = ['low', 'medium', 'high', 'urgent'];
const lease = (actor: AuthenticatedUser) => ({ uid: actor.uid, name: actor.displayName || actor.email || 'Support member', expiresAt: Date.now() + 5 * 60_000 });

async function recipients(ticket: SupportTicket) {
  const emails = new Set([ticket.userEmail]);
  const key = ticket.queueKey!;
  if (key.startsWith('creator:')) {
    const creator = await adminAuth.getUser(key.slice(8));
    if (creator.email) emails.add(creator.email);
  } else if (key.startsWith('organization_')) {
    const role = key.startsWith('organization_admin:') ? 'organization_admin' : 'organization_support';
    const members = await adminFirestore.collection('organizations').doc(ticket.orgId).collection('members').where('role', '==', role).get();
    members.docs.forEach(doc => { const member = doc.data(); if (member.status === 'active' && member.email) emails.add(member.email); });
    const org = (await adminFirestore.collection('organizations').doc(ticket.orgId).get()).data();
    if (role === 'organization_support' && org?.supportEmail) emails.add(org.supportEmail);
    if (role === 'organization_admin' && org?.adminEmail) emails.add(org.adminEmail);
  } else {
    const staff = await adminFirestore.collection('platformStaff').where('role', '==', 'platform_support').get();
    staff.docs.forEach(doc => { const member = doc.data(); if (member.status === 'active' && member.email) emails.add(member.email); });
    const profiles = await adminFirestore.collection('users').where('accountRole', '==', 'platform_support').get();
    profiles.docs.forEach(doc => { const member = doc.data(); if (member.accessStatus !== 'suspended' && member.email) emails.add(member.email); });
    String(process.env.PLATFORM_SUPPORT_EMAILS || '').split(',').filter(Boolean).forEach(email => emails.add(email.trim()));
  }
  return [...emails].filter(Boolean);
}

// Persist the event with its state change. Failed deliveries can be retried without recreating a ticket.
async function notify(ticket: SupportTicket, event: 'created' | 'resolved') {
  const ref = tickets().doc(ticket.id).collection('notifications').doc(event);
  const token = randomUUID();
  const claimed = await adminFirestore.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    if (!data || data.status === 'sent' || data.status === 'sending' && data.expiresAt > Date.now()) return false;
    tx.update(ref, { status: 'sending', token, expiresAt: Date.now() + 60_000 }); return true;
  });
  if (!claimed) return;
  let status = 'sent';
  try {
    for (const email of await recipients(ticket)) await sendEmail({ ...supportTicketEmail(ticket, event), to: email, idempotencyKey: `support/${ticket.id}/${event}/${email}` });
  } catch (error) { status = 'failed'; console.error('Support notification failed:', error); }
  await adminFirestore.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    const other = (await tx.get(tickets().doc(ticket.id).collection('notifications').doc(event === 'created' ? 'resolved' : 'created'))).data();
    const notificationStatus = status === 'failed' || other?.status === 'failed' ? 'failed' : other && other.status !== 'sent' ? 'pending' : status;
    if (data?.token === token) { tx.update(ref, { status }); tx.update(tickets().doc(ticket.id), { notificationStatus }); }
  });
}

export function registerSupportRoutes(app: Express) {
  const route = (fn: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try { await fn(req, res); } catch (error) { const status = Number((error as any).status) || 500; if (status === 500) console.error('Support request failed:', error); res.status(status).json({ message: status === 500 ? 'Unable to update support tickets. Please retry.' : (error as Error).message }); }
  };
  app.get('/api/support/tickets', authenticateServerUser, route(async (req, res) => {
    const actor = req.user!;
    const snapshots = await Promise.all([tickets().where('userId', '==', actor.uid).get(), ...handlerQueues(actor).map(key => tickets().where('queueKey', '==', key).get())]);
    const unique = new Map<string, SupportTicket>();
    snapshots.forEach(snapshot => snapshot.docs.forEach(doc => { const ticket = doc.data() as SupportTicket; if (canReadTicket(actor, ticket)) unique.set(doc.id, ticket); }));
    res.json({ tickets: [...unique.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
  }));
  app.post('/api/support/tickets', authenticateServerUser, route(async (req, res) => {
    const actor = req.user!, body = req.body || {};
    const subject = text(body.subject, 120), message = text(body.initialMessage, 4000);
    if (!subject || !message || !categories.includes(body.category) || !priorities.includes(body.priority) || !['system', 'lesson'].includes(body.issueType)) fail('Provide a subject, details, issue type, category and impact.');
    let deploymentId = '', creatorUid = '';
    const learner = actor.role.endsWith('_learner');
    if (body.issueType === 'lesson' && learner) {
      deploymentId = text(body.deploymentId, 200);
      if (!deploymentId || deploymentId.includes('/')) fail('Select the lesson needing help.');
      const deployment = (await adminFirestore.collection('publishedVideoDeployments').doc(deploymentId).get()).data();
      if (!deployment || deployment.status !== 'published' || (deployment.orgId || '') !== (actor.role === 'organization_learner' ? actor.orgId || '' : '')) fail('This lesson is unavailable in your workspace.', 403);
      const sessions = await adminFirestore.collection('publishedVideoLearnerSessions').where('learnerId', '==', actor.uid).get();
      const assignments = await adminFirestore.collection('lessonAssignments').where('learnerUid', '==', actor.uid).get();
      const accessible = deployment.learnerVisibility === 'free_platform' || deployment.learnerVisibility === 'organization' && Boolean(actor.orgId) || sessions.docs.some(doc => doc.data().deploymentId === deploymentId) || assignments.docs.some(doc => doc.data().deploymentId === deploymentId && doc.data().status === 'active');
      if (!accessible || !deployment.ownerUid) fail('Choose a lesson you can access.', 403);
      creatorUid = deployment.ownerUid;
    }
    if (actor.role.startsWith('organization_') && !actor.orgId) fail('Organization access is required.', 403);
    if (!actor.email) fail('A verified email is required.', 403);
    const now = new Date().toISOString(), id = randomUUID();
    const ticket: SupportTicket = { id, ticketNumber: `TKT-${id.slice(0, 8).toUpperCase()}`, userId: actor.uid, userEmail: actor.email, userName: actor.displayName || actor.email, orgId: actor.role.startsWith('organization_') ? actor.orgId! : '', subject, category: body.category as TicketCategory, priority: body.priority as TicketPriority, issueType: body.issueType, queueKey: supportQueue(actor, body.issueType, creatorUid), ...(deploymentId ? { deploymentId } : {}), status: 'open', lock: null, notificationStatus: 'pending', messages: [{ id: randomUUID(), sender: 'user', senderName: actor.displayName || actor.email, senderEmail: actor.email, text: message, timestamp: now }], createdAt: now, updatedAt: now };
    await adminFirestore.runTransaction(async tx => { tx.create(tickets().doc(id), ticket); tx.create(tickets().doc(id).collection('notifications').doc('created'), { status: 'pending' }); });
    await notify(ticket, 'created');
    res.status(201).json({ ticket: (await tickets().doc(id).get()).data() });
  }));
  app.post('/api/support/tickets/:id/:action', authenticateServerUser, route(async (req, res) => {
    const actor = req.user!, id = String(req.params.id), action = String(req.params.action);
    if (id.includes('/')) fail('Invalid ticket.');
    if (!['claim', 'release', 'reply', 'resolve', 'escalate', 'retry-email'].includes(action)) fail('Unknown ticket action.');
    const ref = tickets().doc(id), childId = randomUUID();
    const result = await adminFirestore.runTransaction(async tx => {
      const ticket = (await tx.get(ref)).data() as SupportTicket | undefined;
      if (!ticket || !canReadTicket(actor, ticket)) fail('Ticket not found.', 404);
      const handler = canHandleTicket(actor, ticket);
      const now = new Date().toISOString();
      if (action === 'retry-email') return ticket;
      if (['resolved', 'closed'].includes(ticket.status)) fail('This ticket is already resolved.', 409);
      let next: SupportTicket = { ...ticket, updatedAt: now };
      if (action === 'claim') {
        if (!handler) fail('You cannot handle this ticket.', 403);
        if (ticket.lock && ticket.lock.uid !== actor.uid && ticket.lock.expiresAt > Date.now()) fail(`This ticket is locked by ${ticket.lock.name}.`, 409);
        next = { ...next, lock: lease(actor), status: ticket.status === 'waiting_user' ? 'waiting_user' : 'in_progress' };
      } else if (action === 'reply') {
        const message = text(req.body?.text, 4000); if (!message) fail('Enter a reply of up to 4000 characters.');
        if (ticket.messages.length >= 150) fail('This conversation is full. Create a follow-up ticket.', 409);
        if (handler) assertTicketLock(actor, ticket);
        next.messages = [...ticket.messages, { id: randomUUID(), sender: handler ? 'support_agent' : 'user', senderName: actor.displayName || actor.email || 'User', text: message, timestamp: now }];
        next.status = handler ? 'waiting_user' : ticket.status === 'waiting_user' ? 'in_progress' : ticket.status;
        if (handler) next.lock = lease(actor);
      } else {
        assertTicketLock(actor, ticket);
        if (action === 'release') next.lock = null;
        if (action === 'resolve') { next.status = 'resolved'; next.resolvedAt = now; next.lock = null; next.notificationStatus = 'pending'; tx.create(ref.collection('notifications').doc('resolved'), { status: 'pending' }); }
        if (action === 'escalate') {
          if (actor.role !== 'organization_support' || ticket.queueKey !== `organization_support:${actor.orgId}`) fail('Only organization support can escalate its support tickets.', 403);
          if (!actor.email) fail('A verified email is required.', 403);
          if (ticket.escalationTicketId) fail('This ticket already has a platform escalation.', 409);
          const message = text(req.body?.text, 4000); if (!message) fail('Explain what you tried and why platform help is needed.');
          const child: SupportTicket = { ...ticket, id: childId, ticketNumber: `TKT-${childId.slice(0, 8).toUpperCase()}`, userId: actor.uid, userEmail: actor.email!, userName: actor.displayName || actor.email!, parentTicketId: id, queueKey: 'platform_support', subject: `Escalation: ${ticket.subject}`.slice(0, 120), issueType: 'system', lock: null, status: 'open', messages: [{ id: randomUUID(), sender: 'user', senderName: actor.displayName || actor.email!, text: message, timestamp: now }], createdAt: now, updatedAt: now, notificationStatus: 'pending' };
          tx.create(tickets().doc(childId), child); tx.create(tickets().doc(childId).collection('notifications').doc('created'), { status: 'pending' }); next.escalationTicketId = childId;
          next.messages = [...ticket.messages, { id: randomUUID(), sender: 'system', senderName: 'Support', text: `Escalated to platform support as ${child.ticketNumber}.`, timestamp: now }];
        }
      }
      tx.set(ref, next); return next;
    });
    if (action === 'resolve') await notify(result, 'resolved');
    if (action === 'retry-email') { await notify(result, 'created'); if (result.resolvedAt) await notify(result, 'resolved'); }
    if (action === 'escalate') await notify((await tickets().doc(childId).get()).data() as SupportTicket, 'created');
    res.json({ ticket: (await ref.get()).data() });
  }));
}
