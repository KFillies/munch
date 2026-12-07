// Meal photo -> calorie and macro estimate, using Claude's vision.
// The API key is typed into Settings on each phone and never leaves that phone except to Anthropic.
// ponytail: key lives on the device; move the call behind a small server (e.g. a Supabase function) if the app is ever shared beyond you two.
import Anthropic from 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.12.0/+esm';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['meal_name', 'items', 'confidence', 'note'],
  properties: {
    meal_name: { type: 'string', description: 'Short friendly name for the whole meal, e.g. "Chicken stir-fry"' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'kcal', 'protein_g', 'carbs_g', 'fat_g'],
        properties: {
          name: { type: 'string' },
          portion: { type: 'string', description: 'Estimated amount, e.g. "1 cup (180 g)"' },
          kcal: { type: 'number' }, protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' },
        },
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    note: { type: 'string', description: 'One short sentence on what was hard to judge (hidden oil, portion size), or empty' },
  },
};

const PROMPT = `Estimate the nutrition of the meal in this photo for a personal food diary.
List each distinct food with your best estimate of the portion actually on the plate, using visual cues (plate size, cutlery, hands) for scale.
Include likely cooking oil, sauces and dressings as their own items when they are probably there.
If the photo is not food, return an empty items list and say so in note.`;

export async function estimateMeal({ apiKey, jpegBase64, hint }) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  let res;
  try {
    res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
          { type: 'text', text: hint ? `${PROMPT}\nThe person says: "${hint}"` : PROMPT },
        ],
      }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Your AI key was not accepted. Check it in Settings.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Too many photos at once. Wait a minute and try again.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error("Couldn't reach the AI. Check your internet and try again.");
    if (e instanceof Anthropic.APIError) throw new Error(`The AI couldn't read this photo (${e.status}). Enter it by hand instead.`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error("The AI couldn't estimate this photo. Enter it by hand instead.");
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(text);
}
