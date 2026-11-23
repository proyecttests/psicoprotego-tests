/**
 * @file utils/scoringFunctions.ts
 * @description Sistema de scoring y detección de red flags para tests psicológicos.
 *
 * Arquitectura:
 *  - Cada test tiene su propia función de scoring (ej: scoreGAD7).
 *  - getScoringFunction() actúa como factory: recibe el nombre de la función
 *    y devuelve la implementación correcta.
 *  - Para añadir un nuevo test, basta con implementar su función y registrarla
 *    en el mapa SCORING_REGISTRY al final del archivo.
 *
 * Métodos de scoring soportados por pregunta:
 *  - 'direct'        → suma la respuesta tal cual (0, 1, 2, 3…)
 *  - 'reverse'       → invierte la escala antes de sumar (0→max, max→0)
 *  - 'redFlag'       → NO suma; detecta crisis si la respuesta está en redFlagValues
 *  - 'text_analysis' → NO suma; analiza texto buscando keywords de riesgo
 *  - 'none'          → ignorar completamente (solo contexto)
 *
 * Compatibilidad retroactiva:
 *  Si una pregunta tipo 'likert' no tiene scoring.method definido,
 *  se aplica 'direct' por defecto para mantener compatibilidad con el
 *  JSON actual de tests (que no tiene scoring.method por pregunta).
 */

import type { CrisisCriteria, Subscale } from '@/types/test'

// ── Tipos internos extendidos ─────────────────────────────────────────────────

/**
 * Método de scoring aplicable a una pregunta individual.
 */
export type ScoringMethod =
  | 'direct'
  | 'reverse'
  | 'redFlag'
  | 'text_analysis'
  | 'none'

/**
 * Configuración de scoring por pregunta (campo opcional en el JSON).
 * Si no está presente en una pregunta likert, se asume 'direct'.
 */
export interface QuestionScoringConfig {
  /** Cómo se procesa la respuesta */
  method: ScoringMethod
  /** Severidad si esta pregunta dispara un red flag */
  redFlagSeverity?: 'high' | 'critical'
  /** Palabras clave para method='text_analysis' */
  keywords?: string[]
}

/**
 * Pregunta con configuración de scoring opcional.
 * Extiende la interfaz base Question sin romper compatibilidad.
 */
export interface QuestionWithScoring {
  id: string
  type: string
  text: string
  scale?: { min: number; max: number; step?: number }
  isRedFlag?: boolean
  redFlagValues?: Array<string | number | boolean>
  /** Configuración de scoring enriquecida (opcional en JSON actual) */
  scoring?: QuestionScoringConfig
  // Cualquier otra propiedad de Question
  [key: string]: unknown
}

/**
 * Definición de test enriquecida con preguntas tipadas para scoring.
 */
export interface TestDefinitionForScoring {
  id: string
  name: string
  lang: string
  questions: QuestionWithScoring[]
  scoring: Array<{
    min: number | null
    max: number | null
    category: string
    color: string
    messageKey: string
    typeKey?: string
  }>
  /** Si el test mide crisis y con qué criterios (sin este campo, nunca da crisis) */
  crisisCriteria?: CrisisCriteria
  [key: string]: unknown
}

// ── Tipos de salida públicos ──────────────────────────────────────────────────

/**
 * Representa un indicador de riesgo detectado en una respuesta.
 */
export interface RedFlag {
  /** ID de la pregunta que disparó el red flag */
  questionId: string
  /** Texto de la pregunta (para mostrar en UI o logs) */
  text: string
  /** Gravedad del indicador */
  severity: 'high' | 'critical'
}

/**
 * Categoría de resultado del test (tramo de score).
 */
export interface ScoringCategory {
  min: number | null
  max: number | null
  /** Etiqueta de la categoría (ej: "Ansiedad Moderada") */
  label: string
  /** Color Tailwind para UI (ej: "orange") */
  color: string
  /** Clave para buscar el mensaje en `results.normal` de {lang}.json */
  messageKey: string
}

/**
 * Resultado completo del cálculo de scoring de un test.
 */
export interface ScoringResult {
  /** Puntuación numérica total (también en CRISIS: se muestra debajo del aviso) */
  score: number | null

