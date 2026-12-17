export type AnswerType = 'INTEGER' | 'DECIMAL' | 'STRING';
export type ValidationOutcome = 'CORRECT' | 'WRONG' | 'INVALID_FORMAT';

export interface AnswerSpec {
  answerType: AnswerType;
  decimalPrecision?: number | null;
  caseSensitive: boolean;
  acceptedAnswers: string[];
}

export interface ValidationResult {
  outcome: ValidationOutcome;
  normalizedInput: string;
  reason?: string;
}

const INTEGER_REGEX = /^[+-]?\d+$/;
const DECIMAL_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/**
 * Normalizes and validates a team's answer against Rulebook Section 9.1-9.5:
 * - Leading and trailing spaces are ignored.
 * - Text answers are case-insensitive unless caseSensitive is true.
 * - Decimal answers must match the required precision if specified.
 * - Invalid formats are rejected without penalty (INVALID_FORMAT).
 */
export function evaluateAnswer(rawInput: string, spec: AnswerSpec): ValidationResult {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return {
      outcome: 'INVALID_FORMAT',
      normalizedInput: '',
      reason: 'Answer cannot be empty.',
    };
  }

  if (spec.answerType === 'INTEGER') {
    if (!INTEGER_REGEX.test(trimmed)) {
      return {
        outcome: 'INVALID_FORMAT',
        normalizedInput: trimmed,
        reason: 'Expected an integer value.',
      };
    }
    // Canonicalize "-0" or "+42" or "0042" via BigInt so arbitrarily large integers compare cleanly
    const canonical = BigInt(trimmed).toString();
    const isMatch = spec.acceptedAnswers.some((ans) => {
      const cleanAns = ans.trim();
      return INTEGER_REGEX.test(cleanAns) && BigInt(cleanAns).toString() === canonical;
    });
    return {
      outcome: isMatch ? 'CORRECT' : 'WRONG',
      normalizedInput: canonical,
    };
  }

  if (spec.answerType === 'DECIMAL') {
    if (!DECIMAL_REGEX.test(trimmed)) {
      return {
        outcome: 'INVALID_FORMAT',
        normalizedInput: trimmed,
        reason: 'Expected a decimal number.',
      };
    }

    if (spec.decimalPrecision !== undefined && spec.decimalPrecision !== null) {
      const parts = trimmed.split('.');
      const actualDecimals = parts.length === 2 ? parts[1].length : 0;
      if (spec.decimalPrecision > 0 && actualDecimals !== spec.decimalPrecision) {
        return {
          outcome: 'INVALID_FORMAT',
          normalizedInput: trimmed,
          reason: `Expected exactly ${spec.decimalPrecision} decimal place(s).`,
        };
      }
      if (spec.decimalPrecision === 0 && parts.length === 2) {
        return {
          outcome: 'INVALID_FORMAT',
          normalizedInput: trimmed,
          reason: 'Expected a number with 0 decimal places.',
        };
      }
    }

    const numericVal = Number(trimmed);
    const canonical =
      spec.decimalPrecision !== undefined && spec.decimalPrecision !== null
        ? numericVal.toFixed(spec.decimalPrecision)
        : numericVal.toString();

    const isMatch = spec.acceptedAnswers.some((ans) => {
      const cleanAns = ans.trim();
      if (!DECIMAL_REGEX.test(cleanAns)) return false;
      const ansVal = Number(cleanAns);
      if (spec.decimalPrecision !== undefined && spec.decimalPrecision !== null) {
        return ansVal.toFixed(spec.decimalPrecision) === canonical;
      }
      return Math.abs(ansVal - numericVal) < 1e-9;
    });

    return {
      outcome: isMatch ? 'CORRECT' : 'WRONG',
      normalizedInput: canonical,
    };
  }

  // STRING
  const normalized = spec.caseSensitive ? trimmed : trimmed.toLowerCase();
  const isMatch = spec.acceptedAnswers.some((ans) => {
    const cleanAns = ans.trim();
    return (spec.caseSensitive ? cleanAns : cleanAns.toLowerCase()) === normalized;
  });

  return {
    outcome: isMatch ? 'CORRECT' : 'WRONG',
    normalizedInput: normalized,
  };
}
