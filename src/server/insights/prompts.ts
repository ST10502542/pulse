export const MAX_QUESTION_LENGTH = 500;

export const SUGGESTED_PROMPTS = [
  "Why did revenue decrease this month?",
  "Why did churn change last month?",
  "What is MRR this month?",
  "What are the top products in the last 3 months?",
  "Which countries performed best and worst last month?",
  "What is the revenue forecast?",
] as const;

export const HELP_MESSAGE =
  "I can answer questions about revenue, MRR, customers, churn, conversion, top products, countries and the revenue forecast. Try one of these:";
export const EMPTY_MESSAGE = "Load demo data or import a CSV to start asking questions.";