  /** Categoría que corresponde al score (null si el score queda fuera de rango) */
  category: ScoringCategory | null

  /** Lista de red flags detectados (puede estar vacía) */
  redFlags: RedFlag[]

  /** Nivel de urgencia derivado de los red flags ('critical' siempre en CRISIS) */
  urgency: 'none' | 'high' | 'critical'

  /** Tipo de resultado: flujo normal o flujo de crisis */
  resultType: 'NORMAL' | 'CRISIS'

  /**
   * Mensaje resuelto desde `results` de {lang}.json (si se pasó el mapa).
   * Opcional porque scoreXxx puede usarse sin messages (solo scoring puro).
   * Para CRISIS es `results.crisis`: con `body` si lo disparó un ítem crítico, solo `title`
   * si lo disparó la puntuación. Para NORMAL incluye recommendation.
   */
  message?: {
    title: string
    body?: string
    recommendation?: string
    /** Avisos de interpretación que se cumplen (regla `results.notes` del JSON) */
    notes?: string[]
    action?: string
    // Campos de CRISIS
    phones?: Array<{ label: string; number: string }>
    resources?: Array<{ label: string; url?: string }>
  }
}

// ── Tipo de la función de scoring ─────────────────────────────────────────────

/**
 * Firma de cualquier función de scoring.
 * Todas las implementaciones (scoreGAD7, scorePHQ9, etc.) deben respetar esta firma.
 */
export type ScoringFunction = (
  testData: TestDefinitionForScoring,
  answers: Record<string, number | string | boolean>,
  messages?: Record<string, Record<string, unknown>>,
  lang?: string,
) => ScoringResult

/**
 * Regla de aviso de interpretación (`results.notes` en {lang}.json).
 * Se cumple si el score es ≥ minScore y todas las preguntas indicadas
 * tienen una respuesta numérica por debajo de `allBelow.value`.
 */
export interface ResultNoteRule {
  minScore?: number
  allBelow: { questions: string[]; value: number }
  text: string
}

// ── Helpers internos ──────────────────────────────────────────────────────────

/**
 * Devuelve los textos de las reglas de aviso que se cumplen.
 *
 * @param rules   - Reglas de `results.notes` (puede no haber)
 * @param score   - Puntuación total
 * @param answers - Mapa questionId → valor respondido
 * @returns Textos de los avisos aplicables (vacío si ninguno)
 */
function resolveNotes(
  rules: ResultNoteRule[] | undefined,
  score: number,
  answers: Record<string, number | string | boolean>,
): string[] {
  if (!rules?.length) return []
  return rules
    .filter((rule) =>
      score >= (rule.minScore ?? 0) &&
      rule.allBelow.questions.every((id) => {
        const answer = answers[id]
        return typeof answer === 'number' && answer < rule.allBelow.value
      }),
    )
    .map((rule) => rule.text)
}

/**
 * Determina el método de scoring efectivo para una pregunta.
 *
 * Prioridad:
 *  1. question.scoring.method (nuevo sistema enriquecido)
 *  2. question.isRedFlag === true → 'redFlag' (sistema legacy)
 *  3. question.type === 'likert' → 'direct' (retrocompatibilidad)
 *  4. question.type === 'text'   → 'text_analysis' si tiene keywords, sino 'none'
 *  5. 'none' para el resto
 *
 * @param question - Pregunta a evaluar
 * @returns Método de scoring resuelto
 */
function resolveMethod(question: QuestionWithScoring): ScoringMethod {
  // Sistema enriquecido (campo scoring.method en el JSON)
  if (question.scoring?.method) return question.scoring.method

  // Legacy: isRedFlag sin método explícito
  if (question.isRedFlag) return 'redFlag'

  // Fallback por tipo de pregunta
  if (question.type === 'likert') return 'direct'
  if (question.type === 'text' && question.scoring?.keywords?.length) return 'text_analysis'

  return 'none'
}

/**
 * Invierte una respuesta numérica dentro de la escala de la pregunta.
 *
 * Ej: scale 0–3, respuesta 1 → invertida 2 (max - answer + min)
 *
 * @param answer   - Valor respondido
 * @param question - Pregunta con scale definido
 * @returns Valor invertido, o el original si no hay scale
 */
