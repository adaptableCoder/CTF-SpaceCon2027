import { describe, expect, it } from 'vitest';
import { evaluateAnswer } from './validation';

describe('evaluateAnswer', () => {
  it('validates INTEGER answers and rejects non-integers as INVALID_FORMAT', () => {
    const spec = {
      answerType: 'INTEGER' as const,
      caseSensitive: false,
      acceptedAnswers: ['1000000007', '42'],
    };

    expect(evaluateAnswer('  42 ', spec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('+0042', spec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('1000000007', spec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('43', spec).outcome).toBe('WRONG');
    expect(evaluateAnswer('42.5', spec).outcome).toBe('INVALID_FORMAT');
    expect(evaluateAnswer('forty-two', spec).outcome).toBe('INVALID_FORMAT');
    expect(evaluateAnswer('   ', spec).outcome).toBe('INVALID_FORMAT');
  });

  it('validates DECIMAL answers with exact required precision', () => {
    const spec = {
      answerType: 'DECIMAL' as const,
      decimalPrecision: 2,
      caseSensitive: false,
      acceptedAnswers: ['3.14'],
    };

    expect(evaluateAnswer(' 3.14 ', spec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('2.71', spec).outcome).toBe('WRONG');
    expect(evaluateAnswer('3.1', spec).outcome).toBe('INVALID_FORMAT');
    expect(evaluateAnswer('3.140', spec).outcome).toBe('INVALID_FORMAT');
    expect(evaluateAnswer('abc', spec).outcome).toBe('INVALID_FORMAT');
  });

  it('validates STRING answers with case sensitivity options', () => {
    const insensitiveSpec = {
      answerType: 'STRING' as const,
      caseSensitive: false,
      acceptedAnswers: ['SPACECON', 'spacecon27'],
    };

    expect(evaluateAnswer('  spacecon ', insensitiveSpec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('SPACECON27', insensitiveSpec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('wrong', insensitiveSpec).outcome).toBe('WRONG');

    const sensitiveSpec = {
      answerType: 'STRING' as const,
      caseSensitive: true,
      acceptedAnswers: ['Flag_XYZ'],
    };

    expect(evaluateAnswer('Flag_XYZ', sensitiveSpec).outcome).toBe('CORRECT');
    expect(evaluateAnswer('flag_xyz', sensitiveSpec).outcome).toBe('WRONG');
  });
});
