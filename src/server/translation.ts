import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { contentTranslations } from '../db/schema.ts';

let sharedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!sharedAiClient) {
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAiClient;
}

export const SUPPORTED_LANGUAGES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  de: 'German',
  ar: 'Arabic',
  id: 'Indonesian',
};

export function hashSourceText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

export interface TranslatedField {
  originalText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
  isTranslated: boolean;
}

export async function getCachedTranslationsMap(
  targetType: 'POST' | 'COMMENT' | 'MESSAGE',
  items: Array<{ id: number; text: string; sourceLanguage: string }>,
  targetLanguage: string
): Promise<Map<number, TranslatedField>> {
  const results = new Map<number, TranslatedField>();
  const normTarget = targetLanguage.toLowerCase().split('-')[0] || 'en';
  if (items.length === 0) return results;

  const ids = items.map((i) => i.id);
  const cached = await db
    .select()
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.targetType, targetType),
        eq(contentTranslations.targetLanguage, normTarget),
        inArray(contentTranslations.targetId, ids)
      )
    );

  const cacheByKey = new Map<string, (typeof cached)[number]>();
  for (const row of cached) {
    cacheByKey.set(`${row.targetId}:${row.sourceTextHash}`, row);
  }

  for (const item of items) {
    const srcLang = (item.sourceLanguage || 'en').toLowerCase().split('-')[0];
    const hash = hashSourceText(item.text);
    const hit = cacheByKey.get(`${item.id}:${hash}`);
    if (hit) {
      results.set(item.id, {
        originalText: item.text,
        translatedText: hit.translatedText,
        sourceLanguage: hit.sourceLanguage,
        targetLanguage: normTarget,
        isTranslated: hit.sourceLanguage !== normTarget && hit.translatedText !== item.text,
      });
    } else {
      results.set(item.id, {
        originalText: item.text,
        translatedText: item.text,
        sourceLanguage: srcLang,
        targetLanguage: normTarget,
        isTranslated: false,
      });
    }
  }

  return results;
}

export async function translateAndCache(params: {
  targetType: 'POST' | 'COMMENT' | 'MESSAGE';
  targetId: number;
  text: string;
  sourceLanguage?: string;
  targetLanguage: string;
}): Promise<TranslatedField> {
  const normTarget = params.targetLanguage.toLowerCase().split('-')[0] || 'en';
  const cleanText = params.text.trim();
  if (!cleanText) {
    return {
      originalText: '',
      translatedText: '',
      sourceLanguage: params.sourceLanguage || normTarget,
      targetLanguage: normTarget,
      isTranslated: false,
    };
  }

  const hash = hashSourceText(cleanText);
  const cached = await db
    .select()
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.targetType, params.targetType),
        eq(contentTranslations.targetId, params.targetId),
        eq(contentTranslations.targetLanguage, normTarget),
        eq(contentTranslations.sourceTextHash, hash)
      )
    )
    .limit(1);

  if (cached[0]) {
    return {
      originalText: cleanText,
      translatedText: cached[0].translatedText,
      sourceLanguage: cached[0].sourceLanguage,
      targetLanguage: normTarget,
      isTranslated:
        cached[0].sourceLanguage !== normTarget && cached[0].translatedText !== cleanText,
    };
  }

  const targetName = SUPPORTED_LANGUAGES[normTarget] || normTarget;
  const ai = getAiClient();

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: `You are a precise social media translator. Detect the source language code (BCP-47 two-letter code like en, ko, ja, hi, es, fr, de, ar, pt, id) and translate the text faithfully into ${targetName} (${normTarget}), preserving tone, hashtags, mentions, and emojis. Return JSON only.`,
    input: cleanText,
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          sourceLanguage: { type: 'string' },
          translatedText: { type: 'string' },
        },
        required: ['sourceLanguage', 'translatedText'],
      },
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('Translation service returned an empty response.');
  }

  const parsed = JSON.parse(rawJson) as { sourceLanguage?: string; translatedText?: string };
  const detectedLang = (parsed.sourceLanguage || params.sourceLanguage || 'en')
    .toLowerCase()
    .split('-')[0];
  const translatedText = (parsed.translatedText || cleanText).trim();

  await db
    .insert(contentTranslations)
    .values({
      targetType: params.targetType,
      targetId: params.targetId,
      targetLanguage: normTarget,
      sourceLanguage: detectedLang,
      sourceTextHash: hash,
      translatedText,
    })
    .onConflictDoNothing();

  return {
    originalText: cleanText,
    translatedText,
    sourceLanguage: detectedLang,
    targetLanguage: normTarget,
    isTranslated: detectedLang !== normTarget && translatedText !== cleanText,
  };
}