function reverseScore(answer: number, question: QuestionWithScoring): number {
  const min = question.scale?.min ?? 0
  const max = question.scale?.max ?? 3
  return max - answer + min
}

/**
 * Analiza texto buscando palabras clave de riesgo.
 *
 * @param text     - Texto respondido por el usuario
 * @param keywords - Lista de palabras o frases a buscar
 * @returns true si alguna keyword aparece en el texto (insensible a mayúsculas)
 */
function containsRiskKeyword(text: string, keywords: string[]): boolean {
  const normalized = text.toLowerCase()
  return keywords.some((kw) => normalized.includes(kw.toLowerCase()))
}

/**
 * Calcula el nivel de urgencia a partir de una lista de red flags.
 *
 * Regla: si hay al menos un 'critical' → urgencia 'critical';
 *        si hay al menos un 'high'     → urgencia 'high';
 *        si no hay ninguno             → 'none'.
 *
 * @param redFlags - Lista de red flags detectados
 * @returns Nivel de urgencia máximo
 */
function resolveUrgency(redFlags: RedFlag[]): ScoringResult['urgency'] {
  if (redFlags.some((rf) => rf.severity === 'critical')) return 'critical'
  if (redFlags.some((rf) => rf.severity === 'high'))     return 'high'
  return 'none'
}

/**
 * Busca la categoría de scoring que corresponde a un score numérico.
 *
 * @param score      - Puntuación total
 * @param scoringRules - Array de reglas del test
 * @returns La categoría encontrada, o null si ninguna aplica
 */
function findCategory(
  score: number,
  scoringRules: TestDefinitionForScoring['scoring'],
): ScoringCategory | null {
  const rule = scoringRules.find(
    (r) => r.min !== null && score >= r.min && (r.max === null || score <= r.max),
  )
  if (!rule) return null

  return {
    min:        rule.min,
    max:        rule.max,
    label:      rule.category,   // el JSON usa 'category', aquí lo mapeamos a 'label'
    color:      rule.color,
    messageKey: rule.messageKey,
  }
}

// ── Implementaciones de scoring ───────────────────────────────────────────────

/**
 * Calcula el score del test GAD-7 (Trastorno de Ansiedad Generalizada).
 *
 * Algoritmo:
 *  1. Itera cada pregunta visible.
 *  2. Aplica el método de scoring correspondiente (direct, reverse, redFlag…).
 *  3. Acumula la puntuación de preguntas 'direct', 'reverse' y 'redFlag' tipo likert.
 *  4. Registra red flags de preguntas 'redFlag' y 'text_analysis'.
 *  5. Busca la categoría del score.
 *  6. Si el test declara `crisisCriteria` y hay red flag crítico (ítem crítico) o la
 *     categoría está en `crisisCriteria.categories` → resultType = 'CRISIS', con score.
 *  7. Si no hay crisis → mensaje normal de la categoría (opcional).
 *
 * @param testData - Definición del test cargada desde /data/tests/{testId}/
 * @param answers  - Mapa questionId → valor respondido
 * @param messages - (Opcional) Mapa de mensajes construido desde `results` de {lang}.json
 * @param lang     - (Opcional) Código de idioma, por defecto 'es'
 * @returns ScoringResult completo
 */
export function scoreGAD7(
  testData: TestDefinitionForScoring,
  answers: Record<string, number | string | boolean>,
  messages?: Record<string, Record<string, unknown>>,
  lang = 'es',
): ScoringResult {
  return scoreWith(testData, answers, messages, lang, (sum) => sum)
}

/**
 * Núcleo común: recorre las preguntas, suma y detecta red flags; `aggregate` convierte la suma
 * en la puntuación final (la suma tal cual o la media, según el test).
 */
