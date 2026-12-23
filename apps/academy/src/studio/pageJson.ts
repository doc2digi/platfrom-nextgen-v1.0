import {parseDefinition} from '../interactive/engine';
﻿import { assessmentFromFields, parseAssessment, type Assessment } from '../../../../packages/runtimes/learning/src/writtenAssessmentModel';
import { newBlock, registry } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { isLayoutBlock, maxNodeObjectives, maxObjectiveLength, validId, type CourseNode } from '../../../../packages/domain/src/course/courseModel';

const maxSize = 350_000;
const maxBlocks = 100;
const bytes = (value: string) => new TextEncoder().encode(value).length;
type PortableBlock = { id: string; parent: string | null; kind: string; fields: Record<string, string>; assessment?: Assessment };
type PortablePage = { version: 1; title: string; description: string; learningObjectives?: string[]; blocks: PortableBlock[] };

export function exportPageJson(page: CourseNode): PortablePage {
  const ids = new Map(page.blocks.map((block, index) => [block.id, 'block-' + (index + 1)]));
  return {
    version: 1, title: page.title, description: page.description,
    ...(page.learningObjectives && { learningObjectives: page.learningObjectives }),
    blocks: page.blocks.map(block => {
      const fields = { ...block.fields };
      let assessment: Assessment | undefined;
      if (block.kind === 'assessment') {
        try { assessment = assessmentFromFields(fields); delete fields.assessment; } catch { /* Preserve incomplete draft JSON. */ }
      }
      return {
      id: ids.get(block.id)!, parent: block.parentId === page.id ? null : ids.get(block.parentId) ?? null,
      kind: block.kind, fields, ...(assessment && { assessment }),
      };
    }),
  };
}
export function pagePrompt(page: CourseNode, course: { board: string; grade: string; subject: string; language: string }) {
  const example: PortablePage = {
    version: 1, title: page.title || 'Lesson title', description: 'A short introduction',
    blocks: [
      { id: 'heading', parent: null, kind: 'heading', fields: { title: 'Explain the concept' } },
      { id: 'explanation', parent: null, kind: 'rich-text', fields: { body: 'Write the explanation in Markdown.' } },
      { id: 'check', parent: null, kind: 'concept-check', fields: {
        title: 'Check your understanding', question: 'Write a question',
        options: 'First option\nSecond option', answer: '1', hint: 'Give a short hint.',
      } },
    ],
  };
  return [
    'Write a lesson and return only JSON using this Academy Studio format.',
    'Give every block a unique ID. Keep blocks in reading order. Use null for a top-level block.',
    'To nest content, use a container block and set each nested block parent to the container ID.',
    'Use heading, rich-text, icon-text, table, flashcard, callout, takeaway, concept-check, prediction, explanation-response, or container blocks. All field values must be strings. For icon-text use title, subtitle, body (Markdown), and icon (clock, database, book, idea, checklist, network, experiment, or sparkles). For a table, use a cells string containing a JSON array of equal-length string rows, starting with the headers. For flashcards, use kind flashcard with a deck title and a cards string containing a JSON array of objects with prompt and answer strings. Answers support Markdown. Provide options separated by newlines and a one-based correct answer.',
    'Course context: ' + JSON.stringify({ ...course, pageTitle: page.title, pageDescription: page.description }),
    'If asked for a written exam, add one assessment block. Set its fields.title and fields.body plus an assessment object with totalMarks and sections. Each section has title and questions. Each question has id, prompt, marks, modelAnswer, acceptableAnswers (array of strings), rubric (array of objects with description and points), and optional hint and revisionPrompt. Question marks must equal totalMarks and rubric points must equal the question marks.',
    JSON.stringify(example, null, 2),
  ].join('\n\n');
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(name + ' must be an object.');
  return value as Record<string, unknown>;
}
function string(value: unknown, max: number, name: string): string {
  if (typeof value !== 'string' || value.length > max) throw new Error(name + ' must be text of up to ' + max + ' characters.');
  return value;
}

export function importPageJson(source: string, page: CourseNode): CourseNode {
  if (bytes(source) > maxSize) throw new Error('The JSON exceeds the page size limit.');
  let raw: unknown;
  try { raw = JSON.parse(source.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')); }
  catch { throw new Error('Paste valid page JSON.'); }
  const data = object(raw, 'Page');
  if (data.version !== 1) throw new Error('Page JSON must use version 1.');
  const title = string(data.title, 240, 'Title');
  const description = string(data.description, 5000, 'Description');
  const learningObjectives = data.learningObjectives;
  if (learningObjectives !== undefined && (!Array.isArray(learningObjectives) || learningObjectives.length > maxNodeObjectives ||
    learningObjectives.some(value => typeof value !== 'string' || value.length > maxObjectiveLength)))
    throw new Error('Provide up to five learning objectives of 300 characters each.');
  if (!Array.isArray(data.blocks) || data.blocks.length > maxBlocks) throw new Error('Provide a blocks array with up to 100 blocks.');
  const seen = new Map<string, PortableBlock>();
  for (const [index, item] of data.blocks.entries()) {
    const name = 'Block ' + (index + 1);
    const record = object(item, name);
    const id = string(record.id, 128, name + ' ID');
    const kind = string(record.kind, 100, name + ' type');
    if (!registry[kind] || !validId(id) || seen.has(id)) throw new Error(name + ' needs a supported type and a unique ID.');
    const parent = record.parent === null ? null : string(record.parent, 128, name + ' parent');
    const fields = Object.fromEntries(Object.entries(object(record.fields, name + ' fields')).map(([key, value]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/.test(key) || ['constructor', 'prototype'].includes(key))
        throw new Error(name + ' has an invalid field name.');
      return [key, string(value, maxSize, name + ' field ' + key)];
    }));
    if (kind === 'assessment' && record.assessment !== undefined) fields.assessment = JSON.stringify(parseAssessment(record.assessment));
    if (kind === 'assessment') assessmentFromFields(fields);
    if (kind === 'interactive' && fields.definition) parseDefinition(fields.definition);
    seen.set(id, { id, parent, kind, fields });
  }

  for (const block of seen.values()) {
    const visited = new Set([block.id]);
    let parent = block.parent;
    while (parent !== null) {
      const entry = seen.get(parent);
      if (!entry || !isLayoutBlock(entry.kind) || visited.has(parent))
        throw new Error('Block ' + block.id + ' references a missing, invalid, or circular parent.');
      visited.add(parent);
      if (visited.size > 20) throw new Error('A block is nested too deeply.');
      parent = entry.parent;
    }
  }
  const blocks = new Map([...seen].map(([id, block]) => [id, newBlock(block.kind, page.id)]));
  const next = { ...page, title, description, ...(Array.isArray(learningObjectives) && { learningObjectives }),
    updatedAt: Date.now(), blocks: [...seen.values()].map(item => {
    const block = blocks.get(item.id)!;
    const fields: Record<string, string> = { ...block.fields, ...(item.kind === 'rich-text' && { title: '' }), ...item.fields };
    if (item.kind === 'flashcard' && !Object.hasOwn(item.fields, 'cards') && Object.hasOwn(item.fields, 'body')) delete fields.cards;
    return { ...block, parentId: item.parent === null ? page.id : blocks.get(item.parent)!.id, fields };
  }) };
  if (bytes(JSON.stringify(next)) > maxSize) throw new Error('The imported page exceeds the storage limit.');
  return next;
}
