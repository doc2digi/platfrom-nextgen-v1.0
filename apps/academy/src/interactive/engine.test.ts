import { describe, expect, it } from 'vitest';
import { dispatch, evaluate, gradeState, op, parseDefinition, ref, resolveState, type Definition } from './engine';

describe('Unified Learning Runtime foundation', () => {
  it('evaluates bounded expressions and rejects invalid definitions and operators', () => {
    const fixture = { version: 1 as const, title: 'Runtime fixture', description: '', variables: { temperature: .1, prob: [.97, .03] }, computed: {}, components: [] };
    parseDefinition(JSON.stringify(fixture));
    expect(Number(resolveState(fixture, fixture.variables)(op('at', ref('prob'), 0)))).toBeGreaterThan(.95);
    expect(Number(evaluate(op('cosine', [1, 0], [1, 1]), () => 0))).toBeCloseTo(Math.SQRT1_2);
    expect(evaluate(op('matmul', [[1, 2]], [[3], [4]]), () => 0)).toEqual([[11]]);
    expect(() => evaluate(op('constructor', 1), () => 0)).toThrow();
    expect(() => evaluate(op('div', 1, 0), () => 0)).toThrow();
    expect(() => parseDefinition(JSON.stringify({ ...fixture, computed: { a: ref('b'), b: ref('a') } }))).toThrow();
  });

  it('dispatches conditional actions and validates graded state', () => {
    const base: Definition = { version: 1, title: 'Test', description: '', variables: { x: 0, fixed: 2 }, computed: {}, components: [
      { id: 'input', type: 'slider', label: 'X', bind: 'x', props: { min: 0, max: 10, step: 1 } }, { id: 'go', type: 'button', label: 'Go', props: {} },
    ] };
    const rules: Definition = { ...base, rules: [{ source: 'go', event: 'click', condition: op('lt', ref('x'), 5), actions: [{ target: 'x', value: op('add', ref('x'), 1) }] }] };
    parseDefinition(JSON.stringify(rules));
    expect(dispatch(rules, base.variables, base.components[1], 'click').x).toBe(1);
    expect(dispatch(rules, { x: 5, fixed: 2 }, base.components[1], 'click').x).toBe(5);
    const graded: Definition = { ...base, task: { prompt: 'Set X to 5', hint: '', attempts: 3, graded: true, marks: 5, condition: op('eq', ref('x'), 5) } };
    parseDefinition(JSON.stringify(graded));
    expect(gradeState(graded, { x: 5, fixed: 2 })).toBe(5);
    expect(gradeState(graded, { x: 4, fixed: 2 })).toBe(0);
    for (const state of [{ x: 5, fixed: 3 }, { x: 100, fixed: 2 }, { x: 5.1, fixed: 2 }, { x: 5, fixed: 2, score: 5 }]) expect(() => gradeState(graded, state)).toThrow();
    expect(() => parseDefinition(JSON.stringify({ ...graded, rules: rules.rules }))).toThrow();
  });
});
