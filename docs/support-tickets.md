# Support tickets

Open **Help & Support** from your workspace navigation. Choose a system issue or a lesson question. Learners select the published lesson for lesson questions; its stored owner determines the recipient.

| Requester | System / account issue | Lesson / learning question |
| --- | --- | --- |
| Individual learner | Platform support | Lesson creator |
| Individual creator | Platform support | Platform support |
| Organization learner | Organization support | Lesson creator in the same organization |
| Organization creator | Organization admin | Organization admin |
| Organization support | Platform support | Platform support |
| Organization admin | Platform support | Platform support |

Support inboxes include requests assigned to your role and your own submitted tickets. Organization admins can also handle their organization's support queue. Creators see only lesson questions for lessons they own. Platform support sees its platform queue, including linked escalations, rather than private organization conversations.

## Working on a ticket

Select **Claim ticket** before replying, resolving or escalating. The server acquires an exclusive five-minute lease in a Firestore transaction. The selected ticket renews every minute while open. Other team members can read it but cannot claim, reply as support, release or resolve while the lease is held. **Release ticket**, resolution, or lease expiry makes it available again. Requesters can add details while support is working.

Organization support can enter the troubleshooting summary in the reply field and select **Create platform escalation**. This creates a separate platform ticket under the support member's identity and links both records. It does not copy the original learner conversation. Resolve the original learner ticket after addressing the issue; resolving an escalation does not automatically resolve it.

## Emails and persistence

Creation and resolution send emails to the requester and the receiving creator/team. Tickets and notification events are stored together atomically in `supportTickets`; event records are in the ticket's `notifications` subcollection. Delivery uses the existing Resend integration with stable per-event, per-recipient idempotency keys. Failed delivery preserves the ticket and exposes **Retry email**. No background delivery worker is added; pending/failed events can be retried from the ticket.

Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` as for existing application emails. Platform recipients come from active `platformStaff` support members, unsuspended platform-support user profiles, and optional comma-separated `PLATFORM_SUPPORT_EMAILS`. Organization recipients come from active role-matching roster members and the organization's `supportEmail` or `adminEmail`. Creator recipients use Firebase Auth's stored email.

All ticket access uses authenticated server APIs. Requester identity, organization and destination are derived by the server. Browser Firestore access to the new collection remains denied by the existing rules. Queries use single-field equality filters and no new composite indexes. The previous in-memory demo tickets are removed; there is no stored data to migrate.

Live database validation and actual email delivery require deployment and configured provider credentials. Local tests cover routing, tenant isolation, forged identity, lesson access, concurrent claiming, lease expiry, resolution notifications and escalation.
