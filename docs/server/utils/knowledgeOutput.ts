import { z } from 'zod'
import { KNOWLEDGE_PRODUCT } from './knowledgeContract'

export const knowledgeOutput = {
  product: z.literal(KNOWLEDGE_PRODUCT),
  version: z.string(),
  sourceUrl: z.string().optional()
}
