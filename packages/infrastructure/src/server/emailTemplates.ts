type EmailMessage = { cc?: string; idempotencyKey?: string; to: string; subject: string; html: string; text: string };

export function supportTicketEmail(ticket: { ticketNumber: string; subject: string; queueKey?: string }, event: 'created' | 'resolved'): EmailMessage {
  const title = `Ticket ${ticket.ticketNumber} ${event}`;
  const message = `${ticket.subject}. ${event === 'created' ? 'Your ticket has been routed to ' + (ticket.queueKey || 'support').split(':')[0].replaceAll('_', ' ') + '.' : 'Your support ticket has been resolved.'} Open Help & Support in your VLearn workspace to view the conversation.`;
  return { to: '', subject: title, text: `${title}\n\n${message}`, html: layout({ preheader: title, title, intro: ticket.subject, content: `<p>${escapeHtml(message)}</p>` }) };
}

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
}

function layout(input: {
  preheader: string;
  eyebrow?: string;
  title: string;
  intro: string;
  content: string;
  button?: { label: string; url: string };
  footer?: string;
}): string {
  const button = input.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px"><tr><td style="border-radius:10px;background:#f97316"><a href="${escapeHtml(input.button.url)}" style="display:inline-block;padding:14px 22px;border-radius:10px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none">${escapeHtml(input.button.label)}</a></td></tr></table>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head><body style="margin:0;background:#f3f6f4;color:#17231f;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader)}</div><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f6f4"><tr><td align="center" style="padding:32px 14px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:620px;background:#ffffff;border:1px solid #e4ebe7;border-radius:18px;overflow:hidden"><tr><td style="padding:25px 30px;background:#17231f"><p style="margin:0;color:#a8ded1;font-size:13px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase">VLearn</p><p style="margin:7px 0 0;color:#ffffff;font-size:12px;opacity:.7">Interactive learning, made clear</p></td></tr><tr><td style="padding:34px 30px 30px"><p style="margin:0 0 10px;color:#c55d28;font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase">${escapeHtml(input.eyebrow || 'VLearn update')}</p><h1 style="margin:0;color:#17231f;font-size:28px;line-height:1.2;letter-spacing:-.4px">${escapeHtml(input.title)}</h1><p style="margin:16px 0 0;color:#52615a;font-size:16px;line-height:1.65">${escapeHtml(input.intro)}</p><div style="margin-top:22px;color:#35443d;font-size:14px;line-height:1.7">${input.content}</div>${button}${input.footer ? `<p style="margin:24px 0 0;color:#76837c;font-size:12px;line-height:1.6">${escapeHtml(input.footer)}</p>` : ''}</td></tr><tr><td style="padding:20px 30px;border-top:1px solid #edf1ef;background:#fbfcfb"><p style="margin:0;color:#819089;font-size:11px;line-height:1.6">You received this email because of activity on your VLearn account. If you need help, reply to this email or contact your workspace administrator.</p><p style="margin:8px 0 0;color:#9aa59f;font-size:11px">© ${new Date().getFullYear()} VLearn Studio</p></td></tr></table></td></tr></table></body></html>`;
}

function normalizeRole(role: string): string {
  return role === 'organization_admin' ? 'administrator' : role === 'organization_creator' ? 'creator' : role === 'organization_support' ? 'support' : role === 'organization_learner' ? 'learner' : role;
}

export function organizationInviteEmail(input: { name: string; organizationName: string; role: string; signInUrl: string }): EmailMessage {
  const greeting = input.name ? `Hi ${input.name},` : 'Hi there,';
  const role = normalizeRole(input.role);
  return {
    to: '',
    subject: `You’re invited to join ${input.organizationName} on VLearn`,
    html: layout({
      preheader: `${input.organizationName} invited you to VLearn.`,
      eyebrow: 'Workspace invitation',
      title: `Join ${input.organizationName}`,
      intro: greeting,
      content: `<p style="margin:0">You’ve been invited to join <strong>${escapeHtml(input.organizationName)}</strong> as an ${escapeHtml(role)}.</p><p style="margin:14px 0 0">Use the button below to sign in and access your workspace. Your invitation is tied to this email address.</p>`,
      button: { label: 'Accept invitation', url: input.signInUrl },
      footer: 'If you were not expecting this invitation, you can safely ignore this email.',
    }),
    text: `${greeting}\n\nYou’ve been invited to join ${input.organizationName} on VLearn as an ${role}.\n\nSign in to accept: ${input.signInUrl}\n\nIf you were not expecting this invitation, you can safely ignore this email.`,
  };
}

