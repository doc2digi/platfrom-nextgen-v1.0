import { EnterpriseTenant, SystemTelemetry, TenantStatus } from '../../../domain/src/admin/types';
import { OrganizationType } from '../../../domain/src/organization/types';
import { OrganizationService } from './organizationService';

let runtimeTenants: EnterpriseTenant[] | null = null;
let impersonatedTenantId: string | null = null;

const DEFAULT_TENANTS: EnterpriseTenant[] = [
  {
    id: 'org-stanford-001',
    name: 'Stanford University (CS & Bio Dept)',
    type: 'higher_ed',
    status: 'active',
    adminEmail: 'j.smith@stanford.edu',
    adminName: 'Prof. John Smith',
    planTier: 'enterprise_unlimited',
    seatLimit: 500,
    seatsUsed: 142,
    creditPool: 25000,
    creditsUsed: 4890,
    allowedDomains: ['stanford.edu'],
    creatorTitle: 'Professor / Faculty',
    learnerTitle: 'Enrolled Student',
    branding: {
      orgName: 'Stanford University',
      primaryColor: '#8C1515',
      supportEmail: 'course-support@stanford.edu',
    },
    ltiConfig: {
      enabled: true,
      clientId: 'lti_canvas_st_9921',
      deploymentId: 'dep_st_001',
      issuerUrl: 'https://canvas.stanford.edu',
      keysetUrl: 'https://canvas.stanford.edu/api/lti/security/jwks',
      gradeSyncEnabled: true,
    },
    webhookConfig: {
      enabled: false,
      webhookUrl: '',
      secretKey: '',
      events: ['session.completed', 'grade.updated'],
    },
    createdAt: 1736935200000,
    updatedAt: Date.now(),
    lastActiveAt: new Date().toISOString(),
    contractNotes: 'Multi-year contract covering School of Engineering and Medicine.',
  },
  {
    id: 'org-apex-002',
    name: 'Apex Tutoring & Test Prep Group',
    type: 'tutoring_agency',
    status: 'active',
    adminEmail: 'sarah.lin@apextutors.com',
    adminName: 'Sarah Lin',
    planTier: 'growth',
    seatLimit: 100,
    seatsUsed: 48,
    creditPool: 10000,
    creditsUsed: 3120,
    allowedDomains: ['apextutors.com'],
    creatorTitle: 'Lead Tutor / Instructor',
    learnerTitle: 'Tutee / Candidate',
    branding: {
      orgName: 'Apex Tutoring Group',
      primaryColor: '#2563eb',
      supportEmail: 'help@apextutors.com',
    },
    ltiConfig: {
      enabled: false,
      clientId: '',
      deploymentId: '',
      issuerUrl: '',
      keysetUrl: '',
      gradeSyncEnabled: false,
    },
    webhookConfig: {
      enabled: true,
      webhookUrl: 'https://api.apextutors.com/v1/webhooks/vlearn',
      secretKey: 'whsec_apex_9981',
      events: ['session.completed', 'grade.updated', 'interaction.answered'],
    },
    createdAt: 1740924000000,
    updatedAt: Date.now(),
    lastActiveAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    contractNotes: 'Online SAT & AP Calculus interactive video cohorts.',
  },
  {
    id: 'org-mit-003',
    name: 'MIT Open Learning Institute',
    type: 'higher_ed',
    status: 'trial',
    adminEmail: 'm.chen@mit.edu',
    adminName: 'Dr. Michael Chen',
    planTier: 'growth',
    seatLimit: 250,
    seatsUsed: 18,
    creditPool: 5000,
    creditsUsed: 920,
    allowedDomains: ['mit.edu'],
    creatorTitle: 'Instructor',
    learnerTitle: 'Student',
    branding: {
      orgName: 'MIT Open Learning',
      primaryColor: '#a31f34',
      supportEmail: 'ocw-support@mit.edu',
    },
    ltiConfig: {
      enabled: true,
      clientId: 'lti_moodle_mit_01',
      deploymentId: 'dep_mit_001',
      issuerUrl: 'https://moodle.mit.edu',
      keysetUrl: 'https://moodle.mit.edu/mod/lti/certs.php',
      gradeSyncEnabled: true,
    },
    webhookConfig: {
      enabled: false,
      webhookUrl: '',
      secretKey: '',
      events: ['session.completed'],
    },
    createdAt: 1753000000000,
    updatedAt: Date.now(),
    lastActiveAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    contractNotes: 'Pilot trial evaluating automated question checkpoints for OCW physics.',
  },
  {
    id: 'org-global-corp-004',
    name: 'Nexus Tech Global L&D',
    type: 'corporate',
    status: 'active',
    adminEmail: 'training@nexustech.io',
    adminName: 'Elena Rostova',
    planTier: 'enterprise_unlimited',
    seatLimit: 1200,
    seatsUsed: 620,
    creditPool: 50000,
    creditsUsed: 18450,
    allowedDomains: ['nexustech.io', 'nexustech.com'],
    creatorTitle: 'L&D Facilitator',
    learnerTitle: 'Team Member',
    branding: {
      orgName: 'Nexus Tech Academy',
      primaryColor: '#7c3aed',
      supportEmail: 'hr-training@nexustech.io',
    },
    ltiConfig: {
      enabled: false,
      clientId: '',
      deploymentId: '',
      issuerUrl: '',
      keysetUrl: '',
      gradeSyncEnabled: false,
    },
    webhookConfig: {
      enabled: true,
      webhookUrl: 'https://hr.nexustech.io/api/lms-sync',
      secretKey: 'whsec_nexus_4412',
      events: ['session.completed', 'grade.updated'],
    },
    createdAt: 1739180000000,
    updatedAt: Date.now(),
    lastActiveAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    contractNotes: 'Mandatory engineering onboarding & cybersecurity video interactive modules.',
  },
];

