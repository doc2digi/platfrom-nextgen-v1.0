import type { OrganizationProfile, OrganizationType } from '../organization/types';

export type TenantStatus = 'active' | 'trial' | 'suspended' | 'pending_setup';

export interface EnterpriseTenant extends OrganizationProfile {
  status: TenantStatus;
  adminEmail: string;
  adminName: string;
  planTier: 'starter' | 'growth' | 'enterprise_unlimited';
  seatLimit: number;
  seatsUsed: number;
  creditPool: number;
  creditsUsed: number;
  lastActiveAt: string;
  lmsIntegrationType?: 'canvas_lti_1_3' | 'moodle_lti' | 'blackboard' | 'custom_webhook';
  contractNotes?: string;
}

export type TicketCategory =
  | 'lms_integration'
  | 'video_playback'
  | 'ai_generation'
  | 'billing_credits'
  | 'user_access'
  | 'general';

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';

export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';

export interface TicketMessage {
  id: string;
  sender: 'user' | 'support_agent' | 'system';
  senderName: string;
  senderEmail?: string;
  text: string;
  timestamp: string;
  attachments?: string[];
  isInternalNote?: boolean;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId: string;
  userEmail: string;
  userName: string;
  orgId: string;
  orgName?: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  messages: TicketMessage[];
  context?: {
    route?: string;
    browser?: string;
    projectId?: string;
    projectTitle?: string;
    errorLogs?: string;
  };
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  issueType?: 'system' | 'lesson';
  queueKey?: string;
  deploymentId?: string;
  parentTicketId?: string;
  escalationTicketId?: string;
  lock?: { uid: string; name: string; expiresAt: number } | null;
  notificationStatus?: 'pending' | 'sent' | 'failed';
}

export interface SystemTelemetry {
  activeTenantsCount: number;
  totalInstructors: number;
  totalStudents: number;
  totalLessonsCreated: number;
  totalQuizzesTaken: number;
  aiTokensConsumedMonth: number;
  lmsSyncSuccessRate: number; // e.g. 99.8
  apiUptime: number; // e.g. 99.98
  recentEvents: Array<{
    id: string;
    timestamp: string;
    type: 'lms_sync' | 'ai_generation' | 'tenant_provisioned' | 'ticket_created';
    description: string;
    status: 'success' | 'warning' | 'error';
    tenantName: string;
  }>;
}

export interface KnowledgeArticle {
  id: string;
  title: string;
  category: 'lms' | 'video' | 'ai' | 'export' | 'billing';
  summary: string;
  content: string;
  steps: string[];
  icon: string;
  tags: string[];
}