function scoreWith(
  testData: TestDefinitionForScoring,
  answers: Record<string, number | string | boolean>,
  messages: Record<string, Record<string, unknown>> | undefined,
  lang: string,
  aggregate: (sum: number, scoredItems: number) => number,
): ScoringResult {
  let sum = 0
  const redFlags: RedFlag[] = []

  // ── Paso 1: iterar preguntas y acumular score / detectar red flags ─────────
  for (const question of testData.questions) {
    const answer  = answers[question.id]
    const method  = resolveMethod(question)

    switch (method) {
      // ── direct: suma la respuesta tal cual ──────────────────────────────
      case 'direct': {
        if (typeof answer === 'number') {
          sum += answer
        }
        break
      }

      // ── reverse: invierte la escala antes de sumar ──────────────────────
      case 'reverse': {
        if (typeof answer === 'number') {
          sum += reverseScore(answer, question)
        }
        break
      }

      // ── redFlag: detecta crisis; si es likert, también suma ─────────────
      // (el ítem 9 del PHQ-9 forma parte del total 0–27)
      case 'redFlag': {
        if (question.type === 'likert' && typeof answer === 'number') {
          sum += answer
        }
        const isTriggered =
          answer !== undefined &&
          question.redFlagValues !== undefined &&
          (question.redFlagValues as Array<string | number | boolean>).includes(answer)

        if (isTriggered) {
          const severity = question.scoring?.redFlagSeverity ?? 'critical'
          redFlags.push({
            questionId: question.id,
            text:       question.text,
            severity,
          })
        }
        break
      }

      // ── text_analysis: busca keywords en texto libre ─────────────────────
      case 'text_analysis': {
        if (typeof answer === 'string' && question.scoring?.keywords?.length) {
          const triggered = containsRiskKeyword(answer, question.scoring.keywords)
          if (triggered) {
            const severity = question.scoring.redFlagSeverity ?? 'high'
            redFlags.push({
              questionId: question.id,
              text:       question.text,
              severity,
            })
          }
        }
        break
      }

      // ── none: ignorar completamente ──────────────────────────────────────
      case 'none':
      default:
        break
    }
  }

  // ── Paso 2: puntuación final, urgencia y categoría ───────────────────────
  const totalScore = aggregate(sum, scoredQuestions(testData.questions).length)
  const urgency  = resolveUrgency(redFlags)
  const category = findCategory(totalScore, testData.scoring)

  // ── Paso 3: crisis (solo si el test declara que la mide) ──────────────────
  const criteria      = testData.crisisCriteria
  const crisisByItem  = !!criteria && urgency === 'critical'
  const crisisByScore = !!criteria && !!category &&
    (criteria.categories ?? []).includes(category.messageKey)

  if (crisisByItem || crisisByScore) {
    let crisisMessage: ScoringResult['message'] | undefined

    if (messages) {
      const testMsgs = messages[testData.id] as
        | Record<string, Record<string, unknown>>
        | undefined
      const crisis = testMsgs?.[lang]?.['crisis'] as { title: string; body: string } | undefined
      // Ítem crítico: el texto describe lo indicado. Solo puntuación: solo el aviso (título).
      if (crisis) crisisMessage = crisisByItem ? { title: crisis.title, body: crisis.body } : { title: crisis.title }
    }

    return {
      score:      totalScore,
      category,
      redFlags,
      urgency:    'critical',
      resultType: 'CRISIS',
      message:    crisisMessage,
    }
  }

  // ── Paso 4: sin categoría para el score ───────────────────────────────────
  if (!category) {
    // Score fuera de rango — devuelve resultado parcial sin categoría
    console.warn(
      `[scoreGAD7] No se encontró categoría para score ${totalScore}. ` +
      `Revisa las reglas de scoring en {lang}.json del test.`,
    )
    return {
      score:      totalScore,
      category:   null,
      redFlags,
      urgency,
      resultType: 'NORMAL',
    }
  }

  // ── Paso 5: resolver mensaje (opcional) ───────────────────────────────────
  let message: ScoringResult['message'] | undefined

  if (messages) {
    const testMessages = messages[testData.id] as
      | Record<string, Record<string, Record<string, unknown>>>
      | undefined

    const langMessages = testMessages?.[lang]
    const normalMsgs   = langMessages?.['normal'] as
      | Record<string, { title: string; body: string; recommendation: string }>
      | undefined

    const resolved = normalMsgs?.[category.messageKey]

    if (resolved) {
      const notes = resolveNotes(
        langMessages?.['notes'] as ResultNoteRule[] | undefined,
        totalScore,
        answers,
      )
      message = {
        title:          resolved.title,
        body:           resolved.body,
        recommendation: resolved.recommendation,
        ...(notes.length > 0 && { notes }),
      }
    } else {
      console.warn(
        `[scoreGAD7] Mensaje no encontrado para clave "${category.messageKey}" ` +
        `(test: ${testData.id}, lang: ${lang}).`,
      )
    }
  }

  // ── Resultado NORMAL ──────────────────────────────────────────────────────
  return {
    score:      totalScore,
    category,
    redFlags,
    urgency,
    resultType: 'NORMAL',
    message,
  }
}

