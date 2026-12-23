import { DEFAULT_GRADED_TYPES } from '../../../../../../../packages/domain/src/project/checkpointGrading';
import { isStructuredInteraction, validateStructuredInteraction } from '../../../../../../../packages/domain/src/project/structuredInteractions';
import { StructuredInteractionEditor, emptyStructuredDraft, structuredDraft, type StructuredDraft } from './StructuredInteractionEditor';
import { InteractionMediaEditor } from './InteractionMediaEditor';
import { supportsInteractionMedia, validateInteractionMedia, type InteractionMedia } from '../../../../../../../packages/domain/src/project/interactionMedia';
import { VideoBranchingEditor } from './VideoBranchingEditor';
import { branchRetryIds, supportsVideoBranching, validateVideoBranches, type VideoBranchingConfig } from '../../../../../../../packages/domain/src/project/videoBranching';
import { aiAppCheckHeaders } from '../../../../../../../packages/infrastructure/src/client/aiAppCheck';
import { PracticeSettings, type PracticeSettingsValue } from './PracticeSettings';
import { supportsAdaptivePractice, validatePracticeSettings } from '../../../../../../../packages/domain/src/project/adaptivePractice';
import { createCodingWorkspace, type CodingWorkspaceDocument } from '../../../../../../../packages/domain/src/coding/types';
import { CODE_LANGUAGES, CODE_LABELS, type CodeLanguage } from '../../../../../../../packages/domain/src/coding/types';
import { individualGenerationRequest } from "../../../../../../../packages/infrastructure/src/client/aiGenerationService";
import React, { useState, useEffect, useRef } from 'react';
import type { AnyInteraction, InteractionType, MultipleChoiceOption, CodeSandboxInteraction, StickyNoteInteraction, TranscriptSegment } from '../../../../../../../packages/domain/src/project/types';
import { formatTime, generateId } from '../../../../../../../packages/domain/src/shared/helpers';
import { useAuth } from '../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { X, HelpCircle, FileText, CheckSquare, Sparkles, MousePointer, Plus, Trash2, Check, Bot, Terminal, StickyNote, Loader2 } from 'lucide-react';

interface InteractionEditorModalProps {
  projectId?: string;
  interactions?: AnyInteraction[];
  bookmarks?: import('../../../../../../../packages/domain/src/project/types').Bookmark[];
  isOpen: boolean;
  embedded?: boolean;
  onClose: () => void;
  onSave: (interaction: AnyInteraction) => void;
  initialInteraction?: AnyInteraction | null;
  anchorRect?: DOMRect | null;
  currentVideoTime: number;
  transcript?: TranscriptSegment[];
  videoTitle?: string;
  videoDescription?: string;
  videoDuration?: number;
}

const CodingWorkspace = React.lazy(() => import('../../../../../../academy/src/coding/CodingWorkspace').then(module => ({ default: module.CodingWorkspace })));

