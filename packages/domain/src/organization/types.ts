export type OrganizationType =
  | "higher_ed"
  | "tutoring_agency"
  | "corporate"
  | "individual";

export interface OrganizationBranding {
  orgName: string;
  logoUrl?: string;
  primaryColor?: string;
  supportEmail?: string;
}

export interface LtiConfig {
  enabled: boolean;
  clientId: string;
  deploymentId: string;
  issuerUrl: string;
  keysetUrl: string;
  gradeSyncEnabled: boolean;
}

export interface WebhookConfig {
  enabled: boolean;
  webhookUrl: string;
  secretKey: string;
  events: ("session.completed" | "grade.updated" | "interaction.answered")[];
}

export interface OrgStats {
  activeInstructors: number;
  activeStudents: number;
  totalLessons: number;
  completedQuizzes: number;
}

export interface OrgMember {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role:
    | "organization_admin"
    | "organization_creator"
    | "organization_support"
    | "organization_learner";
  status: "active" | "invited" | "suspended" | "revoked" | "expired";
  department?: string;
  joinedAt: number;
  creditAllocation?: number;
  creditUsed?: number;
  invitedByUid?: string;
  invitedByEmail?: string;
  invitationTokenHash?: string;
  invitationExpiresAt?: number;
  invitationDeliveryStatus?: "pending" | "sent" | "failed";
  invitationDeliveryAttempts?: number;
  invitationLastSentAt?: number;
  invitationRevokedAt?: number;
}

export interface OrganizationProfile {
  id: string;
  name: string;
  slug?: string;
  type: OrganizationType;
  allowedDomains: string[]; // e.g. ["stanford.edu", "apextutors.com"]
  creatorTitle: string; // e.g. "Professor / Faculty" or "Instructor / Tutor"
  learnerTitle: string; // e.g. "Student" or "Tutee"
  adminEmail?: string;
  adminName?: string;
  branding: OrganizationBranding;
  ltiConfig: LtiConfig;
  webhookConfig: WebhookConfig;
  stats?: OrgStats;
  createdAt: number;
  updatedAt: number;
}

export const ORGANIZATION_PRESETS: Record<
  OrganizationType,
  Partial<OrganizationProfile>
> = {
  higher_ed: {
    type: "higher_ed",
    creatorTitle: "Professor / Faculty",
    learnerTitle: "Student",
    branding: {
      orgName: "University Faculty Portal",
      primaryColor: "#8c1515",
    },
    ltiConfig: {
      enabled: true,
      clientId: "lti-client-canvas-01",
      deploymentId: "dept-eng-101",
      issuerUrl: "https://canvas.university.edu",
      keysetUrl: "https://canvas.university.edu/api/lti/security/jwks",
      gradeSyncEnabled: true,
    },
  },
  tutoring_agency: {
    type: "tutoring_agency",
    creatorTitle: "Tutor / Instructor",
    learnerTitle: "Tutee / Student",
    branding: {
      orgName: "Academy Learning Hub",
      primaryColor: "#3b82f6",
    },
    webhookConfig: {
      enabled: true,
      webhookUrl: "https://api.apextutors.com/webhooks/vlearn",
      secretKey: "whsec_apextutors_prod_9918",
      events: ["session.completed", "grade.updated"],
    },
  },
  corporate: {
    type: "corporate",
    creatorTitle: "Corporate Trainer",
    learnerTitle: "Employee",
    branding: {
      orgName: "Enterprise L&D Portal",
      primaryColor: "#10b981",
    },
  },
  individual: {
    type: "individual",
    creatorTitle: "Creator",
    learnerTitle: "Learner",
    branding: {
      orgName: "VLearn Studio Studio",
      primaryColor: "#fc7303",
    },
  },
};
