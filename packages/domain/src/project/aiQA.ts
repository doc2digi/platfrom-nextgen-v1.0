export interface AIQASettings {
  assistantName: string;
  welcomeMessage: string;
  showSuggestedQuestions: boolean;
  suggestedQuestions: string[];
  teachingStyle: 'direct' | 'guided';
  answerLength: 'brief' | 'standard' | 'detailed';
  language: 'auto' | 'english' | 'hindi' | 'spanish' | 'french' | 'german' | 'arabic' | 'portuguese';
  showTimestamps: boolean;
  allowReadAloud: boolean;
}
export const AI_QA_LANGUAGES = {auto:'Match the learner’s question',english:'English',hindi:'Hindi',spanish:'Spanish',french:'French',german:'German',arabic:'Arabic',portuguese:'Portuguese'} as const;
export const DEFAULT_AI_QA_SETTINGS: AIQASettings = {
  assistantName:'AI Video Tutor Q&A',
  welcomeMessage:'Ask about the concepts covered in the lesson so far. I can explain an idea, summarize key points, or help you think through a question.',
  showSuggestedQuestions:true,
  suggestedQuestions:['Summarize what was explained so far','Explain the last point in simple terms','What are the main takeaways so far?','Clarify the core concept introduced here'],
  teachingStyle:'direct',answerLength:'standard',language:'auto',showTimestamps:true,allowReadAloud:true,
};

/** Normalize saved configuration on both server and learner clients. */
export function resolveAIQASettings(input?: Partial<AIQASettings> | null): AIQASettings {
  const text = (value:unknown, max:number, fallback:string) => typeof value === 'string' && value.trim() ? value.trim().slice(0,max) : fallback;
  return {
    assistantName:text(input?.assistantName,60,DEFAULT_AI_QA_SETTINGS.assistantName),
    welcomeMessage:text(input?.welcomeMessage,500,DEFAULT_AI_QA_SETTINGS.welcomeMessage),
    showSuggestedQuestions:input?.showSuggestedQuestions !== false,
    suggestedQuestions:Array.isArray(input?.suggestedQuestions) ? [...new Set(input.suggestedQuestions.filter((value):value is string => typeof value === 'string').map(value=>value.trim().slice(0,200)).filter(Boolean))].slice(0,6) : [...DEFAULT_AI_QA_SETTINGS.suggestedQuestions],
    teachingStyle:input?.teachingStyle === 'guided' ? 'guided' : 'direct',
    answerLength:['brief','standard','detailed'].includes(input?.answerLength || '') ? input!.answerLength! : 'standard',
    language:Object.hasOwn(AI_QA_LANGUAGES,input?.language || '') ? input!.language! : 'auto',
    showTimestamps:input?.showTimestamps !== false,
    allowReadAloud:input?.allowReadAloud !== false,
  };
}

export const AI_QA_ANSWER_LIMITS = {brief:{words:80,tokens:400},standard:{words:130,tokens:650},detailed:{words:300,tokens:1600}} as const;

export function aiQAResponseInstructions(settings:AIQASettings): string {
  return `TEACHING PREFERENCES:
Teaching style: ${settings.teachingStyle === 'guided' ? 'Guide the learner with a useful hint and one focused question before giving a complete solution. If they ask for an explanation or summary, explain it while inviting them to reason about the concept.' : 'Answer the question directly in clear language, with a short example only when the transcript supports it.'}
Length: at most ${AI_QA_ANSWER_LIMITS[settings.answerLength].words} words. Use short paragraphs or bullets when helpful.
Language: ${settings.language === 'auto' ? 'Respond in the language of the learner’s question.' : AI_QA_LANGUAGES[settings.language] + '.'}
References: ${settings.showTimestamps ? 'When useful, cite the relevant supplied transcript timestamp in [mm:ss] format. Never invent a timestamp.' : 'Do not include timestamp references in the answer.'}
These preferences never permit outside knowledge, future lesson content, promotional material, or unrelated topics.`;
}
