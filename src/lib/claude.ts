import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

export async function rewriteText(
  text: string,
  promptChain: string[]
): Promise<string> {
  let current = text;
  for (const prompt of promptChain) {
    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: `${prompt}\n\n---\n\n${current}`,
        },
      ],
    });
    const block = response.content[0];
    current = block.type === "text" ? block.text : current;
  }
  return current;
}

export async function analyseFeedback(
  feedbackText: string,
  currentPrompts: string[]
): Promise<{
  recommendations: Array<{
    title: string;
    description: string;
    implementationPrompt: string;
  }>;
}> {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `You are analysing user feedback for a text rewriting tool. The current rewrite prompt chain is:

${currentPrompts.map((p, i) => `Step ${i + 1}: ${p}`).join("\n\n")}

Here is the user feedback to analyse:

${feedbackText}

Analyse the feedback for:
1. Common patterns and themes
2. Potential bugs or issues with the rewriter
3. Useful feature ideas

Return a JSON object with this exact structure (no markdown, just JSON):
{
  "recommendations": [
    {
      "title": "Short title",
      "description": "Detailed description of the finding and suggested change",
      "implementationPrompt": "A prompt that could be given to Claude to begin planning the implementation of this change"
    }
  ]
}

Provide 3-8 actionable recommendations.`,
      },
    ],
  });
  const block = response.content[0];
  const text = block.type === "text" ? block.text : "{}";
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    return { recommendations: [] };
  }
}

export async function generateTestInputs(
  count: number = 100,
  persona: string = ""
): Promise<
  Array<{ input_text: string; category: string }>
> {
  const personaBlock = persona.trim()
    ? `\n\nThe test inputs should reflect this persona/context:\n${persona.trim()}\n`
    : "";

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: Math.max(8192, count * 100),
    messages: [
      {
        role: "user",
        content: `Generate exactly ${count} diverse text inputs for testing a text rewriter. Each input should be a realistic piece of text that someone might want rewritten.${personaBlock}

Include a mix of these categories (roughly equal distribution):
- "email" - professional and casual emails
- "essay" - academic or persuasive writing
- "technical" - technical documentation or instructions
- "creative" - stories, descriptions, creative writing
- "business" - reports, proposals, memos
- "social" - social media posts, comments
- "casual" - everyday messages, notes
- "formal" - legal, official, government-style text

Vary the length from 1 sentence to 3 paragraphs. Include some with typos, awkward phrasing, or poor grammar.

Return ONLY a JSON array with this exact structure (no markdown, just JSON):
[{"input_text": "the text here", "category": "email"}, ...]`,
      },
    ],
  });
  const block = response.content[0];
  const text = block.type === "text" ? block.text : "[]";
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    return [];
  }
}

export async function applyImplementationPrompt(
  currentChain: string[],
  implementationPrompt: string
): Promise<string[]> {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `You are modifying a text rewriting prompt chain based on a recommendation. The current prompt chain is:

${currentChain.map((p, i) => `Step ${i + 1}: ${p}`).join("\n\n")}

Here is the recommendation to implement:

${implementationPrompt}

Modify the prompt chain to implement this recommendation. You may add, remove, reorder, or edit steps as needed. Output ONLY a JSON array of strings representing the new prompt chain steps (no markdown, just JSON):
["step 1 prompt text", "step 2 prompt text", ...]`,
      },
    ],
  });
  const block = response.content[0];
  const text = block.type === "text" ? block.text : "[]";
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    return currentChain;
  }
}

export async function mergeImplementationPrompts(
  prompts: Array<{ title: string; implementationPrompt: string }>
): Promise<string> {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `You are merging multiple improvement recommendations for a text rewriting prompt chain into a single, coherent implementation prompt.

Here are the individual recommendations to merge:

${prompts.map((p, i) => `--- Recommendation ${i + 1}: ${p.title} ---\n${p.implementationPrompt}`).join("\n\n")}

Create a single, unified implementation prompt that:
1. Incorporates ALL the changes from every recommendation above
2. Resolves any conflicts between recommendations (prefer the more specific instruction)
3. Is clear and actionable — it will be given to another AI to modify a prompt chain
4. Preserves the intent of each original recommendation

Output ONLY the merged implementation prompt text. No preamble, no explanation — just the prompt itself.`,
      },
    ],
  });
  const block = response.content[0];
  return block.type === "text" ? block.text : prompts.map((p) => p.implementationPrompt).join("\n\n");
}

export async function generateImprovementSummary(
  recommendations: Array<{ title: string; description: string }>,
  oldAvg: number,
  newAvg: number,
  comparisonDetails: Array<{ input_text: string; old_score: number; new_score: number }>
): Promise<string> {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2048,
    messages: [
      {
        role: "user",
        content: `You are summarising an automated improvement to a text rewriting tool. Write a clear, concise summary for the admin user.

The following recommendations were applied:
${recommendations.map((r, i) => `${i + 1}. ${r.title}: ${r.description}`).join("\n")}

Performance changed from average score ${oldAvg.toFixed(1)} to ${newAvg.toFixed(1)} (out of 100).

Score changes per test input:
${comparisonDetails.slice(0, 20).map((d) => `- "${d.input_text.slice(0, 60)}...": ${d.old_score} → ${d.new_score} (${d.new_score >= d.old_score ? "+" : ""}${(d.new_score - d.old_score).toFixed(1)})`).join("\n")}
${comparisonDetails.length > 20 ? `\n... and ${comparisonDetails.length - 20} more inputs` : ""}

Write a 2-4 paragraph summary that:
1. Describes what was improved and why
2. Highlights the most significant changes
3. Notes the overall performance improvement

Use plain language. No markdown headers.`,
      },
    ],
  });
  const block = response.content[0];
  return block.type === "text" ? block.text : "Improvement summary unavailable.";
}

export async function evaluateWithJudge(
  pairs: Array<{ input_text: string; output_text: string }>,
  promptChain: string[]
): Promise<
  Array<{ index: number; adherence_score: number; reasoning: string }>
> {
  const batchSize = 10;
  const results: Array<{
    index: number;
    adherence_score: number;
    reasoning: string;
  }> = [];

  for (let i = 0; i < pairs.length; i += batchSize) {
    const batch = pairs.slice(i, i + batchSize);
    const response = await client.messages.create({
      model: "claude-opus-4-20250514",
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: `You are an expert evaluator judging the quality of text rewrites.

The rewriting instructions were:
${promptChain.map((p, idx) => `Step ${idx + 1}: ${p}`).join("\n\n")}

Evaluate each input/output pair below. For each, give:
- An adherence score from 0-100 (how well the output follows the rewriting instructions)
- Brief reasoning

Here are the pairs to evaluate:
${batch.map((p, idx) => `--- Pair ${i + idx + 1} ---\nINPUT: ${p.input_text}\nOUTPUT: ${p.output_text}`).join("\n\n")}

Return ONLY a JSON array (no markdown):
[{"index": ${i}, "adherence_score": 85, "reasoning": "..."}, ...]

Use the correct global indices starting from ${i}.`,
        },
      ],
    });
    const block = response.content[0];
    const text = block.type === "text" ? block.text : "[]";
    try {
      const parsed = JSON.parse(text);
      results.push(...parsed);
    } catch {
      const match = text.match(/\[[\s\S]*\]/);
      if (match) {
        results.push(...JSON.parse(match[0]));
      }
    }
  }
  return results;
}
