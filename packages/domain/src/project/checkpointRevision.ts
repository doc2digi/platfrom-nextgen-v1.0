export type CheckpointRevision = {
  title: string; question: string; completed: boolean;
  options?: { text: string; correct?: boolean; selected?: boolean }[];
  learnerAnswer?: string; correctAnswer?: string; explanation?: string; answerNote?: string;
};

/** Whitelist learner-facing revision fields; never return author hints or workspaces. */
export function checkpointRevision(checkpoint: Record<string, any>, completed: boolean, response?: Record<string, any> | null, watchedUntil = 0): CheckpointRevision {
  const text = (value: unknown) => typeof value === 'string' ? value.slice(0, 10000) : '';
  const revision: CheckpointRevision = {
    title: text(checkpoint.title) || 'Checkpoint',
    question: text(checkpoint.question || checkpoint.statement || checkpoint.prompt || checkpoint.instruction || checkpoint.body || checkpoint.content || checkpoint.description || checkpoint.title),
    completed,
  };
  const prediction = checkpoint.type === 'prediction-pause';
  const revealMode = checkpoint.revealMode || (checkpoint.revealTimestamp !== undefined ? 'at-reveal-timestamp' : 'never');
  const reveal = completed && (!prediction || revealMode === 'immediate-after-resume' || (revealMode === 'at-reveal-timestamp' && Number.isFinite(checkpoint.revealTimestamp) && watchedUntil >= checkpoint.revealTimestamp));
  const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
  const selectedIds: string[] = completed && response ? Array.isArray(response.selectedOptionIds) ? response.selectedOptionIds.filter((id: unknown) => typeof id === 'string') : typeof response.selectedOptionId === 'string' ? [response.selectedOptionId] : [] : [];
  if (options.length) revision.options = options.map(option => ({ text: text(option.text), ...(reveal ? { correct: Boolean(prediction ? option.isExpectedOutcome : option.isCorrect) } : {}), ...(completed && response ? { selected: selectedIds.includes(option.id) } : {}) }));
  if (!completed) { revision.answerNote = 'Complete this checkpoint to unlock its answer and explanation.'; return revision; }
  if (typeof response?.textAnswer === 'string') revision.learnerAnswer = text(response.textAnswer);
  else if (typeof response?.booleanAnswer === 'boolean') revision.learnerAnswer = response.booleanAnswer ? 'True' : 'False';
  else if (selectedIds.length) revision.learnerAnswer = options.filter(option => selectedIds.includes(option.id)).map(option => text(option.text)).join('; ');
  if (reveal) {
    if (['multiple-choice', 'confidence-answer', 'prediction-pause'].includes(checkpoint.type)) {
      const answers = options.filter(option => prediction ? option.isExpectedOutcome : option.isCorrect).map(option => text(option.text)).filter(Boolean);
      if (answers.length) revision.correctAnswer = answers.join('; ');
    } else if (checkpoint.type === 'true-false' && typeof checkpoint.isTrue === 'boolean') revision.correctAnswer = checkpoint.isTrue ? 'True' : 'False';
    else if (checkpoint.type === 'fill-blank') {
      const answers = [...(Array.isArray(checkpoint.correctAnswers) ? checkpoint.correctAnswers : []), checkpoint.correctAnswer].map(text).filter(Boolean);
      if (answers.length) revision.correctAnswer = [...new Set(answers)].join(' / ');
    } else if (checkpoint.type === 'spot-the-mistake') {
      const answers = (Array.isArray(checkpoint.hotspots) ? checkpoint.hotspots : []).filter((spot: any) => spot.correct).map((spot: any) => text(spot.feedback)).filter(Boolean);
      if (answers.length) revision.correctAnswer = answers.join('; ');
    }
    if (['matching','categorization','diagram-labeling','ordering'].includes(checkpoint.type)) {
      const items = Array.isArray(checkpoint.items) ? checkpoint.items : [];
      const targets = Array.isArray(checkpoint.targets) ? checkpoint.targets : [];
      const targetText = (id: unknown) => text(targets.find((target: any) => target.id === id)?.text);
      if (checkpoint.type === 'ordering') {
        revision.correctAnswer = items.map((item: any, index: number) => `${index+1}. ${text(item.text)}`).join('; ');
        if (Array.isArray(response?.orderedItemIds)) revision.learnerAnswer = response.orderedItemIds.map((id: unknown, index: number) => `${index+1}. ${text(items.find((item: any) => item.id === id)?.text)}`).join('; ');
      } else {
        revision.correctAnswer = items.map((item: any) => `${text(item.text)}: ${targetText(item.targetId)}`).join('; ');
        if (response?.assignments && typeof response.assignments === 'object') revision.learnerAnswer = items.map((item: any) => `${text(item.text)}: ${targetText(response.assignments[item.id]) || 'Unanswered'}`).join('; ');
      }
    }
    const explanation = text(checkpoint.explanation || (prediction ? checkpoint.revealMessage : ''));
    if (explanation) revision.explanation = explanation;
    if (!revision.correctAnswer) revision.answerNote = ['concept-check', 'code', 'sticky-note', 'popup-text', 'hotspot'].includes(checkpoint.type) ? 'This checkpoint has no single fixed correct answer.' : 'No answer key was saved for this checkpoint.';
  } else revision.answerNote = revealMode === 'never' ? 'This prediction was published without an answer reveal.' : 'The prediction answer will be available after its reveal point in the lesson.';
  return revision;
}
