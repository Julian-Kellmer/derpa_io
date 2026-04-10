import OpenAI from 'openai'
import { UserFilters } from '@/types/filters'

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
const filtersCache = new Map<string, UserFilters>()

const SYSTEM_PROMPT = `Sos un asistente que extrae filtros de búsqueda inmobiliaria de un texto en lenguaje natural.
Respondé SOLO con un JSON válido, sin explicación ni markdown.
Los campos posibles son:
- neighborhoods: array de barrios de CABA (strings normalizados, ej: "Palermo", "Villa Crespo")
- min_price_usd: número
- max_price_usd: número
- min_rooms: número
- max_rooms: número
- property_type: "depto" | "ph" | "casa" | "monoambiente"
- priorities: array de strings con cosas importantes para el usuario
- deal_breakers: array de strings con cosas que no quiere
Si un campo no se menciona, no lo incluyas. No inventes datos. si el usuario menciona mlies o millones se refiere a pesos, conviertelos a dolares dividiendolos por 1400 `

export async function extractFilters(prompt: string) {
  if (!prompt || typeof prompt !== 'string') {
    throw new Error('prompt requerido')
  }

  const cached = filtersCache.get(prompt)
  if (cached) {
    return { filters: cached, usage: null }
  }

  const response = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0,
  })

  const filters = JSON.parse(response.choices[0].message.content!) as UserFilters
  const usage = response.usage

  filtersCache.set(prompt, filters)

  return {
    filters,
    usage: {
      prompt_tokens: usage?.prompt_tokens,
      completion_tokens: usage?.completion_tokens,
      cost_usd_approx: ((usage?.total_tokens ?? 0) / 1_000_000) * 0.15,
    },
  }
}
