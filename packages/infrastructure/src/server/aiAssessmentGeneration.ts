import { teachingContentPolicy } from './aiTeachingContentPolicy';
import { AIProtectionError } from './aiProtection';
import { randomUUID } from "node:crypto";
import { ASSESSMENT_QUESTION_TYPES, BLOOM_LEVELS, type AssessmentDifficulty, type BloomLevel, type CertificationQuestion } from "../../../domain/src/project/types";
import type { GoogleGenAI } from "@google/genai";
import { adminFirestore } from "./firebaseRuntime";
import { buildTranscriptContext, cleanJsonResponse } from "./aiInteractionHelpers";
export function normalizeCertificationQuestions(input: unknown, count: number): CertificationQuestion[] {
  if (!Array.isArray(input)) return [];
  const usedQuestions = new Set<string>();
  return input.flatMap((item: any, index): CertificationQuestion[] => {
    const question = String(item?.question || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (!question || usedQuestions.has(question.toLowerCase())) return [];
    usedQuestions.add(question.toLowerCase());
    const id = `cert-${randomUUID()}`;
    const bloomLevel = BLOOM_LEVELS.includes(item?.bloomLevel) ? item.bloomLevel as BloomLevel : 'understand';
    const objectiveId = String(item?.objectiveId || '').trim().slice(0, 120) || `objective-unspecified-${index + 1}`;
    const difficulty = ['beginner', 'intermediate', 'advanced'].includes(item?.difficulty) ? item.difficulty as AssessmentDifficulty : 'intermediate';
    const points = Math.min(10, Math.max(1, Math.round(Number(item?.points) || (['analyze', 'evaluate', 'create'].includes(bloomLevel) ? 2 : 1))));
    const meta = { bloomLevel, objectiveId, objectiveText: String(item?.objectiveText || '').trim().slice(0, 500), difficulty, points };
    if (item?.type === 'scenario' && !String(item.scenario || '').trim()) return [];
    if (['multiple-choice', 'scenario', 'multi-select'].includes(item?.type)) {
      const options = (Array.isArray(item?.options) ? item.options : []).slice(0, 4).map((option: any, optionIndex: number) => ({
        id: `cert-opt-${index + 1}-${optionIndex + 1}`,
        text: String(option?.text || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        isCorrect: Boolean(option?.isCorrect),
      }));
      if (options.length < 3 || options.length > 4 || options.some((option) => !option.text) || new Set(options.map((option) => option.text.toLowerCase())).size !== options.length || (item.type === 'multi-select' ? (options.filter((option) => option.isCorrect).length < 2 || options.every((option) => option.isCorrect)) : options.filter((option) => option.isCorrect).length !== 1)) return [];
      return [{ id, type: item.type, question, options, ...(item.type === 'scenario' ? { scenario: String(item.scenario || '').trim().slice(0, 2000) } : {}), explanation: String(item?.explanation || '').trim().slice(0, 320), ...meta }];
    }
    if (['short-answer', 'case-analysis'].includes(item?.type)) {
      const rubric = (Array.isArray(item.rubric) ? item.rubric : []).slice(0, 8).map((criterion: any, i: number) => ({ id: `criterion-${i}`, description: String(criterion.description || '').trim().slice(0, 500), points: Math.max(1, Math.min(10, Number(criterion.points) || 1)) }));
      if (!rubric.length || rubric.some((criterion: any) => !criterion.description) || !String(item.modelAnswer || '').trim()) return [];
      return [{ id, type: item.type, question, rubric, modelAnswer: String(item.modelAnswer).slice(0, 3000), scenario: String(item.scenario || '').slice(0, 2000), explanation: String(item.explanation || '').slice(0, 500), ...meta }];
    }
    if (item?.type === 'ordering') {
      const items = (Array.isArray(item.items) ? item.items : []).slice(0, 8).map((entry: any, i: number) => ({ id: String(entry.id || `step-${i}`), text: String(entry.text || '').trim().slice(0, 300) }));
      const order = Array.isArray(item.correctOrder) ? item.correctOrder.map(String) : [];
      if (items.length < 2 || items.some((entry: any) => !entry.text) || new Set(items.map((entry: any) => entry.id)).size !== items.length || order.length !== items.length || new Set(order).size !== items.length || order.some((id: string) => !items.some((entry: any) => entry.id === id))) return [];
      return [{ id, type: 'ordering', question, items, correctOrder: order, explanation: String(item.explanation || '').slice(0, 500), ...meta }];
    }
    if (item?.type === 'matching') {
      const pairs = (Array.isArray(item.pairs) ? item.pairs : []).slice(0, 8).map((pair: any) => ({ id: randomUUID(), rightId: randomUUID(), left: String(pair.left || '').trim().slice(0, 300), right: String(pair.right || '').trim().slice(0, 300) }));
      if (pairs.length < 2 || pairs.some((pair: any) => !pair.left || !pair.right) || new Set(pairs.map((pair: any) => pair.right)).size !== pairs.length) return [];
      return [{ id, type: 'matching', question, pairs, explanation: String(item.explanation || '').slice(0, 500), ...meta }];
    }
    if (item?.type === 'true-false' && typeof item?.isTrue === 'boolean') {
      return [{ id, type: 'true-false', question, isTrue: item.isTrue, explanation: String(item?.explanation || '').trim().slice(0, 320), ...meta }];
    }
    if (item?.type === 'fill-blank') {
      const correctAnswers = (Array.isArray(item?.correctAnswers) ? item.correctAnswers : []).map((answer: unknown) => String(answer).trim()).filter(Boolean).slice(0, 4);
      if (!correctAnswers.length) return [];
      return [{ id, type: 'fill-blank', question, correctAnswers, explanation: String(item?.explanation || '').trim().slice(0, 320), ...meta }];
    }
    return [];
  }).slice(0, count);
}

export const assessmentQuestionKey = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function assessmentTypeCounts(count: number, selectedTypes?: string[]) {
  if (selectedTypes && !(['multiple-choice', 'true-false', 'fill-blank'].every(type => selectedTypes.includes(type)) && selectedTypes.length === 3)) {
    const selected = [...new Set(selectedTypes)].filter(type => (ASSESSMENT_QUESTION_TYPES as readonly string[]).includes(type));
    if (!selected.length) throw new Error('Select at least one assessment question type');
    const counts: Record<string, number> = Object.fromEntries(ASSESSMENT_QUESTION_TYPES.map(type => [type, 0]));
    for (let index = 0; index < count; index++) counts[selected[index % selected.length]]++;
    return counts;
  }
  const multipleChoice = Math.ceil(count / 2);
  const trueFalse = Math.floor((count - multipleChoice) / 2);
  return { 'multiple-choice': multipleChoice, 'true-false': trueFalse, 'fill-blank': count - multipleChoice - trueFalse };
}

export function planAssessment(sections: any[], count: number, blueprint: Partial<Record<BloomLevel, number>> = {}, selectedTypes?: string[]) {
  if (!sections.length || sections.some(s => !s.objectives?.length)) throw new Error('Missing assessment learning objectives');
  const remaining = assessmentTypeCounts(count, selectedTypes);
  const types: string[] = [];
  while (types.length < count) for (const type of Object.keys(remaining)) {
    if (remaining[type] > 0) { types.push(type); remaining[type]--; }
  }
  const requestedLevels = BLOOM_LEVELS.flatMap(level => Array.from({ length: Math.max(0, Math.min(count, Math.round(Number(blueprint[level] || 0))) ) }, () => level));
  const levels = requestedLevels.length === count ? requestedLevels : Array.from({ length: count }, (_, index) => requestedLevels[index] || (index < Math.ceil(count / 2) ? 'understand' : 'apply'));
  const assignments: { type: string; objectiveId: string; objective: string; purpose: string; bloomLevel: BloomLevel }[][] = sections.map(() => []);
  const usedObjectives = new Map<string,number>();
  const purposes = ['apply to a new situation','explain a causal relationship','choose an appropriate next step','compare plausible alternatives','diagnose a misconception','identify a consequence','interpret a concrete example','justify a decision'];
  types.forEach((type, i) => {
    // Include beginning and end, with evenly distributed coverage between them.
    const section = count <= sections.length ? Math.round(i * (sections.length - 1) / (count - 1)) : i % sections.length;
    const objectives = sections[section].objectives;
    const objective = objectives.slice().sort((a:any,b:any) => (usedObjectives.get(assessmentQuestionKey(a.objective)) || 0)-(usedObjectives.get(assessmentQuestionKey(b.objective)) || 0))[0];
    const key = assessmentQuestionKey(objective.objective);
    usedObjectives.set(key,(usedObjectives.get(key) || 0)+1);
    assignments[section].push({ type, objectiveId: objective.id, objective: objective.objective, purpose: purposes[i % purposes.length], bloomLevel: levels[i] });
  });
  return assignments;
}

export function finalizeAssessment(candidates: CertificationQuestion[], existingQuestions: string[], count: number, selectedTypes?: string[]) {
  const seen = new Set(existingQuestions.map(assessmentQuestionKey));
  const accepted: CertificationQuestion[] = [];
  for (const question of candidates) {
    const normalized = normalizeCertificationQuestions([question], 1)[0];
    if (!normalized || !normalized.explanation?.trim()) throw new Error('Invalid assessment answer key or explanation');
    const key = assessmentQuestionKey(normalized.question);
    if (seen.has(key)) throw new Error('Assessment repeats an existing question; your existing assessment was preserved');
    seen.add(key);
    // Validation normalizes options, while the stored IDs remain stable across retries.
    accepted.push({ ...normalized, id: question.id, ...('pairs' in question ? { pairs: question.pairs } : {}), ...('items' in question ? { items: question.items, correctOrder: question.correctOrder } : {}), ...(['scenario', 'multi-select'].includes(question.type) && 'options' in question ? { options: question.options } : {}), ...(normalized.type === 'multiple-choice' && question.type === 'multiple-choice' ? { options: normalized.options.map((option,i) => ({ ...option, id: question.options[i].id })) } : {}) } as CertificationQuestion);
  }
  const expected = assessmentTypeCounts(count, selectedTypes);
  if (accepted.length !== count || Object.entries(expected).some(([type,total]) => accepted.filter(q => q.type === type).length !== total)) throw new Error('Assessment question count or type distribution is incomplete');
  return accepted;
}

export async function analyzeAssessmentSections(ref: FirebaseFirestore.DocumentReference, lease: string, ai: GoogleGenAI, update: (patch: Record<string, any>) => Promise<unknown>, startedAt: number) {
  const sections = (await ref.collection('chunks').get()).docs;
  let next = 0;
  const results = await Promise.allSettled(Array.from({length: 3}, async () => {
    while (next < sections.length) {
      if (Date.now() - startedAt > 8 * 60_000) throw new Error('CONTINUE_JOB');
      const section = sections[next++], chunkRef = ref.collection('chunks').doc(section.id);
      const data = section.data();
      if (data.objectives?.length) continue;
      let finished = false;
      for (let attempt = Number(data.analysisAttempts || 0); attempt < 4; attempt++) {
        await update({leaseUntil: Date.now() + 12 * 60_000});
        await adminFirestore.runTransaction(async tx => {
          const owner = await tx.get(ref);
          if (owner.data()?.lease !== lease) throw new Error('LEASE_LOST');
          tx.update(chunkRef, {analysisAttempts: attempt+1});
        });
        try {
          const response = await ai.models.generateContent({model: process.env.GEMINI_TEXT_MODEL || 'gemini-3.6-flash', config: {responseMimeType: 'application/json', maxOutputTokens: 1800}, contents: `Extract 3-8 distinct assessable learning objectives from this lesson section. Return a JSON array of {objective:string, evidence:string}. Each evidence must be a short exact quotation from the excerpt. Objectives should cover important concepts, decisions, procedures or applications, not trivia. Use only the supplied excerpt. Do not write questions yet.\n${teachingContentPolicy}\n${buildTranscriptContext(data.transcript,16000)}`});
          const raw = JSON.parse(cleanJsonResponse(response.text || ''));
          const text = data.transcript.map((s:any) => s.text).join(' ').replace(/\s+/g,' ').toLocaleLowerCase();
          const objectives = (Array.isArray(raw) ? raw : []).filter(o => typeof o.objective === 'string' && o.objective.trim() && typeof o.evidence === 'string' && o.evidence.trim().length >= 8 && text.includes(o.evidence.replace(/\s+/g,' ').trim().toLocaleLowerCase())).slice(0,8).map((o,i) => ({id:`objective-${section.id}-${i}`,objective:o.objective.trim().slice(0,240),evidence:o.evidence.trim().slice(0,400)}));
          if (!objectives.length) throw new Error('No grounded learning objectives in this lesson section');
          await adminFirestore.runTransaction(async tx => {
            const [owner, previous] = await Promise.all([tx.get(ref),tx.get(chunkRef)]);
            if (owner.data()?.lease !== lease) throw new Error('LEASE_LOST');
            if (previous.data()?.objectives?.length) return;
            tx.update(chunkRef,{objectives,analysisError:null});
            tx.update(ref,{analyzedChunks:Number(owner.data()?.analyzedChunks || 0)+1,updatedAt:Date.now()});
          });
          finished = true; break;
        } catch (error:any) {
          if (error.message === 'LEASE_LOST' || error instanceof AIProtectionError) throw error;
          await adminFirestore.runTransaction(async tx => {
            const owner = await tx.get(ref);
            if (owner.data()?.lease !== lease) throw new Error('LEASE_LOST');
            tx.update(chunkRef,{analysisError:String(error.message).slice(0,300)});
          });
        }
      }
      if (!finished) throw new Error('Assessment analysis retry limit reached');
    }
  }));
  const failure = results.find(r => r.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
  return (await ref.collection('chunks').get()).docs.map(d => d.data());
}

export async function generateAssessmentBatch(ai: GoogleGenAI, chunk: any, assignments: {type:string;objectiveId:string;objective:string;bloomLevel:BloomLevel}[], input: any, id: string, index: number) {
  if (!assignments.length) return {questions:[],evidence:[]};
  const response = await ai.models.generateContent({model:process.env.GEMINI_TEXT_MODEL || 'gemini-3.6-flash',config:{responseMimeType:'application/json',maxOutputTokens:5000},contents:`Create exactly ${assignments.length} original end-of-lesson assessment questions for "${input.title}". Difficulty: ${input.difficulty}. These are assessment questions, not timeline checkpoints. Follow this ordered plan exactly (one question per slot): ${JSON.stringify(assignments)}. Test understanding and application; each question must have a distinct instructional purpose. Avoid ambiguity, trick questions, implausible distractors and negative phrasing. Reused objectives must test distinct applications or decisions.
${teachingContentPolicy}
Return a JSON array. Every question must include objectiveId, objectiveText, bloomLevel, difficulty, points, sourceQuote (a short exact quotation from this excerpt supporting the answer), type, question and explanation. objectiveText must be a concise, measurable learning objective specific to this question, starting with an action verb (for example: Apply, Explain, Compare, Analyze, Evaluate, Design). Align it with the assigned learning objective and the actual cognitive task. Do not use an ID as objectiveText. Preserve the planned bloomLevel exactly: it describes the cognitive task, not difficulty. Use 1-3 points proportionate to the task.
multiple-choice: options:[{text,isCorrect}] with exactly 3-4 distinct plausible options and one correct answer.
true-false: isTrue:boolean, testing one precise claim.
fill-blank: question with a blank and correctAnswers:[string], one unambiguous essential term or short phrase.
scenario: scenario text describing a realistic situation, options:[{text,isCorrect}] (3-4 options, exactly one correct); test application or analysis.
multi-select: options:[{text,isCorrect}] (4 options, at least two correct and one incorrect); clearly ask to select all supported answers.
short-answer/case-analysis: rubric:[{description,points}], modelAnswer:string. Criteria must evaluate key ideas with partial credit. case-analysis includes scenario:string and a reasoned recommendation.
ordering: items:[{id,text}], correctOrder:[id] with every item exactly once. Ask for a sequence grounded in the lesson.
matching: pairs:[{left,right}], 2-8 distinct concept/example pairs.
Existing questions to avoid: ${JSON.stringify(input.existingQuestions || [])}.
Use only this excerpt as factual evidence; never invent facts or answer keys.\n${buildTranscriptContext(chunk.transcript,16000)}`});
  const raw = JSON.parse(cleanJsonResponse(response.text || ''));
  if (!Array.isArray(raw) || raw.length !== assignments.length) throw new Error('Incomplete assessment batch');
  const text = chunk.transcript.map((s:any) => s.text).join(' ').replace(/\s+/g,' ').toLocaleLowerCase();
  raw.forEach((q,i) => {
    if (typeof q.objectiveText !== 'string' || q.objectiveText.trim().length < 8 || q.objectiveText.trim() === q.objectiveId || q.type !== assignments[i].type || q.objectiveId !== assignments[i].objectiveId || q.bloomLevel !== assignments[i].bloomLevel || typeof q.sourceQuote !== 'string' || q.sourceQuote.trim().length < 8 || !text.includes(q.sourceQuote.replace(/\s+/g,' ').trim().toLocaleLowerCase())) throw new Error('Assessment question lacks matching objective, Bloom task, or transcript evidence');
  });
  const questions = normalizeCertificationQuestions(raw.map((question, index) => ({ ...question, objectiveText: question.objectiveText.trim().slice(0, 500) })), assignments.length).map((q,i) => ({...q,id:`cert-${id}-${index}-${i}`}));
  if (questions.length !== assignments.length || questions.some(q => !q.explanation?.trim()) || questions.some(q => (input.existingQuestions || []).some((text:string) => assessmentQuestionKey(text) === assessmentQuestionKey(q.question)))) throw new Error('Invalid or duplicate assessment questions');
  return {questions,evidence:raw.map(q => ({objectiveId:q.objectiveId,sourceQuote:q.sourceQuote.trim().slice(0,400)}))};
}
