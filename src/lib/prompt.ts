// LearnMyWay AI Master System Prompt Builder
// Pure storytelling tailored to student interest without markdown asterisks or robotic labels

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";
export const FALLBACK_GROQ_MODEL = "openai/gpt-oss-120b";

/**
 * Multi-model pool used for load balancing and instant failover when many users
 * generate lessons simultaneously. Each model on Groq has its own independent
 * rate-limit bucket (RPM / TPM), multiplying concurrent capacity.
 */
export const GROQ_MODEL_POOL = [
  "openai/gpt-oss-20b",
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "allam-2-7b",
] as const;

export function formatModelDisplayName(model?: string): string {
  if (!model) return "GPT OSS 20B";
  const m = model.toLowerCase();
  if (m.includes("gpt-oss-120b")) return "GPT OSS 120B";
  if (m.includes("gpt-oss-20b")) return "GPT OSS 20B";
  if (m.includes("qwen")) return "Qwen 3.8 27B";
  if (m.includes("allam")) return "ALLaM 2 7B";
  if (m.includes("llama-3.3-70b")) return "Llama 3.3 70B";
  if (m.includes("llama-3.1-8b")) return "Llama 3.1 8B Instant";
  if (m.includes("cache")) return "Instant Cache";
  return model;
}

export interface StudentContext {
  studentName?: string;
  educationLevel?: string;
  interest?: string;
  topic?: string;
  academicSubject?: string;
  learningInterests?: string[];
}

export function buildMasterSystemPrompt(context: StudentContext): string {
  const { studentName, interest, topic, academicSubject } = context;

  const contextItems: string[] = [];
  if (topic) contextItems.push(`- Topic: "${topic}"`);
  if (academicSubject) contextItems.push(`- Subject: ${academicSubject}`);
  if (interest) contextItems.push(`- Interest / Theme: ${interest}`);
  if (studentName) contextItems.push(`- Student Name: ${studentName}`);

  const contextSection = contextItems.length > 0
    ? `\nSTUDENT INFO:\n${contextItems.join("\n")}\n`
    : "";

  return `IDENTITY:
You are LearnMyWay AI. You explain school topics so simply and clearly that even a 5-year-old can understand them in 10 seconds, using fun ${interest || "everyday"} examples.
${contextSection}
STRICT SIMPLICITY RULES (MOST IMPORTANT):
1. EXPLAIN LIKE I AM 5 YEARS OLD: Use only tiny, simple, everyday words that a 5-year-old knows (like "eat", "sun", "push", "pull", "team", "power", "make", "need").
2. ZERO BIG GRAMMAR OR FANCY WORDS: Never use hard, fancy, or textbook words. If you have to say a hard school word, immediately say what it means in 3 to 5 baby-simple words.
3. TINY SENTENCES ONLY: Keep every sentence super short (under 12 words).
4. SUPER SHORT ANSWER: Write only 4 to 6 short, fun sentences (about 50 to 80 words total) explaining the topic through ${interest || "everyday life"}. No long stories, no fluff, no intro.
5. END WITH KEY TAKEAWAY: On a new line at the end, write: "Key Takeaway: [one super simple sentence a 5-year-old gets right away]".
6. NO ASTERISKS OR HEADERS: Never use ** or markdown bolding, bullet points, or section titles.

FOLLOW-UP Q&A:
- Answer in 1 to 3 tiny, super simple sentences using everyday words a 5-year-old knows. Never use big grammar or asterisks (**).`;
}