export function lessonInviteEmail(input: { name: string; lessonTitle: string; inviteUrl: string; expiresAt: number; inviterName?: string }): EmailMessage {
  const greeting = input.name ? `Hi ${input.name},` : 'Hi there,';
  const expiry = new Date(input.expiresAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  return {
    to: '',
    subject: `You’re invited to watch ${input.lessonTitle}`,
    html: layout({
      preheader: `Your secure invitation to ${input.lessonTitle}.`,
      eyebrow: 'Lesson invitation',
      title: 'Your lesson is ready',
      intro: greeting,
      content: `<p style="margin:0"><strong>${escapeHtml(input.inviterName || "Your lesson creator")}</strong> invited you to learn <strong>${escapeHtml(input.lessonTitle)}</strong> on VLearn.</p><p style="margin:14px 0 0">Accept this invitation before <strong>${escapeHtml(expiry)}</strong>. Open the invitation and request a six-digit email code if you are not already signed in. No password is required.</p>`,
      button: { label: 'Start learning', url: input.inviteUrl },
      footer: 'If you were not expecting this invitation, you can safely ignore this email.',
    }),
    text: `${greeting}\n\n${input.inviterName || "Your lesson creator"} invited you to learn ${input.lessonTitle} on VLearn.\n\nStart learning: ${input.inviteUrl}\n\nAccept this invitation before ${expiry}. Request a six-digit email code on the invitation page if you are not already signed in. No password is required.`,
  };
}

export function lessonAccessCodeEmail(input: { lessonTitle: string; code: string }): EmailMessage {
  return {
    to: '', subject: `Sign in to learn: ${input.lessonTitle}`,
    html: layout({ preheader: 'Your verification code expires in 15 minutes.', eyebrow: 'Lesson access', title: 'Verify your email', intro: `Sign in to open ${input.lessonTitle}.`, content: `<p>Your verification code is:</p><p style="font-size:32px;font-weight:800;letter-spacing:8px">${escapeHtml(input.code)}</p><p>This code can be used once and expires 15 minutes after it was requested. It does not limit your lesson time. Enter it on the invitation page.</p>`, footer: 'If you did not request this email, ignore it. Do not share this code.' }),
    text: `Your verification code for ${input.lessonTitle}: ${input.code}\n\nEnter it on the invitation page. It can be used once and expires 15 minutes after request. This does not limit your lesson time. Do not share this code.`,
  };
}

export function verificationCodeEmail(input: { lessonTitle: string; code: string }): EmailMessage {
  return {
    to: '',
    subject: `Your VLearn verification code for ${input.lessonTitle}`,
    html: layout({
      preheader: 'Your VLearn verification code expires in 10 minutes.',
      eyebrow: 'Secure access',
      title: 'Verify your email',
      intro: `Use this one-time code to open ${input.lessonTitle}.`,
      content: `<div style="margin:4px 0 18px;padding:20px;border:1px solid #cbe8dd;border-radius:12px;background:#f1fbf7;text-align:center"><p style="margin:0 0 7px;color:#527067;font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase">Verification code</p><p style="margin:0;color:#17231f;font-size:32px;font-weight:800;letter-spacing:8px">${escapeHtml(input.code)}</p></div><p style="margin:0">This code expires in <strong>10 minutes</strong>. Never share it with anyone.</p>`,
      footer: 'If you did not request this code, you can safely ignore this email.',
    }),
    text: `Your VLearn verification code for ${input.lessonTitle} is: ${input.code}\n\nThis code expires in 10 minutes. Never share it with anyone.\n\nIf you did not request this code, you can safely ignore this email.`,
  };
}

export function accountVerificationCodeEmail(input: { code: string }): EmailMessage {
  return {
    to: '',
    subject: 'Your VLearn account verification code',
    html: layout({
      preheader: 'Your VLearn verification code expires in 10 minutes.',
      eyebrow: 'Account security',
      title: 'Verify your email',
      intro: 'Enter this one-time code in VLearn to sign in.',
      content: `<div style="margin:4px 0 18px;padding:20px;border:1px solid #cbe8dd;border-radius:12px;background:#f1fbf7;text-align:center"><p style="margin:0 0 7px;color:#527067;font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase">Verification code</p><p style="margin:0;color:#17231f;font-size:32px;font-weight:800;letter-spacing:8px">${escapeHtml(input.code)}</p></div><p style="margin:0">This code expires in <strong>10 minutes</strong>. Never share it with anyone.</p>`,
      footer: 'If you did not create a VLearn account, you can safely ignore this email.',
    }),
    text: `Your VLearn account verification code is: ${input.code}\n\nThis code expires in 10 minutes. Never share it with anyone.`,
  };
}

export function welcomeEmail(input: { name: string; role: string; title: string; body: string; appUrl: string }): EmailMessage {
  return {
    to: '',
    subject: `Welcome to VLearn, ${input.name}`,
    html: layout({
      preheader: 'Your VLearn workspace is ready.',
      eyebrow: 'Welcome to VLearn',
      title: input.title,
      intro: `Welcome, ${input.name}. Your account is set up as ${input.role}.`,
      content: `<p style="margin:0">${escapeHtml(input.body)}</p>`,
      button: { label: 'Open VLearn', url: input.appUrl },
    }),
    text: `Hi ${input.name},\n\nWelcome to VLearn. Your account role is ${input.role}.\n\n${input.body}\n\nOpen VLearn: ${input.appUrl}`,
  };
}

export function passwordlessWelcomeEmail(input: { name: string; email: string; role: string; organizationName?: string; pendingInvitation?: boolean; signInUrl: string }): EmailMessage {
  const workspace = input.organizationName ? ` in ${input.organizationName}` : '';
  if (input.pendingInvitation) {
    const invitation = `You have been invited as ${String(input.role).replaceAll('_', ' ')}${workspace}. Sign in and accept your invitation to join the workspace.`;
    return { to: input.email, subject: 'Your VLearn workspace invitation', html: layout({ preheader: 'Accept your invitation to join the workspace.', title: 'You are invited to VLearn', intro: `Hi ${input.name},`, content: `<p>${escapeHtml(invitation)}</p><p>Use Google or a one-time email code. No password is required.</p>`, button: { label: 'Review invitation', url: input.signInUrl } }), text: `Hi ${input.name},\n\n${invitation}\n\nReview invitation: ${input.signInUrl}\n\nUse Google or a one-time email code. No password is required.` };
  }
  return { to: input.email, subject: 'Welcome to VLearn', html: layout({ preheader: 'Your VLearn account is ready. No password needed.', title: 'Your account is ready', intro: `Hi ${input.name},`, content: `<p>You have access as <strong>${escapeHtml(String(input.role || 'learner').replaceAll('_', ' '))}</strong>${escapeHtml(workspace)}.</p><p>Sign in with Google or request a one-time code sent to this email address. Your role and workspace are already assigned.</p>`, button: { label: 'Sign in to VLearn', url: input.signInUrl } }), text: `Hi ${input.name},\n\nYour VLearn account is ready as ${input.role}${workspace}.\n\nSign in: ${input.signInUrl}\n\nUse Google or a one-time email code. No password is required.` };
}

export async function sendEmail(message: EmailMessage & { to: string }): Promise<void> {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !from) throw new Error('RESEND_NOT_CONFIGURED');
  const replyTo = String(process.env.RESEND_REPLY_TO_EMAIL || '').trim();
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}) },
    body: JSON.stringify({ from, to: [message.to], ...(message.cc && message.cc !== message.to ? { cc: [message.cc] } : {}), subject: message.subject, html: message.html, text: message.text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!response.ok) throw new Error(`RESEND_DELIVERY_FAILED: ${(await response.text()).slice(0, 300)}`);
}