// ── PHQ-9 Scoring ─────────────────────────────────────────────────────────────

/**
 * Calcula el score del PHQ-9 (Cuestionario de Salud del Paciente, depresión).
 *
 * Algoritmo idéntico al GAD-7: suma directa de respuestas Likert 0-3,
 * con detección de red flag en Q9 (pensamientos de autolesión).
 * Categorías: 0-4 minimal, 5-9 mild, 10-14 moderate, 15-19 moderately_severe, 20+ severe.
 *
 * Basado en: Kroenke, Spitzer & Williams (2001). J Gen Intern Med, 16(9), 606–613.
 */
export const scorePHQ9: ScoringFunction = scoreGAD7

/**
 * Función de scoring genérica para tests de suma directa + red flags.
 * Sirve para el 90% de tests psicométricos estándar.
 * Los tests nuevos pueden declarar "scoringFunction": "scoreStandard" en su JSON
 * sin necesidad de registrar ninguna función nueva.
 */
export const scoreStandard: ScoringFunction = scoreGAD7

/**
 * Media de los ítems en lugar de suma (DES-II: 28 ítems de 0 a 100 %, puntuación 0–100).
 * Se redondea hacia abajo a un decimal: así nunca sube por encima de un punto de corte entero
 * (29,96 se queda en 29,9, por debajo de 30).
 */
export const scoreMean: ScoringFunction = (testData, answers, messages, lang = 'es') =>
  scoreWith(testData, answers, messages, lang, (sum, n) => (n > 0 ? Math.floor((sum / n) * 10) / 10 : 0))


/**
 * ITQ (International Trauma Questionnaire, Cloitre et al., 2018): clasifica por el algoritmo de la
 * CIE-11, no por la suma. Un síntoma o deterioro cuenta si vale 2 o más («Moderadamente»).
 *  - TEPT: un ítem de cada par (q1/q2 reexperimentación, q3/q4 evitación, q5/q6 amenaza) y uno de
 *    deterioro (q7–q9).
 *  - Alteraciones en la autoorganización (AAO): un ítem de cada par (q10/q11, q12/q13, q14/q15) y
 *    uno de deterioro (q16–q18).
 *  - TEPT complejo = TEPT + AAO; TEPT = TEPT sin AAO; si no hay TEPT, ninguno.
 * `score` es null (no hay total); las puntuaciones dimensionales (0–24) van en `notes`.
 * Las claves de categoría (`messageKey` de `scoring`) son `none`, `ptsd` y `cptsd`.
 */
export const scoreITQ: ScoringFunction = (testData, answers, messages, lang = 'es') => {
  const v = (n: number) => (typeof answers[`q${n}`] === 'number' ? (answers[`q${n}`] as number) : 0)
  const any = (...ns: number[]) => ns.some((n) => v(n) >= 2)
  const sum = (...ns: number[]) => ns.reduce((acc, n) => acc + v(n), 0)
  const ptsd = any(1, 2) && any(3, 4) && any(5, 6) && any(7, 8, 9)
  const dso  = any(10, 11) && any(12, 13) && any(14, 15) && any(16, 17, 18)
  const key  = ptsd ? (dso ? 'cptsd' : 'ptsd') : 'none'
  const rule = testData.scoring.find((r) => r.messageKey === key)
  const category: ScoringCategory | null = rule
    ? { min: rule.min, max: rule.max, label: rule.category, color: rule.color, messageKey: rule.messageKey }
    : null
  const normal = (messages?.[testData.id] as Record<string, Record<string, unknown>> | undefined)?.[lang]?.['normal'] as
    | Record<string, { title: string; body: string; recommendation: string }>
    | undefined
  const resolved = normal?.[key]
  const notes = [
    `Síntomas de TEPT: ${sum(1, 2, 3, 4, 5, 6)} de 24. Alteraciones en la autoorganización: ${sum(10, 11, 12, 13, 14, 15)} de 24.`,
  ]
  return {
    score:      null,
    category,
    redFlags:   [],
    urgency:    'none',
    resultType: 'NORMAL',
    message:    resolved ? { ...resolved, notes } : undefined,
  }
}

