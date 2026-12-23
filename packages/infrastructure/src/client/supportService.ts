import { KnowledgeArticle, SupportTicket, TicketCategory, TicketPriority } from '../../../domain/src/admin/types';

import { auth } from './firebase';

async function supportRequest<T>(path = '', body?: unknown): Promise<T> {
  if (!auth.currentUser) throw new Error('Sign in to access support.');
  const response = await fetch(`/api/support/tickets${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Support request failed.');
  return data;
}

const INITIAL_KNOWLEDGE_ARTICLES: KnowledgeArticle[] = [
  {
    id: 'kb-canvas-lti',
    title: 'Preparing Canvas LMS for LTI 1.3 Advantage',
    category: 'lms',
    summary: 'Prepare Canvas metadata and sandbox validation before native grade passback credentials are enabled.',
    content: 'VLearn v1.0 supports hosted embeds and SCORM publishing. Canvas LTI 1.3 launch and grade services are in configuration mode until tenant credentials are activated.',
    steps: [
      'Navigate to Canvas Admin > Developer Keys > Add LTI Key.',
      'Set Redirect URIs to: https://vlearn.studio/api/lti/launch and Target Link URI to: https://vlearn.studio/app/learn',
      'Paste your Client ID into VLearn Organization Settings > LTI Integration.',
      'In your Canvas Course sandbox, create an Assignment > External Tool > Select VLearn Studio.',
      'Use the authenticated simulator to validate score payloads. Native Canvas SpeedGrader sync requires production LTI credentials.',
    ],
    icon: 'GraduationCap',
    tags: ['canvas', 'lti', 'gradebook', 'speedgrader', 'university'],
  },
  {
    id: 'kb-youtube-transcripts',
    title: 'Troubleshooting YouTube Captions & Subtitles Extraction',
    category: 'video',
    summary: 'Best practices for importing YouTube lectures and ensuring accurate timestamps for AI checkpoints.',
    content: 'VLearn uses automatic audio transcription and subtitle stream extraction. If a video does not have native English subtitles, VLearn AI fallback automatically transcribes the audio track.',
    steps: [
      'Ensure the YouTube video is set to Public or Unlisted (Private videos cannot be parsed by external tools).',
      'Paste the full URL (e.g. https://www.youtube.com/watch?v=...) or short URL (https://youtu.be/...).',
      'If the video has clear speech, click "Generate AI Checkpoints".',
      'You can review and edit each question timestamp on the visual timeline before publishing.',
    ],
    icon: 'Video',
    tags: ['youtube', 'captions', 'subtitles', 'audio', 'timestamps'],
  },
  {
    id: 'kb-scorm-export',
    title: 'Exporting SCORM 1.2 & SCORM 2004 Packages for LMS',
    category: 'export',
    summary: 'Package interactive lessons as standalone zip files compatible with Blackboard, Moodle, and TalentLMS.',
    content: 'VLearn allows full SCORM compliant zip packaging with built-in runtime tracking.',
    steps: [
      'Open your project in the Workspace and click "Export & Share".',
      'Select the "SCORM Package" tab.',
      'Choose SCORM 1.2 (for legacy LMS) or SCORM 2004 4th Edition (for advanced mastery scoring).',
      'Click "Download SCORM .ZIP". Upload this zip directly into your LMS Course Content section.',
    ],
    icon: 'Download',
    tags: ['scorm', 'moodle', 'blackboard', 'zip', 'compliance'],
  },
  {
    id: 'kb-tutor-embed',
    title: 'Embedding Interactive Video Player in Custom Portals & Webflow',
    category: 'export',
    summary: 'Embed interactive quizzes and video lessons seamlessly inside your agency website or student portal.',
    content: 'Using our responsive iframe embed code, you can place interactive video lessons inside any HTML webpage.',
    steps: [
      'Navigate to Project > Export & Share > Embed Code.',
      'Choose responsive aspect ratio (16:9 recommended).',
      'Copy the iframe snippet and paste it into your CMS (WordPress, Webflow, Notion, or custom React/Vue app).',
      'Progress and question scores can trigger JavaScript events via window.postMessage for custom tracking.',
    ],
    icon: 'Code',
    tags: ['embed', 'iframe', 'webflow', 'wordpress', 'javascript'],
  },
  {
    id: 'kb-ai-credits',
    title: 'Understanding AI Generation Credits & Optimization',
    category: 'billing',
    summary: 'How AI question generation, flashcard summaries, and interactive tutor responses use credits.',
    content: 'Every account receives initial AI credits upon registration. You can generate questions, transcripts, and interactive summaries at fixed low rates.',
    steps: [
      'Automatic 5-Checkpoint Generation uses 3 AI credits.',
      'Full Chapter & Summary Generation uses 2 AI credits.',
      'Interactive Learner AI Tutor queries use 1 credit per 5 questions answered.',
      'Org Admins can pool and allocate credits across all faculty members.',
    ],
    icon: 'Sparkles',
    tags: ['credits', 'pricing', 'ai', 'billing', 'quota'],
  },
];

export const SupportService = {
  getKnowledgeArticles(searchQuery?: string, category?: string): KnowledgeArticle[] {
    let list = INITIAL_KNOWLEDGE_ARTICLES;
    if (category && category !== 'all') {
      list = list.filter((a) => a.category === category);
    }
    if (searchQuery && searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q) ||
          a.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return list;
  },

  async getTickets(): Promise<SupportTicket[]> {
    return (await supportRequest<{ tickets: SupportTicket[] }>()).tickets;
  },
  async createTicket(data: { subject: string; category: TicketCategory; priority: TicketPriority; initialMessage: string; issueType: 'system' | 'lesson'; deploymentId?: string }): Promise<SupportTicket> {
    return (await supportRequest<{ ticket: SupportTicket }>('', data)).ticket;
  },
  async action(id: string, action: 'claim' | 'release' | 'reply' | 'resolve' | 'escalate' | 'retry-email', text?: string): Promise<SupportTicket> {
    return (await supportRequest<{ ticket: SupportTicket }>(`/${encodeURIComponent(id)}/${action}`, { text })).ticket;
  },
};