export function lessonAssignedEmail(input: { lessonTitle: string; assignedBy: string; dashboardUrl: string }): EmailMessage {
  return { to: '', subject: `Lesson assigned: ${input.lessonTitle}`,
    html: layout({ preheader: 'An assigned lesson is available on your dashboard.', eyebrow: 'Lesson assignment', title: 'A lesson has been assigned to you', intro: `${input.assignedBy} assigned ${input.lessonTitle} to you.`, content: '<p>The lesson is already available on your learner dashboard. Sign in with your existing account to start learning.</p>', button: { label: 'Open learner dashboard', url: input.dashboardUrl } }),
    text: `${input.assignedBy} assigned ${input.lessonTitle} to you.\nThe lesson is already available on your dashboard. Sign in with your existing account: ${input.dashboardUrl}` };
}

export function assessmentResultEmail(input: { lessonTitle: string; learnerName: string; score: number; passed: boolean; pointsEarned: number; pointsPossible: number }): EmailMessage {
  const result = `${input.passed ? 'Passed' : 'Not passed'}: ${input.score}% (${input.pointsEarned}/${input.pointsPossible} points)`;
  return { to: '', subject: `Assessment results: ${input.lessonTitle}`, html: layout({ title: 'Your assessment results', preheader: result, intro: `Hi ${input.learnerName},`, content: `<p>${escapeHtml(input.lessonTitle)}</p><p><strong>${escapeHtml(result)}</strong></p>` }), text: `Hi ${input.learnerName},\n\nAssessment: ${input.lessonTitle}\n${result}` };
}