/**
 * AUDIT con los cortes de la validación española (Rubio et al., 1998), decisión de Emmanuel
 * (2026-11-20): la zona II (consumo de riesgo) empieza en 8 en general, 6 en mujeres y 5 en
 * mayores de 60 años (con las dos cosas, 5). Zonas III y IV, las de la OMS.
 * q11 (sexo: 0 mujer, 1 hombre, 2 sin respuesta) y q12 (edad: 0 hasta 60, 1 más de 60, 2 sin
 * respuesta) no puntúan (`scoring.method: 'none'`). Textos de los avisos: `results.notesByCut`.
 */
export const scoreAUDIT: ScoringFunction = (testData, answers, messages, lang = 'es') => {
  const base = scoreWith(testData, answers, messages, lang, (sum) => sum)
  const score = base.score ?? 0
  const woman = answers.q11 === 0
  const over60 = answers.q12 === 1
  const cut = over60 ? 5 : woman ? 6 : 8
  const who = over60 ? 'mayores de 60 años' : 'mujeres'
  const langMsgs = (messages?.[testData.id] as Record<string, Record<string, unknown>> | undefined)?.[lang]
  const texts = langMsgs?.['notesByCut'] as { lowered: string; unknown: string } | undefined
  const unknown = (answers.q11 !== 0 && answers.q11 !== 1) || (answers.q12 !== 0 && answers.q12 !== 1)

  if (score >= cut && score < 8) {
    const rule = testData.scoring.find((r) => r.messageKey === 'zone2')
    const normal = langMsgs?.['normal'] as Record<string, { title: string; body: string; recommendation: string }> | undefined
    const resolved = normal?.['zone2']
    const note = texts?.lowered.replace('{who}', who).replace('{cut}', String(cut))
    return {
      ...base,
      category: rule
        ? { min: cut, max: rule.max, label: rule.category, color: rule.color, messageKey: rule.messageKey }
        : base.category,
      message: resolved ? { ...resolved, ...(note && { notes: [note] }) } : base.message,
    }
  }
  if (score >= 5 && score < 8 && unknown && texts && base.message) {
    return { ...base, message: { ...base.message, notes: [...(base.message.notes ?? []), texts.unknown] } }
  }
  return base
}

/**
 * Media por subescalas (SCS, Neff 2003): cada subescala es la media de sus ítems; el total es la
 * media de las subescalas, con las marcadas `reverseInTotal` invertidas (min + max − media).
 * Las medias se redondean a un decimal. Sin punto de corte: una sola categoría en `scoring`.
 * Las subescalas, sin invertir, van en `notes`, una línea por grupo.
 */
export const scoreSubscaleMeans: ScoringFunction = (testData, answers, messages, lang = 'es') => {
  const subscales = (testData.subscales as Subscale[] | undefined) ?? []
  const scaleOf = (id: string) => testData.questions.find((q) => q.id === id)?.scale ?? { min: 0, max: 3 }
  const round1 = (x: number) => Math.round(x * 10) / 10
  const means = subscales.map((s) => {
    const values = s.items.map((id) => answers[id]).filter((v): v is number => typeof v === 'number')
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null
  })
  const forTotal = subscales.flatMap((s, i) => {
    const m = means[i]
    if (m === null) return []
    const { min, max } = scaleOf(s.items[0])
    return [s.reverseInTotal ? min + max - m : m]
  })
  const score = forTotal.length > 0 ? round1(forTotal.reduce((a, b) => a + b, 0) / forTotal.length) : null
  const category = score === null ? null : findCategory(score, testData.scoring)
  const normal = (messages?.[testData.id] as Record<string, Record<string, unknown>> | undefined)?.[lang]?.['normal'] as
    | Record<string, { title: string; body: string; recommendation: string }>
    | undefined
  const resolved = category ? normal?.[category.messageKey] : undefined
  const groups = [...new Set(subscales.map((s) => s.group ?? 0))]
  const notes = groups.map((g) =>
    subscales
      .map((s, i) => ({ s, m: means[i] }))
      .filter(({ s, m }) => (s.group ?? 0) === g && m !== null)
      .map(({ s, m }) => `${s.label}: ${formatScore(round1(m as number))} de ${scaleOf(s.items[0]).max}`)
      .join(' · '),
  ).filter(Boolean)
  return {
    score,
    category,
    redFlags:   [],
    urgency:    'none',
    resultType: 'NORMAL',
    message:    resolved ? { ...resolved, notes } : undefined,
  }
}