export const SystemAdminService = {
  isSuperAdmin(email?: string | null): boolean {
    void email;
    // Browser code must never grant platform authority from an email or local storage value.
    return false;
  },

  getAllTenants(): EnterpriseTenant[] {
    if (!runtimeTenants) {
      runtimeTenants = DEFAULT_TENANTS.map((tenant) => ({ ...tenant }));
    }
    return runtimeTenants.map((tenant) => ({ ...tenant }));
  },

  saveTenants(tenants: EnterpriseTenant[]): void {
    runtimeTenants = tenants.map((tenant) => ({ ...tenant }));
  },

  getTenantById(id: string): EnterpriseTenant | undefined {
    return this.getAllTenants().find((t) => t.id === id);
  },

  provisionTenant(data: {
    name: string;
    type?: OrganizationType;
    status?: TenantStatus;
    adminEmail: string;
    adminName: string;
    planTier?: 'starter' | 'growth' | 'enterprise_unlimited';
    seatLimit?: number;
    creditPool?: number;
    allowedDomains?: string[];
    contractNotes?: string;
  }): EnterpriseTenant {
    const tenants = this.getAllTenants();
    const newId = `org-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const orgType: OrganizationType = data.type || 'higher_ed';

    const newTenant: EnterpriseTenant = {
      id: newId,
      name: data.name || 'New Enterprise Institution',
      type: orgType,
      status: data.status || 'active',
      adminEmail: data.adminEmail,
      adminName: data.adminName || 'Organization Dean / Admin',
      planTier: data.planTier || 'growth',
      seatLimit: data.seatLimit || 200,
      seatsUsed: 1,
      creditPool: data.creditPool || 10000,
      creditsUsed: 0,
      allowedDomains: data.allowedDomains || [data.adminEmail.split('@')[1] || 'domain.edu'],
      creatorTitle: orgType === 'tutoring_agency' ? 'Tutor / Instructor' : orgType === 'corporate' ? 'L&D Facilitator' : 'Professor / Faculty',
      learnerTitle: orgType === 'tutoring_agency' ? 'Tutee / Student' : orgType === 'corporate' ? 'Team Member' : 'Enrolled Student',
      branding: {
        orgName: data.name,
        primaryColor: '#fc7303',
        supportEmail: data.adminEmail,
      },
      ltiConfig: {
        enabled: orgType === 'higher_ed',
        clientId: '',
        deploymentId: '',
        issuerUrl: '',
        keysetUrl: '',
        gradeSyncEnabled: orgType === 'higher_ed',
      },
      webhookConfig: {
        enabled: orgType === 'tutoring_agency' || orgType === 'corporate',
        webhookUrl: '',
        secretKey: '',
        events: ['session.completed', 'grade.updated'],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastActiveAt: new Date().toISOString(),
      contractNotes: data.contractNotes || 'Provisioned via Platform Control Center.',
    };

    tenants.unshift(newTenant);
    this.saveTenants(tenants);
    return newTenant;
  },

  updateTenantStatus(tenantId: string, status: TenantStatus): EnterpriseTenant | null {
    const tenants = this.getAllTenants();
    const index = tenants.findIndex((t) => t.id === tenantId);
    if (index === -1) return null;

    tenants[index].status = status;
    tenants[index].lastActiveAt = new Date().toISOString();
    this.saveTenants(tenants);
    return tenants[index];
  },

  updateTenantCredits(tenantId: string, additionalCredits: number): EnterpriseTenant | null {
    const tenants = this.getAllTenants();
    const index = tenants.findIndex((t) => t.id === tenantId);
    if (index === -1) return null;

    tenants[index].creditPool += additionalCredits;
    this.saveTenants(tenants);
    return tenants[index];
  },

  impersonateTenant(tenantId: string): void {
    const tenant = this.getTenantById(tenantId);
    if (!tenant) return;
    impersonatedTenantId = tenantId;
  },

  assignUserToTenant(tenantId: string, email: string, role: 'organization_admin' | 'organization_creator' | 'organization_support' | 'organization_learner', name?: string, department?: string): void {
    const tenant = this.getTenantById(tenantId);
    if (!tenant) return;
    OrganizationService.assignUserToOrg(tenantId, email, role, name, department);
  },

  getImpersonatedTenant(): EnterpriseTenant | null {
    if (!impersonatedTenantId) return null;
    return this.getTenantById(impersonatedTenantId) || null;
  },

  exitImpersonation(): void {
    impersonatedTenantId = null;
  },

  getSystemTelemetry(): SystemTelemetry {
    const tenants = this.getAllTenants();
    const totalInstructors = tenants.reduce((acc, t) => acc + t.seatsUsed, 0);
    const totalStudents = totalInstructors * 42;
    const totalCreditsUsed = tenants.reduce((acc, t) => acc + t.creditsUsed, 0);

    return {
      activeTenantsCount: tenants.filter((t) => t.status === 'active').length,
      totalInstructors,
      totalStudents,
      totalLessonsCreated: 1420 + tenants.length * 35,
      totalQuizzesTaken: 48920,
      aiTokensConsumedMonth: totalCreditsUsed * 850,
      lmsSyncSuccessRate: 99.85,
      apiUptime: 99.99,
      recentEvents: [
        {
          id: 'evt-1',
          timestamp: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
          type: 'lms_sync',
          description: 'LTI 1.3 Canvas Grade Passback: 28 student quiz results synced to Course CS-106A',
          status: 'success',
          tenantName: 'Stanford University',
        },
        {
          id: 'evt-2',
          timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
          type: 'ai_generation',
          description: 'AI Generated 6 Checkpoints & Flashcard Summary for Physics Lecture #4',
          status: 'success',
          tenantName: 'MIT Open Learning',
        },
        {
          id: 'evt-3',
          timestamp: new Date(Date.now() - 1000 * 60 * 34).toISOString(),
          type: 'ticket_created',
          description: 'New support ticket #TKT-8842: Canvas JWKS endpoint SSL verification',
          status: 'warning',
          tenantName: 'Stanford University',
        },
        {
          id: 'evt-4',
          timestamp: new Date(Date.now() - 1000 * 60 * 75).toISOString(),
          type: 'tenant_provisioned',
          description: 'Enterprise tenant provisioned for Nexus Tech Academy (1,200 seats)',
          status: 'success',
          tenantName: 'Nexus Tech Global',
        },
      ],
    };
  },
};