export const InteractionEditorModal: React.FC<InteractionEditorModalProps> = ({
  projectId,
  interactions = [],
  bookmarks = [],
  isOpen,
  embedded = false,
  onClose,
  onSave,
  initialInteraction,
  anchorRect,
  currentVideoTime,
  transcript = [],
  videoTitle,
  videoDescription,
  videoDuration,
}) => {
  const { user, refreshCredits } = useAuth();
  const [type, setType] = useState<InteractionType>('multiple-choice');
  const [structured, setStructured] = useState<StructuredDraft>(emptyStructuredDraft);
  const [media, setMedia] = useState<InteractionMedia | undefined>();
  const [selectedMistakeRegion, setSelectedMistakeRegion] = useState('');
  const [videoBranching, setVideoBranching] = useState<VideoBranchingConfig>({ enabled:false, routes:[] });
  const [contributesToScore, setContributesToScore] = useState(true);
  const [points, setPoints] = useState(1);
  const [required, setRequired] = useState(true);
  const [timestamp, setTimestamp] = useState<number>(0);
  const [duration, setDuration] = useState<number>(5);
  const [pauseVideo, setPauseVideo] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [x, setX] = useState<number>(20);
  const [y, setY] = useState<number>(25);
  const [title, setTitle] = useState<string>('');

  // Adaptive jumps
  const [adaptiveCorrectSeek, setAdaptiveCorrectSeek] = useState<string>('');
  const [adaptiveIncorrectSeek, setAdaptiveIncorrectSeek] = useState<string>('');

  // Multiple Choice specific
  const [question, setQuestion] = useState<string>('');
  const [options, setOptions] = useState<MultipleChoiceOption[]>([
    { id: 'opt-1', text: 'Option A', isCorrect: true, feedback: 'Correct!' },
    { id: 'opt-2', text: 'Option B', isCorrect: false, feedback: 'Incorrect.' },
  ]);
  const [allowMultiple, setAllowMultiple] = useState<boolean>(false);
  const [explanation, setExplanation] = useState<string>('');
  const [predictionEnabled, setPredictionEnabled] = useState(false);
  const [predictionRevealTimestamp, setPredictionRevealTimestamp] = useState<string>('');
  const [predictionOutcome, setPredictionOutcome] = useState('');
  const [predictionAllowConfidence, setPredictionAllowConfidence] = useState(false);
  const [predictionRevealMode, setPredictionRevealMode] = useState<'never' | 'immediate-after-resume' | 'at-reveal-timestamp'>('never');

  // Fill in Blank specific
  const [templateText, setTemplateText] = useState<string>(
    'Web development uses [_____] for structure.',
  );
  const [correctAnswer, setCorrectAnswer] = useState<string>('HTML');
  const [caseSensitive, setCaseSensitive] = useState<boolean>(false);

  // True / False specific
  const [isTrue, setIsTrue] = useState<boolean>(true);

  // Popup Text specific
  const [popupContent, setPopupContent] = useState<string>(
    'This is an informational pop-up note shown during video playback.',
  );
  const [linkUrl, setLinkUrl] = useState<string>('');
  const [linkLabel, setLinkLabel] = useState<string>('');

  // Hotspot specific
  const [hotspotLabel, setHotspotLabel] = useState<string>('Important Detail');
  const [hotspotContent, setHotspotContent] = useState<string>('Click to explore this diagram region in detail.');
  const [mistakeInstruction, setMistakeInstruction] = useState('Click everything that violates the safety procedure.');
  const [mistakeHotspots, setMistakeHotspots] = useState<Array<{ id: string; x: number; y: number; correct: boolean; feedback: string; label?: string }>>([{ id: 'mistake-1', x: 25, y: 45, correct: true, feedback: 'Describe the safety mistake.' }]);
  const [confidencePrompt, setConfidencePrompt] = useState('How confident are you?');

  // AI QA specific
  const [promptHint, setPromptHint] = useState<string>(
    'Ask any question about the concepts covered in this video segment!',
  );
  const [evaluationHint, setEvaluationHint] = useState<string>(
    'Summarize key takeaways, Explain in simple terms, What is the main point?',
  );

  // Code Sandbox specific
  const [codeSnippet, setCodeSnippet] = useState<string>(
    '# Python snippet\nprint("Hello from interactive lesson!")',
  );
  const [codeWorkspace, setCodeWorkspace] = useState<CodingWorkspaceDocument>(() => createCodingWorkspace());
  const [practiceSettings, setPracticeSettings] = useState<PracticeSettingsValue>({});
  const [codeLanguage, setCodeLanguage] = useState<CodeLanguage>('python');
  const [codeDescription, setCodeDescription] = useState<string>(
    'Run live code and verify outputs directly inside the player.',
  );

  // Sticky Note specific
  const [stickyContent, setStickyContent] = useState<string>('Remember to take notes during this step.');
  const [stickyAuthor, setStickyAuthor] = useState<string>('Instructor');
  const [stickyColor, setStickyColor] = useState<'yellow' | 'blue' | 'green' | 'purple' | 'pink'>('blue');
  const [isAiWriting, setIsAiWriting] = useState(false);
  const aiRequest = useRef<{body:string;key:string;storageKey:string} | null>(null);
  const [aiWriteError, setAiWriteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => { setSaveError(null); }, [isOpen, initialInteraction, type]);
  const [aiContextRange, setAiContextRange] = useState<{ startTime: number; endTime: number } | null>(null);

  useEffect(() => {
    if (initialInteraction) {
      setType(initialInteraction.type);
      setStructured(isStructuredInteraction(initialInteraction) ? structuredDraft(initialInteraction) : emptyStructuredDraft());
      setMedia(initialInteraction.media); setSelectedMistakeRegion('');
      setAdaptiveCorrectSeek(initialInteraction.adaptiveCorrectSeek !== undefined ? String(initialInteraction.adaptiveCorrectSeek) : '');
      setAdaptiveIncorrectSeek(initialInteraction.adaptiveIncorrectSeek !== undefined ? String(initialInteraction.adaptiveIncorrectSeek) : '');
      setVideoBranching(initialInteraction.videoBranching || {enabled:false,routes:[]});
      setRequired(initialInteraction.required !== false);
      setContributesToScore(initialInteraction.contributesToScore ?? DEFAULT_GRADED_TYPES.has(initialInteraction.type));
      setPoints(initialInteraction.points ?? 1);
      setTimestamp(initialInteraction.timestamp);
      setDuration(initialInteraction.duration || 5);
      setPauseVideo(initialInteraction.pauseVideo ?? true);
      setIsActive(initialInteraction.active !== false);
      setX(initialInteraction.x ?? 20);
      setY(initialInteraction.y ?? 25);
      setTitle(initialInteraction.title || '');
      setPracticeSettings({ conceptTags: initialInteraction.conceptTags, difficulty: initialInteraction.difficulty, adaptivePractice: initialInteraction.adaptivePractice });

      if (initialInteraction.type === 'multiple-choice') {
        const mc = initialInteraction as any;
        setQuestion(mc.question || '');
        setOptions(mc.options || []);
        setAllowMultiple(mc.allowMultiple || false);
        setExplanation(mc.explanation || '');
      } else if (initialInteraction.type === 'prediction-pause') {
        const prediction = initialInteraction as any;
        setQuestion(prediction.prompt || prediction.question || '');
        setOptions((prediction.options || []).map((option:any)=>({...option,isCorrect:Boolean(option.isExpectedOutcome)})));
        setPredictionRevealTimestamp(prediction.revealTimestamp !== undefined ? String(prediction.revealTimestamp) : '');
        setPredictionOutcome(prediction.revealMessage || prediction.outcome || '');
        setPredictionAllowConfidence(Boolean(prediction.allowConfidence));
        setPredictionRevealMode(prediction.revealMode || (prediction.revealTimestamp ? 'at-reveal-timestamp' : 'never'));
      } else if (initialInteraction.type === 'fill-blank') {
        const fb = initialInteraction as any;
        setQuestion(fb.question || '');
        setTemplateText((fb.templateText || '').replace(/\[[^\]]+\]/g, '[_____]'));
        setCorrectAnswer((fb.correctAnswers?.length ? fb.correctAnswers.join(', ') : String(fb.correctAnswer || fb.templateText?.match(/\[([^\]]+)\]/)?.[1] || '')).trim());
        setCaseSensitive(fb.caseSensitive || false);
        setExplanation(fb.explanation || '');
      } else if (initialInteraction.type === 'true-false') {
        const tf = initialInteraction as any;
        setQuestion(tf.statement || tf.question || '');
        setIsTrue(tf.isTrue ?? true);
        setExplanation(tf.explanation || '');
        setAdaptiveCorrectSeek(tf.adaptiveCorrectSeek !== undefined ? String(tf.adaptiveCorrectSeek) : '');
        setAdaptiveIncorrectSeek(tf.adaptiveIncorrectSeek !== undefined ? String(tf.adaptiveIncorrectSeek) : '');
      } else if (initialInteraction.type === 'popup-text') {
        const pop = initialInteraction as any;
        setPopupContent(pop.content || '');
        setLinkUrl(pop.linkUrl || '');
        setLinkLabel(pop.linkLabel || '');
      } else if (initialInteraction.type === 'hotspot') {
        const hs = initialInteraction as any;
        setHotspotLabel(hs.label || '');
        setHotspotContent(hs.content || '');
      } else if (initialInteraction.type === 'spot-the-mistake') {
        const spot = initialInteraction as any;
        setMistakeInstruction(spot.instruction || 'Click everything that violates the safety procedure.');
        setMistakeHotspots(spot.hotspots || []);
      } else if (initialInteraction.type === 'confidence-answer') {
        const confidence = initialInteraction as any;
        setQuestion(confidence.question || 'Which answer is correct?');
        setOptions(confidence.options || []);
        setExplanation(confidence.explanation || '');
        setConfidencePrompt(confidence.confidencePrompt || 'How confident are you?');
      } else if (initialInteraction.type === 'concept-check') {
        const ai = initialInteraction as any;
        setQuestion(ai.question || '');
        setPromptHint(ai.promptHint || '');
        setEvaluationHint(ai.evaluationHint || '');
      } else if (initialInteraction.type === 'code') {
        const cd = initialInteraction as CodeSandboxInteraction;
        setCodeWorkspace(structuredClone(cd.workspace || createCodingWorkspace(cd.codeLanguage, cd.codeSnippet)));
        setCodeSnippet(cd.codeSnippet || '');
        setCodeLanguage(cd.codeLanguage || 'python');
        setCodeDescription(cd.description || '');
      } else if (initialInteraction.type === 'sticky-note') {
        const sn = initialInteraction as StickyNoteInteraction;
        setStickyContent(sn.content || '');
        setStickyAuthor(sn.authorName || '');
        setStickyColor(sn.color || 'blue');
      }
    } else {
      setStructured(emptyStructuredDraft());
      setTimestamp(Math.round(currentVideoTime));
      setTitle('');
      setIsActive(true);
      setQuestion('');
      setOptions([
        { id: generateId('opt'), text: 'Option 1', isCorrect: true },
        { id: generateId('opt'), text: 'Option 2', isCorrect: false },
      ]);
      setVideoBranching({enabled:false,routes:[]}); setRequired(true); setMedia(undefined); setContributesToScore(true); setPoints(1);
      setAdaptiveCorrectSeek('');
      setAdaptiveIncorrectSeek('');
      setPredictionEnabled(false);
      setPredictionRevealTimestamp('');
      setPredictionOutcome('');
    }
  }, [initialInteraction, currentVideoTime, isOpen]);

  const applyAiDraft = (draft: AnyInteraction) => {
    const generated = draft as any;
    setTitle(generated.title || 'AI Checkpoint');
    setTimestamp(generated.timestamp);
    setDuration(generated.duration || 8);
    setPauseVideo(generated.pauseVideo ?? true);
    setIsActive(generated.active !== false);
    setX(generated.x ?? 20);
    setY(generated.y ?? 25);

    if (isStructuredInteraction(generated)) {
      setStructured(structuredDraft(generated));
    } else if (generated.type === 'multiple-choice') {
      setQuestion(generated.question || '');
      setOptions(generated.options || []);
      setAllowMultiple(Boolean(generated.allowMultiple));
      setExplanation(generated.explanation || '');
    } else if (generated.type === 'prediction-pause') {
      setQuestion(generated.prompt || generated.question || 'What do you think will happen next?');
      setOptions((generated.options || []).map((option:any)=>({...option,isCorrect:Boolean(option.isExpectedOutcome)})));
      setPredictionRevealTimestamp(generated.revealTimestamp !== undefined ? String(generated.revealTimestamp) : String(timestamp + 15));
      setPredictionOutcome(generated.revealMessage || generated.outcome || 'Now compare your prediction with what happens next.');
      setPredictionRevealMode(generated.revealMode || 'never');
      setPredictionAllowConfidence(Boolean(generated.allowConfidence));
    } else if (generated.type === 'fill-blank') {
      setQuestion(generated.question || '');
      setTemplateText((generated.templateText || '').replace(/\[[^\]]+\]/g, '[_____]'));
      setCorrectAnswer((generated.correctAnswers?.length ? generated.correctAnswers.join(', ') : String(generated.templateText?.match(/\[([^\]]+)\]/)?.[1] || '')).trim());
      setCaseSensitive(Boolean(generated.caseSensitive));
      setExplanation(generated.explanation || '');
    } else if (generated.type === 'true-false') {
      setQuestion(generated.question || '');
      setIsTrue(Boolean(generated.isTrue));
      setExplanation(generated.explanation || '');
    } else if (generated.type === 'popup-text') {
      setPopupContent(generated.content || '');
    } else if (generated.type === 'hotspot') {
      setHotspotLabel(generated.label || '');
      setHotspotContent(generated.content || '');
    } else if (generated.type === 'spot-the-mistake') {
      setMistakeInstruction(generated.instruction || 'Click everything that violates the safety procedure.');
      setMistakeHotspots(generated.hotspots || []);
    } else if (generated.type === 'confidence-answer') {
      setQuestion(generated.question || 'Which answer is correct?');
      setOptions(generated.options || []);
      setExplanation(generated.explanation || '');
      setConfidencePrompt(generated.confidencePrompt || 'How confident are you?');
    } else if (generated.type === 'concept-check') {
      setQuestion(generated.question || '');
      setPromptHint(generated.promptHint || '');
      setEvaluationHint(generated.evaluationHint || '');
    } else if (generated.type === 'code') {
      setCodeSnippet(generated.codeSnippet || '');
      setCodeLanguage(generated.codeLanguage || 'javascript');
      setCodeDescription(generated.description || '');
    } else if (generated.type === 'sticky-note') {
      setStickyContent(generated.content || '');
      setStickyColor(generated.color || 'yellow');
      setStickyAuthor(generated.authorName || 'Instructor');
    }
  };

  const handleAiWrite = async (practiceOnly = false) => {
    if (isAiWriting) return;
    if (transcript.length === 0) {
      setAiWriteError('Add or generate captions before using AI Write.');
      return;
    }

    setIsAiWriting(true);
    setAiWriteError(null);
    try {
      const token = await user?.getIdToken();
      const adaptivePractice = supportsAdaptivePractice({ type }) && (practiceOnly || practiceSettings.adaptivePractice?.enabled === true);
      const body = JSON.stringify({projectId,interactionType:type,timestamp,pauseVideo,adaptivePractice,difficulty:practiceSettings.difficulty || 'intermediate',practiceFocus:adaptivePractice ? [question, type === 'fill-blank' ? templateText : '', ...(practiceSettings.conceptTags || [])].filter(Boolean).join('\n') : ''});
      if (aiRequest.current?.body !== body) aiRequest.current = await individualGenerationRequest(body,user?.uid || 'anonymous');
      const response = await fetch('/api/generate-interaction', {
        method: 'POST',
        signal: AbortSignal.timeout(90_000),
        headers: {
          'Content-Type': 'application/json', ...(await aiAppCheckHeaders()),
          'Idempotency-Key': aiRequest.current!.key,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.interaction) {
        if (data.error === 'GENERATION_FAILED' || [400,402,403,422].includes(response.status)) { localStorage.removeItem(aiRequest.current!.storageKey);aiRequest.current = null; }
        throw new Error(data.message || data.error || 'AI Write could not draft this interaction.');
      }

      const generated = data.interaction as AnyInteraction;
      if (practiceOnly && !generated.adaptivePractice?.questions?.length) throw new Error('AI did not return follow-up questions. Please try again.');
      if (!practiceOnly) applyAiDraft(generated);
      if (generated.adaptivePractice?.enabled) setPracticeSettings({ conceptTags: generated.conceptTags, difficulty: generated.difficulty, adaptivePractice: generated.adaptivePractice });
      setAiContextRange(data.contextRange || null);
      localStorage.removeItem(aiRequest.current!.storageKey);aiRequest.current = null;
      await refreshCredits().catch(() => 0);
    } catch (error) {
      setAiWriteError(
        error instanceof Error ? error.message : 'AI Write could not draft this interaction.',
      );
    } finally {
      setIsAiWriting(false);
    }
  };

  const branchingSource = { ...initialInteraction, ...practiceSettings, id:initialInteraction?.id || 'draft-branch', type, timestamp, pauseVideo, x, y, title:title || 'Checkpoint', question, statement:question, options, allowMultiple, isTrue, templateText, correctAnswers:correctAnswer.split(/[|,]/).map(answer => answer.trim()).filter(Boolean), caseSensitive, required, active:isActive, videoBranching } as AnyInteraction;
  const branchingInteractions = [...interactions.filter(item => item.id !== branchingSource.id), branchingSource];

  const supportsGrading = DEFAULT_GRADED_TYPES.has(type) || type === 'concept-check';
  const isRetryCheckpoint = branchRetryIds(branchingInteractions).has(branchingSource.id);
  const gradingLocked = Boolean(practiceSettings.adaptivePractice?.enabled) || isRetryCheckpoint;
  const graded = supportsGrading && !gradingLocked && contributesToScore;

  if (!isOpen) return null;

  const handleSave = () => {
    if (isAiWriting) return;
    setSaveError(null);
    if (!Number.isFinite(timestamp) || timestamp < 0 || (videoDuration && timestamp >= videoDuration)) {
      setSaveError('Choose a checkpoint time within the video.');
      return;
    }
    if (graded && (!Number.isFinite(points) || points <= 0)) {
      setSaveError('Enter points greater than zero for a graded checkpoint.');
      return;
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      setSaveError('Display duration must be greater than zero.');
      return;
    }
    if (['multiple-choice', 'confidence-answer', 'true-false', 'prediction-pause'].includes(type) && !question.trim()) {
      setSaveError('Write a question or prompt before saving.');
      return;
    }
    if (['multiple-choice', 'confidence-answer', 'prediction-pause'].includes(type)) {
      if (options.length < 2 || options.some((option) => !option.text.trim()) || new Set(options.map((option) => option.text.trim().toLowerCase())).size !== options.length) {
        setSaveError('Add at least two distinct, non-empty answer options.');
        return;
      }
      const correctCount = options.filter((option) => option.isCorrect).length;
      if (type !== 'prediction-pause' && (correctCount === 0 || (!(type === 'multiple-choice' && allowMultiple) && correctCount !== 1))) {
        setSaveError('Select the correct answer. Single-answer questions need exactly one correct option.');
        return;
      }
    }
    if (type === 'fill-blank' && !/\[[^\[\]]*\S[^\[\]]*\]/.test(templateText)) {
      setSaveError('Add a blank using [_____], for example: Water freezes at [_____] degrees Celsius.');
      return;
    }
    if (type === 'fill-blank' && !correctAnswer.split(/[|,]/).some(answer => answer.trim() && !/^_+$/.test(answer.trim()))) {
      setSaveError('Enter at least one correct answer for the blank.');
      return;
    }
    if (type === 'fill-blank' && (templateText.match(/\[[^\]]+\]/g) || []).length !== 1) {
      setSaveError('Use exactly one [_____] blank. Accepted answers are alternatives for that blank.');
      return;
    }
    try { validateInteractionMedia({...branchingSource,type,media,options,hotspots:mistakeHotspots,pauseVideo:media && media.kind !== 'image' ? true : pauseVideo} as AnyInteraction); } catch (error) { setSaveError((error as Error).message); return; }
    const pathIssues = validateVideoBranches(branchingInteractions, videoDuration || 0);
    if (pathIssues.length) { setSaveError(pathIssues[0].message); return; }
    const baseId = initialInteraction?.id || `int-${Date.now().toString(36)}`;
    const baseTitle = title.trim() || `${type.replace('-', ' ').toUpperCase()} Checkpoint`;

    const common = {
      ...(initialInteraction?.type === type ? initialInteraction : {}),
      ...practiceSettings,
      adaptivePractice: supportsAdaptivePractice({ type }) ? practiceSettings.adaptivePractice : { enabled: false, questions: [] },
      contributesToScore: graded,
      points: graded ? points : 0,
      id: baseId,
      timestamp,
      duration,
      pauseVideo: media && media.kind !== 'image' ? true : pauseVideo,
      media,
      active: isActive,
      x,
      y,
      title: baseTitle,
      required,
      videoBranching: supportsVideoBranching({type}) ? videoBranching : {enabled:false,routes:[]},
    };

    try { validatePracticeSettings({ ...common, type } as AnyInteraction); } catch (error) { setSaveError((error as Error).message); return; }

    if (isStructuredInteraction({type})) {
      const activity = {...common,...structured,type,pauseVideo:true} as AnyInteraction;
      try { validateStructuredInteraction(activity); } catch(error) { setSaveError((error as Error).message); return; }
      onSave(activity);
    } else if (type === 'prediction-pause') {
      onSave({
        ...common,
        type: 'prediction-pause',
        pauseVideo: true,
        required: false,
        contributesToScore: false,
        points: 0,
        prompt: question.trim() || 'What do you think will happen next?',
        options: options.map((option) => ({ id: option.id, text: option.text, isExpectedOutcome: option.isCorrect || undefined, ...(option.media ? {media:option.media} : {}) })),
        allowConfidence: predictionAllowConfidence,
        revealMode: predictionRevealMode,
        revealTimestamp: predictionRevealMode === 'at-reveal-timestamp' ? Math.max(timestamp + 1, Number(predictionRevealTimestamp) || timestamp + 15) : undefined,
        revealMessage: predictionOutcome.trim() || undefined,
      });
    } else if (type === 'spot-the-mistake') {
      onSave({ ...common, type: 'spot-the-mistake', instruction: mistakeInstruction.trim() || 'Click everything that violates the safety procedure.', hotspots: mistakeHotspots });
    } else if (type === 'confidence-answer') {
      onSave({ ...common, type: 'confidence-answer', question: question.trim() || 'Which answer is correct?', options, explanation: explanation.trim() || undefined, confidencePrompt: confidencePrompt.trim() || 'How confident are you?' });
    } else if (type === 'multiple-choice') {
      onSave({
        ...common,
        type: 'multiple-choice',
        question: question.trim() || 'Select the correct answer:',
        options,
        allowMultiple,
        explanation: explanation.trim() || undefined,
        adaptiveCorrectSeek: adaptiveCorrectSeek ? Number(adaptiveCorrectSeek) : undefined,
        adaptiveIncorrectSeek: adaptiveIncorrectSeek ? Number(adaptiveIncorrectSeek) : undefined,
      });
    } else if (type === 'fill-blank') {
      const answersMatch = correctAnswer.split(/[|,]/).map((answer) => answer.trim()).filter(Boolean);
      onSave({
        ...common,
        type: 'fill-blank',
        question: question.trim() || 'Fill in the blanks:',
        templateText: templateText.replace(/\[[^\]]+\]/g, '[_____]'),
        explanation: explanation.trim() || undefined,
        correctAnswers: answersMatch,
        caseSensitive,
      });
    } else if (type === 'true-false') {
      onSave({
        ...common,
        type: 'true-false',
        question: question.trim() || 'Is this statement True or False?',
        statement: question.trim() || 'Is this statement True or False?',
        isTrue,
        explanation: explanation.trim() || undefined,
        adaptiveCorrectSeek: adaptiveCorrectSeek ? Number(adaptiveCorrectSeek) : undefined,
        adaptiveIncorrectSeek: adaptiveIncorrectSeek ? Number(adaptiveIncorrectSeek) : undefined,
      });
    } else if (type === 'popup-text') {
      onSave({
        ...common,
        type: 'popup-text',
        content: popupContent,
        linkUrl: linkUrl.trim() || undefined,
        linkLabel: linkLabel.trim() || undefined,
      });
    } else if (type === 'hotspot') {
      onSave({
        ...common,
        type: 'hotspot',
        label: hotspotLabel.trim() || 'Hotspot Insight',
        content: hotspotContent,
      });
    } else if (type === 'concept-check') {
      onSave({
        ...common,
        type: 'concept-check',
        question: question.trim() || 'Explain the key concept from this lesson.',
        promptHint,
        evaluationHint: evaluationHint.trim() || undefined,
      });
    } else if (type === 'code') {
      onSave({
        ...common,
        type: 'code',
        contributesToScore: false,
        codeSnippet,
        codeLanguage,
        workspace: { ...codeWorkspace, language: codeLanguage, files: { ...codeWorkspace.files, [codeLanguage]: codeSnippet } },
        description: codeDescription,
      });
    } else if (type === 'sticky-note') {
      onSave({
        ...common,
        type: 'sticky-note',
        content: stickyContent,
        color: stickyColor,
        authorName: stickyAuthor,
      });
    }
    onClose();
  };

  const interactionTypesList: Array<{ type: InteractionType; label: string; icon: any; group: string }> = [
    { type: 'matching', label: 'Matching', icon: CheckSquare, group: 'CHECK UNDERSTANDING' },
    { type: 'categorization', label: 'Categorization', icon: CheckSquare, group: 'CHECK UNDERSTANDING' },
    { type: 'ordering', label: 'Step Ordering', icon: FileText, group: 'PRACTICE A SKILL' },
    { type: 'diagram-labeling', label: 'Diagram Labeling', icon: MousePointer, group: 'INTERACT WITH THE VIDEO' },
    { type: 'multiple-choice', label: 'Quiz', icon: HelpCircle, group: 'CHECK UNDERSTANDING' },
    { type: 'fill-blank', label: 'Fill Blank', icon: FileText, group: 'CHECK UNDERSTANDING' },
    { type: 'true-false', label: 'True/False', icon: CheckSquare, group: 'CHECK UNDERSTANDING' },
    { type: 'confidence-answer', label: 'Confidence + Answer', icon: Sparkles, group: 'CHECK UNDERSTANDING' },
    { type: 'prediction-pause', label: 'Predict', icon: Sparkles, group: 'MAKE THEM THINK' },
    { type: 'spot-the-mistake', label: 'Spot Mistake', icon: MousePointer, group: 'INTERACT WITH THE VIDEO' },
    { type: 'hotspot', label: 'Hotspot', icon: MousePointer, group: 'INTERACT WITH THE VIDEO' },
    { type: 'popup-text', label: 'Pop-up Card', icon: Sparkles, group: 'INTERACT WITH THE VIDEO' },
    { type: 'sticky-note', label: 'Annotation', icon: StickyNote, group: 'INTERACT WITH THE VIDEO' },
    { type: 'concept-check', label: 'Concept Check', icon: Bot, group: 'CHECK UNDERSTANDING' },
    { type: 'code', label: 'Code', icon: Terminal, group: 'PRACTICE A SKILL' },
  ];
  const interactionGroups = ['CHECK UNDERSTANDING', 'MAKE THEM THINK', 'PRACTICE A DECISION', 'INTERACT WITH THE VIDEO', 'PRACTICE A SKILL', 'AI ACTIVITIES'];
  const handleInteractionTypeChange = (nextType: InteractionType) => {
    // A type change starts a fresh interaction. Do not leak fields from the
    // previous type into the new schema.
    setStructured(emptyStructuredDraft());
    setContributesToScore(DEFAULT_GRADED_TYPES.has(nextType)); setPoints(1);
    setType(nextType); setMedia(undefined); setSelectedMistakeRegion(''); setVideoBranching({enabled:false,routes:[]}); setRequired(true); setPracticeSettings({}); setCodeWorkspace(createCodingWorkspace());
    setTitle(''); setQuestion(''); setExplanation(''); setOptions([
      { id: generateId('opt'), text: '', isCorrect: nextType === 'prediction-pause' ? false : true },
      { id: generateId('opt'), text: '', isCorrect: false },
    ]);
    setAllowMultiple(false); setIsTrue(true); setTemplateText(''); setCorrectAnswer(''); setCaseSensitive(false);
    setPopupContent(''); setLinkUrl(''); setLinkLabel(''); setHotspotLabel(''); setHotspotContent('');
    setMistakeInstruction(''); setMistakeHotspots([]); setConfidencePrompt(''); setPromptHint('');
    setEvaluationHint(''); setCodeSnippet(''); setCodeDescription(''); setCodeLanguage('javascript');
    setStickyContent(''); setStickyAuthor(''); setStickyColor('blue'); setAdaptiveCorrectSeek(''); setAdaptiveIncorrectSeek('');
    setPredictionRevealTimestamp(''); setPredictionOutcome(''); setPredictionAllowConfidence(false); setPredictionRevealMode('never');
    setAiWriteError(null); setAiContextRange(null);
  };

  const pointerLeft = anchorRect
    ? Math.min(
        window.innerWidth - 32,
        Math.max(32, anchorRect.left + anchorRect.width / 2),
      )
    : null;

  return (
    <div className={embedded ? "interaction-editor-inline [&_input]:!py-1.5 [&_textarea]:!py-1.5 [&_button]:text-xs" : "interaction-editor-modal fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-[rgba(15,23,42,0.18)] p-3 pt-[max(4rem,env(safe-area-inset-top)+3.5rem)] backdrop-blur-[2px] animate-fadeIn sm:flex sm:items-center sm:justify-center sm:bg-black/50 sm:p-6"}>
      {!embedded && pointerLeft !== null && (
        <div
          className="absolute top-[calc(max(3.35rem,env(safe-area-inset-top)+2.85rem))] z-10 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-[#E4E7EC] bg-white shadow-sm sm:hidden"
          style={{ left: `${pointerLeft}px` }}
        />
      )}
      <div
        className={embedded ? "flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white" : "relative ml-auto mr-auto flex max-h-[calc(100dvh-5.25rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#E4E7EC] bg-white text-[#101010] shadow-[0_24px_60px_rgba(15,23,42,0.18)] animate-in slide-in-from-top-2 duration-200 sm:max-h-[90vh] sm:rounded-3xl sm:zoom-in-95"}
        style={
          !embedded && anchorRect && window.innerWidth < 640
            ? {
                marginTop: `${Math.max(0, anchorRect.bottom + 14)}px`,
              }
            : undefined
        }
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EBEBEB] bg-[#F8FAFC] p-3 sm:p-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#fff0e5] border border-[#fc7303]/20 flex items-center justify-center text-[#fc7303]">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#101010]">
                {initialInteraction ? 'Edit Learning Interaction' : 'Add Learning Interaction'}
              </h3>
              <p className="text-xs text-[#5A606A]">
                Configure quiz question, feedback rules, and timeline triggers.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5A606A] hover:text-[#101010] hover:bg-[#EAEAEA] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs sm:p-6 sm:text-sm">
          {/* Interaction Type Picker is only needed when creating a new interaction. */}
          {!initialInteraction && <div>
            <label className="block text-xs font-bold text-[#101010] mb-2">Interaction Type</label>
            <div className="space-y-3">
              {interactionGroups.filter((group) => interactionTypesList.some((item) => item.group === group)).map((group) => <div key={group}><p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#8C93A0]">{group}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{interactionTypesList.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const isSelected = type === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => handleInteractionTypeChange(item.type)}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#fc7303] bg-[#fff0e5] text-[#fc7303] font-bold shadow-xs'
                        : 'border-[#EBEBEB] bg-white hover:bg-[#F5F5F5] text-[#5A606A]'
                    }`}
                  >
                    <Icon size={16} className={isSelected ? 'text-[#fc7303]' : 'text-[#8C93A0]'} />
                    <span className="truncate text-xs">{item.label}</span>
                  </button>
                );
              })}</div></div>)}
            </div>
          </div>}

          {type !== 'diagram-labeling' && <div className="rounded-2xl border border-[#fc7303]/20 bg-[#fff8f2] p-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#30343A]">
                  <Sparkles size={14} className="text-[#fc7303]" />
                  AI Write this interaction
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#70757C]">
                  Drafts this {interactionTypesList.find((item) => item.type === type)?.label.toLowerCase()} from captions near {formatTime(timestamp)}. You review every field before saving.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleAiWrite()}
                disabled={isAiWriting}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#fc7303] px-3.5 text-xs font-extrabold text-white transition hover:bg-[#e36300] disabled:cursor-wait disabled:opacity-60"
              >
                {isAiWriting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                {isAiWriting ? 'Writing...' : 'AI Write (1 credit)'}
              </button>
            </div>
            {aiContextRange && (
              <p className="mt-2 text-[10px] font-semibold text-[#8A5A27]">
                Draft grounded in captions from {formatTime(aiContextRange.startTime)} to {formatTime(aiContextRange.endTime)}.
              </p>
            )}
            {aiWriteError && <p className="mt-2 text-[11px] font-bold text-red-700">{aiWriteError}</p>}
          </div>}

          {/* Title & Timestamp */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#101010] mb-1">Checkpoint Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Concept Check 1"
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-[#101010] text-xs focus:outline-none focus:border-[#fc7303]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#101010] mb-1 flex items-center justify-between">
                <span>Trigger (sec)</span>
                <span className="text-[#fc7303] font-mono font-bold">{formatTime(timestamp)}</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={timestamp}
                  onChange={(e) => setTimestamp(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-[#101010] font-mono text-xs focus:outline-none focus:border-[#fc7303]"
                />
                <button
                  type="button"
                  onClick={() => setTimestamp(Math.round(currentVideoTime))}
                  className="px-2 py-2 rounded-xl bg-[#F5F5F5] hover:bg-[#EAEAEA] border border-[#EBEBEB] text-[11px] font-bold text-[#101010] shrink-0 cursor-pointer"
                  title="Use current video playhead"
                >
                  Now
                </button>
              </div>
            </div>
          </div>

          {/* Pause Video Toggle */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#F5F5F5] border border-[#EBEBEB]">
            <div>
              <strong className="block text-xs text-[#101010]">Pause Video on Trigger</strong>
              <p className="text-[11px] text-[#5A606A]">Halts playback until the learner submits their answer.</p>
            </div>
            <input
              type="checkbox"
              checked={isStructuredInteraction({type}) || pauseVideo}
              disabled={isStructuredInteraction({type})}
              onChange={(e) => setPauseVideo(e.target.checked)}
              className="w-4 h-4 accent-[#fc7303] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[#F5F5F5] border border-[#EBEBEB]">
            <div>
              <strong className="block text-xs text-[#101010]">Interaction Status</strong>
              <p className="text-[11px] text-[#5A606A]">Inactive interactions stay in the editor but are hidden from learners.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              onClick={() => setIsActive((current) => !current)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${isActive ? 'bg-[#1B2925]' : 'bg-[#B7BCB8]'}`}
            >
              <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition ${isActive ? 'left-6' : 'left-1'}`} />
              <span className="sr-only">{isActive ? 'Active' : 'Inactive'}</span>
            </button>
          </div>

          {isStructuredInteraction({type}) && <StructuredInteractionEditor type={type as import('../../../../../../../packages/domain/src/project/structuredInteractions').StructuredInteractionType} value={structured} onChange={setStructured} imageUrl={type === 'diagram-labeling' ? media?.url : undefined} />}
          {supportsInteractionMedia(type) && <InteractionMediaEditor value={media} onChange={setMedia} imageOnly={type === 'spot-the-mistake' || type === 'diagram-labeling'} showPreview={type !== 'spot-the-mistake' && type !== 'diagram-labeling'} label={type === 'popup-text' || type === 'hotspot' ? 'Supporting media' : 'Question media'} />}
          {supportsAdaptivePractice({ type }) && <PracticeSettings value={practiceSettings} onChange={setPracticeSettings} onAiWrite={() => void handleAiWrite(true)} generating={isAiWriting} />}

          {/* TYPE-SPECIFIC CONFIGURATION */}

          {/* 1. Multiple Choice Options */}
          {(type === 'multiple-choice' || type === 'prediction-pause' || type === 'confidence-answer') && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">{type === 'prediction-pause' ? 'Prediction Prompt' : 'Question Prompt'}</label>
                <textarea
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Enter your question here..."
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-[#101010] text-xs focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#101010]">
                  <span>{type === 'prediction-pause' ? 'Prediction Choices' : 'Answer Options (check correct)'}</span>
                  {type === 'multiple-choice' && <label className="flex items-center gap-1.5 font-normal text-[#5A606A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowMultiple}
                      onChange={(e) => setAllowMultiple(e.target.checked)}
                      className="accent-[#fc7303]"
                    />
                    <span>Allow multiple correct</span>
                  </label>}
                </div>

                {options.map((opt, idx) => (
                  <div key={opt.id} className="space-y-2 rounded-xl border border-slate-200 p-2">
                    <div className="flex items-center gap-2">
                    <input
                      type={type === 'prediction-pause' ? 'radio' : 'checkbox'}
                      checked={opt.isCorrect}
                      onChange={(e) => {
                        const next = [...options];
                        if (!allowMultiple || type === 'prediction-pause') {
                          next.forEach((o) => (o.isCorrect = false));
                        }
                        next[idx].isCorrect = e.target.checked;
                        setOptions(next);
                      }}
                      className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx].text = e.target.value;
                        setOptions(next);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                        className="p-1.5 text-red-500 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    </div>
                    <details className="text-xs text-slate-600"><summary className="min-h-9 cursor-pointer py-2">Image for option {idx + 1}{opt.media ? ' (attached)' : ''}</summary><InteractionMediaEditor imageOnly label={`Option ${idx + 1} image`} value={opt.media} onChange={image => setOptions(current => current.map(option => option.id === opt.id ? {...option,media:image} : option))} /></details>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setOptions([
                      ...options,
                      { id: generateId('opt'), text: `Option ${options.length + 1}`, isCorrect: false },
                    ])
                  }
                  className="px-3 py-1.5 rounded-xl border border-[#EBEBEB] bg-[#F5F5F5] hover:bg-[#EAEAEA] text-xs font-bold text-[#101010] flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add Option</span>
                </button>
              </div>

              {type !== 'prediction-pause' && <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Feedback Explanation (optional)</label>
                <input
                  type="text"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Explain why the correct answer is right..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>}
              {type === 'prediction-pause' && <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3">
                <p className="text-xs font-extrabold text-violet-950">Reveal what actually happens</p>
                <p className="mt-1 text-[11px] leading-relaxed text-violet-800">Learners commit an answer before the video continues. The outcome appears at your reveal time.</p>
                <div className="mt-3 grid gap-2"><label className="text-[11px] font-bold text-violet-950">Reveal behavior<select value={predictionRevealMode} onChange={(event) => setPredictionRevealMode(event.target.value as typeof predictionRevealMode)} className="mt-1 w-full rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs"><option value="never">Never reveal</option><option value="immediate-after-resume">Acknowledge after resume</option><option value="at-reveal-timestamp">Reveal at video time</option></select></label>{predictionRevealMode === 'at-reveal-timestamp' && <label className="text-[11px] font-bold text-violet-950">Reveal at (seconds)<input type="number" min={Math.ceil(timestamp + 1)} max={Math.ceil(videoDuration || timestamp + 3600)} value={predictionRevealTimestamp} onChange={(event) => setPredictionRevealTimestamp(event.target.value)} className="mt-1 w-full rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs" /></label>}<label className="flex items-center gap-2 text-[11px] font-bold text-violet-950"><input type="checkbox" checked={predictionAllowConfidence} onChange={(event) => setPredictionAllowConfidence(event.target.checked)} /> Ask for confidence</label><label className="text-[11px] font-bold text-violet-950">Actual outcome / reveal message<textarea rows={2} value={predictionOutcome} onChange={(event) => setPredictionOutcome(event.target.value)} placeholder="What actually happens next?" className="mt-1 w-full rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs" /></label></div>
              </div>}
            </div>
          )}

          {/* 2. Fill in Blank */}
          {type === 'fill-blank' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">
                  Correct answer(s) <span className="font-normal text-[#777]">(separate alternatives with commas)</span>
                </label>
                <input
                  aria-label="Correct answers"
                  type="text"
                  value={correctAnswer}
                  onChange={(e) => setCorrectAnswer(e.target.value)}
                  placeholder="e.g. HTML, HyperText Markup Language"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
                <p className="mt-1 text-[10px] text-[#777]">This is the answer used for learner correctness checking. The bracket text is only the sentence placeholder.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Instruction / Question</label>
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. Complete the sentence below:"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">
                  Sentence Template (use [_____] for the missing word or phrase)
                </label>
                <textarea
                  rows={3}
                  value={templateText}
                  onChange={(e) => setTemplateText(e.target.value)}
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#5A606A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                  className="accent-[#fc7303]"
                />
                <span>Strict Case Sensitive Matching</span>
              </label>
            </div>
          )}

          {/* 3. True / False */}
          {type === 'true-false' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Statement / Question</label>
                <textarea
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. React uses a Virtual DOM for rendering optimization."
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1.5">Correct Answer</label>
                <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1">
                  <button
                    type="button"
                    onClick={() => setIsTrue(true)}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      isTrue
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs'
                        : 'border-[#EBEBEB] bg-white text-[#5A606A]'
                    }`}
                  >
                    ✓ TRUE is Correct
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsTrue(false)}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      !isTrue
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs'
                        : 'border-[#EBEBEB] bg-white text-[#5A606A]'
                    }`}
                  >
                    ✕ FALSE is Correct
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Feedback Explanation (optional)</label>
                <input
                  type="text"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Explain why this statement is true or false..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>
            </div>
          )}

          {/* 4. Pop-up Card */}
          {type === 'popup-text' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Card Content (Markdown supported)</label>
                <textarea
                  rows={4}
                  value={popupContent}
                  onChange={(e) => setPopupContent(e.target.value)}
                  placeholder="Add informative text, code snippets, or bullet points..."
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1">
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Optional Link Label</label>
                  <input
                    type="text"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="e.g. Read Documentation"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Optional Link URL</label>
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 5. Hotspot Pin */}
          {type === 'hotspot' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Pin Label</label>
                <input
                  type="text"
                  value={hotspotLabel}
                  onChange={(e) => setHotspotLabel(e.target.value)}
                  placeholder="e.g. Microchip Core"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Hotspot Popup Detail</label>
                <textarea
                  rows={3}
                  value={hotspotContent}
                  onChange={(e) => setHotspotContent(e.target.value)}
                  placeholder="Detailed explanation shown when clicking this hotspot pin..."
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>
            </div>
          )}

          {type === 'spot-the-mistake' && (
            <div className="space-y-3 pt-1">
              <label className="block text-xs font-bold text-[#101010]">Learner instruction<input value={mistakeInstruction} onChange={(e) => setMistakeInstruction(e.target.value)} className="mt-1 w-full rounded-xl border border-[#EBEBEB] px-3 py-2 text-xs" /></label>
              <div className="flex items-center justify-between"><span className="text-xs font-bold">Mistake regions</span><button type="button" disabled={mistakeHotspots.length >= 8} onClick={() => setMistakeHotspots([...mistakeHotspots, { id: generateId('mistake'), x: 50, y: 50, correct: true, feedback: '' }])} className="rounded-lg border px-2 py-1 text-[11px] font-bold">Add region</button></div>
              {media?.kind === 'image' && media.url.startsWith('https://') && <div className="space-y-2">
                <label className="block text-xs font-bold">Region to position<select className="mt-1 min-h-11 w-full rounded-xl border bg-white p-2 text-base" value={mistakeHotspots.some(spot=>spot.id === selectedMistakeRegion) ? selectedMistakeRegion : mistakeHotspots[0]?.id || ''} onChange={event=>setSelectedMistakeRegion(event.target.value)}>{mistakeHotspots.map((spot,index)=><option key={spot.id} value={spot.id}>Region {index + 1}</option>)}</select></label>
                <p className="text-xs text-slate-600">Click the image to position this region, or use the coordinates below.</p>
                <button type="button" aria-label="Place selected mistake region on image" className="relative block w-full overflow-hidden rounded-xl border border-slate-300 p-0" onClick={event=>{ const bounds=event.currentTarget.getBoundingClientRect(); if (!bounds.width || !bounds.height) return; const id=mistakeHotspots.some(spot=>spot.id === selectedMistakeRegion) ? selectedMistakeRegion : mistakeHotspots[0]?.id; setMistakeHotspots(current=>current.map(spot=>spot.id === id ? {...spot,x:Math.round(Math.min(100,Math.max(0,(event.clientX-bounds.left)/bounds.width*100))),y:Math.round(Math.min(100,Math.max(0,(event.clientY-bounds.top)/bounds.height*100)))} : spot)); }}>
                  <img src={media.url} alt={media.description || 'Position mistake regions'} referrerPolicy="no-referrer" className="block h-auto w-full" />
                  {mistakeHotspots.map((spot,index)=><span key={spot.id} className="pointer-events-none absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-xs font-bold text-white shadow" style={{left:`${spot.x}%`,top:`${spot.y}%`}}>{index + 1}</span>)}
                </button>
              </div>}
              {mistakeHotspots.map((spot, index) => <div key={spot.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-xl border border-[#EBEBEB] p-2"><input type="number" min="0" max="100" value={spot.x} aria-label={`Region ${index + 1} horizontal position`} onChange={(e) => setMistakeHotspots(mistakeHotspots.map((item) => item.id === spot.id ? { ...item, x: Number(e.target.value) } : item))} className="rounded-lg border px-2 py-1 text-xs" placeholder="X %" /><input type="number" min="0" max="100" value={spot.y} aria-label={`Region ${index + 1} vertical position`} onChange={(e) => setMistakeHotspots(mistakeHotspots.map((item) => item.id === spot.id ? { ...item, y: Number(e.target.value) } : item))} className="rounded-lg border px-2 py-1 text-xs" placeholder="Y %" /><label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={spot.correct} onChange={(e) => setMistakeHotspots(mistakeHotspots.map((item) => item.id === spot.id ? { ...item, correct: e.target.checked } : item))} /> Mistake</label><input value={spot.label || ''} aria-label={`Region ${index + 1} description`} maxLength={120} onChange={(e)=>setMistakeHotspots(current=>current.map(item=>item.id === spot.id ? {...item,label:e.target.value} : item))} className="col-span-3 min-h-11 rounded-lg border px-2 py-1 text-xs" placeholder="Describe the region, without revealing the answer" /><input value={spot.feedback} aria-label={`Region ${index + 1} feedback`} onChange={(e) => setMistakeHotspots(mistakeHotspots.map((item) => item.id === spot.id ? { ...item, feedback: e.target.value } : item))} className="col-span-3 rounded-lg border px-2 py-1 text-xs" placeholder="Feedback shown after selection" /><button type="button" onClick={()=>setMistakeHotspots(current=>current.filter(item=>item.id !== spot.id))} className="col-span-3 min-h-9 text-left text-xs font-bold text-rose-700">Remove region {index + 1}</button></div>)}
            </div>
          )}

          {type === 'confidence-answer' && <div className="mt-3 rounded-2xl border border-sky-200 bg-sky-50 p-3"><label className="block text-xs font-bold text-sky-950">Confidence prompt<input value={confidencePrompt} onChange={(e) => setConfidencePrompt(e.target.value)} className="mt-1 w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs" /></label><p className="mt-2 text-[11px] leading-relaxed text-sky-800">Learners answer the question and rate confidence. Confidence is analyzed alongside correctness.</p></div>}

          {/* 6. Concept Check */}
          {type === 'concept-check' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Concept Check Question</label>
                <textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask the learner to explain or apply the concept..." className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-[#101010] text-xs focus:outline-none focus:border-[#fc7303]" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Learner Guidance</label>
                <input
                  type="text"
                  value={promptHint}
                  onChange={(e) => setPromptHint(e.target.value)}
                  placeholder="e.g. Explain the idea in your own words."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">
                  Evaluation Guidance (optional)
                </label>
                <input
                  type="text"
                  value={evaluationHint}
                  onChange={(e) => setEvaluationHint(e.target.value)}
                  placeholder="Mention the essential ideas a strong answer should include"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>
            </div>
          )}

          {/* 7. Code Sandbox */}
          {type === 'code' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1">
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Language</label>
                  <select
                    value={codeLanguage}
                    onChange={e => { const language = e.target.value as CodeLanguage; setCodeWorkspace({ ...codeWorkspace, files: { ...codeWorkspace.files, [codeLanguage]: codeSnippet } }); setCodeLanguage(language); setCodeSnippet(codeWorkspace.files[language]); }}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  >
                    {CODE_LANGUAGES.map(language => <option key={language} value={language}>{CODE_LABELS[language]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Exercise Description</label>
                  <input
                    type="text"
                    value={codeDescription}
                    onChange={(e) => setCodeDescription(e.target.value)}
                    placeholder="e.g. Modify the loop to print 10 numbers"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  />
                </div>
              </div>

              <React.Suspense fallback={<p>Loading coding editor...</p>}><CodingWorkspace compact value={{ ...codeWorkspace, language: codeLanguage, files: { ...codeWorkspace.files, [codeLanguage]: codeSnippet } }} onChange={next => { setCodeWorkspace(next); setCodeLanguage(next.language); setCodeSnippet(next.files[next.language]); }} /></React.Suspense>
            </div>
          )}

          {/* 8. Sticky Note */}
          {type === 'sticky-note' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-[#101010] mb-1">Note Content</label>
                <textarea
                  rows={3}
                  value={stickyContent}
                  onChange={(e) => setStickyContent(e.target.value)}
                  placeholder="Key takeaway or instructor advice..."
                  className="w-full p-3 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1">
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Author Name</label>
                  <input
                    type="text"
                    value={stickyAuthor}
                    onChange={(e) => setStickyAuthor(e.target.value)}
                    placeholder="e.g. Prof. Sarah"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#101010] mb-1">Color Theme</label>
                  <select
                    value={stickyColor}
                    onChange={(e) => setStickyColor(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] focus:outline-none focus:border-[#fc7303]"
                  >
                    <option value="blue">Blue</option>
                    <option value="yellow">Yellow</option>
                    <option value="green">Green</option>
                    <option value="purple">Purple</option>
                    <option value="pink">Pink</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          <section aria-label="Checkpoint grading" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-xs font-bold text-slate-800">Grading</h3>
            {supportsGrading && !gradingLocked ? <>
              <label className="flex min-h-11 items-center gap-3 text-xs font-bold text-slate-700"><input type="checkbox" checked={contributesToScore} onChange={event => { setContributesToScore(event.target.checked); if (event.target.checked && points <= 0) setPoints(1); }} />Include in lesson score.</label>
              {graded && <label className="block text-xs font-bold text-slate-700">Points<input type="number" min="0.01" step="any" value={Number.isNaN(points) ? '' : points} onChange={event => setPoints(event.target.value === '' ? NaN : Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2" /></label>}
              <p className="text-xs text-slate-600">{graded ? 'Score = earned points ? total graded points ? 100. Unanswered checkpoints earn zero.' : 'This checkpoint records completion without affecting the score.'}</p>
            </> : <p className="text-xs text-slate-600">{isRetryCheckpoint ? 'Retry checkpoints check the original concept without adding separate points.' : gradingLocked ? 'Adaptive practice is ungraded and records completion only.' : 'This checkpoint is ungraded and does not affect the score.'}</p>}
          </section>
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-700"><input type="checkbox" checked={required} onChange={event => setRequired(event.target.checked)} />Required on the learner's assigned path</label>
          {supportsVideoBranching({type}) && <VideoBranchingEditor interaction={branchingSource} interactions={interactions} bookmarks={bookmarks} duration={videoDuration || 0} value={videoBranching} onChange={setVideoBranching} />}
          {/* Adaptive Branching Timestamps */}
          {!videoBranching.enabled && (type === 'multiple-choice' || type === 'true-false') && (
            <div className="p-3.5 rounded-2xl bg-[#F5F5F5] border border-[#EBEBEB] space-y-2">
              <strong className="block text-xs font-bold text-[#101010]">
                Simple timestamp jumps (legacy)
              </strong>
              <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1">
                <div>
                  <label className="block text-[11px] text-emerald-700 font-bold mb-1">If Correct, Jump to (sec):</label>
                  <input
                    type="number"
                    min={0}
                    value={adaptiveCorrectSeek}
                    onChange={(e) => setAdaptiveCorrectSeek(e.target.value)}
                    placeholder="e.g. 120"
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#EBEBEB] text-xs text-[#101010] font-mono focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-amber-700 font-bold mb-1">If Incorrect, Rewind to (sec):</label>
                  <input
                    type="number"
                    min={0}
                    value={adaptiveIncorrectSeek}
                    onChange={(e) => setAdaptiveIncorrectSeek(e.target.value)}
                    placeholder="e.g. 30"
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#EBEBEB] text-xs text-[#101010] font-mono focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {saveError && <p role="alert" className="px-4 py-2 text-sm font-semibold text-red-700 sm:px-6">{saveError}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#EBEBEB] bg-[#F8FAFC] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-nowrap sm:p-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#EBEBEB] bg-white hover:bg-[#EAEAEA] text-[#5A606A] text-xs font-bold transition-all cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isAiWriting}
            className="px-5 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Check size={14} />
            <span>Save Checkpoint</span>
          </button>
        </div>
      </div>
    </div>
  );
};