// ── Registry de funciones de scoring ─────────────────────────────────────────

/**
 * Mapa de nombre → función de scoring.
 *
 * Para agregar un nuevo test con lógica estándar (suma directa + red flags):
 *   Declarar "scoringFunction": "scoreStandard" en el JSON — no hace falta tocar código.
 *
 * Para tests con lógica propia:
 *   1. Implementar la función siguiendo el contrato ScoringFunction.
 *   2. Registrarla aquí.
 */
const SCORING_REGISTRY: Record<string, ScoringFunction> = {
  scoreStandard,
  scoreGAD7,
  scorePHQ9,
  scoreMean,
  scoreITQ,
  scoreAUDIT,
  scoreSubscaleMeans,
  // scorePSS10: scorePSS10,  ← ejemplo para test con lógica especial
}

// ── Factory pública ───────────────────────────────────────────────────────────

/**
 * Puntuación máxima del instrumento: suma del máximo de cada pregunta Likert que puntúa.
 * Incluye las de red flag (el ítem 9 del PHQ-9 forma parte del rango 0–27) y excluye
 * las marcadas con `scoring.method: 'none'`.
 *
 * @param questions - Preguntas del test
 * @param scoringFunction - Con `scoreMean` y `scoreSubscaleMeans`, el máximo es el de un ítem (DES-II = 100)
 * @returns Máximo teórico (GAD-7 = 21, PHQ-9 = 27)
 */
export function getMaxScore(questions: QuestionWithScoring[], scoringFunction?: string): number {
  const scored = scoredQuestions(questions)
  if (scoringFunction === 'scoreMean' || scoringFunction === 'scoreSubscaleMeans') return Math.max(0, ...scored.map((q) => q.scale?.max ?? 3))
  return scored.reduce((sum, q) => sum + (q.scale?.max ?? 3), 0)
}

/** Preguntas Likert que puntúan (excluye `scoring.method: 'none'`) */
function scoredQuestions(questions: QuestionWithScoring[]): QuestionWithScoring[] {
  return questions.filter((q) => q.type === 'likert' && q.scoring?.method !== 'none')
}

/** Puntuación para mostrar: con coma decimal si la hay (medias como la DES-II) */
export function formatScore(score: number): string {
  return score.toLocaleString('es-ES', { maximumFractionDigits: 1 })
}

/**
 * Devuelve la función de scoring registrada bajo el nombre dado.
 *
 * @param functionName - Nombre registrado en SCORING_REGISTRY (ej: 'scoreGAD7')
 * @returns La función de scoring correspondiente
 * @throws Error si el nombre no está registrado
 *
 * @example
 * ```ts
 * const scoringFn = getScoringFunction('scoreGAD7')
 * const result    = scoringFn(testData, answers, messages, 'es')
 *
 * if (result.resultType === 'CRISIS') {
 *   // mostrar pantalla de crisis
 * } else {
 *   // mostrar resultado normal con result.score y result.category
 * }
 * ```
 */
export function getScoringFunction(functionName: string): ScoringFunction {
  const fn = SCORING_REGISTRY[functionName]

  if (!fn) {
    const available = Object.keys(SCORING_REGISTRY).join(', ')
    throw new Error(
      `[getScoringFunction] Función de scoring "${functionName}" no registrada. ` +
      `Disponibles: ${available}`,
    )
  }

  return fn
}

/**
 * Devuelve la lista de nombres de funciones de scoring registradas.
 * Útil para validación o UI dinámica.
 *
 * @returns Array de nombres registrados
 */
export function getAvailableScoringFunctions(): string[] {
  return Object.keys(SCORING_REGISTRY)
}
