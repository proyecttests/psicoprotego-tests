/**
 * @file types/test.ts
 * @description Definiciones de tipos TypeScript compartidos para el framework
 * de tests psicológicos. Todos los componentes del framework usan estos tipos.
 */

// ── Preguntas ───────────────────────────────────────────────────────────────

/** Tipos de pregunta soportados por el framework */
export type QuestionType = 'likert' | 'boolean' | 'text' | 'multipleChoice'

/** Opción individual para preguntas de selección múltiple o booleanas */
export interface QuestionOption {
  value: string
  label: string
}

/**
 * Opción de respuesta de una escala Likert: texto literal del instrumento validado
 * y puntos que suma. Cada test define las suyas (no hay etiquetas comunes).
 */
export interface ResponseOption {
  value: number
  label: string
}

/** Condición para mostrar una pregunta de forma condicional */
export interface ShowIfCondition {
  /** ID de la pregunta que activa esta condición */
  questionId: string
  /** Valor que debe tener la pregunta para mostrar esta */
  value?: string | number | boolean
  /** Alternativa a `value`: se muestra salvo que la respuesta sea uno de estos valores (sin responder → se muestra) */
  notIn?: Array<string | number | boolean>
  /** Alternativa a `value`: se muestra si la respuesta es un número igual o mayor (DES-II comentada: ≥ 30 %) */
  minValue?: number
}

/** Reglas de validación para preguntas de texto */
export interface ValidationRules {
  required?: boolean
  minLength?: number
  maxLength?: number
  pattern?: string
}

/**
 * Definición completa de una pregunta del test.
 * Dependiendo del `type`, algunos campos son relevantes u opcionales.
 */
export interface Question {
  /** Identificador único (ej: "q1", "gad7_1") */
  id: string
  /** Tipo de input que renderiza el framework */
  type: QuestionType
  /** Texto de la pregunta que ve el usuario */
  text: string
  /** Enunciado propio de esta pregunta; si falta se usa el del test. Cadena vacía = sin enunciado */
  instructions?: string
  /** Cómo puntúa (si falta: likert suma directa; isRedFlag no suma). `none` = no puntúa */
  scoring?: {
    method: 'direct' | 'reverse' | 'redFlag' | 'text_analysis' | 'none'
    redFlagSeverity?: 'high' | 'critical'
    keywords?: string[]
  }

  // ── Likert ────────────────────────────────────────────────────────────────
  /** Rango numérico de la escala (por defecto 0–3) */
  scale?: { min: number; max: number; step?: number }
  /** Opciones propias de esta pregunta; si falta, se usan las del test (`responseOptions`) */
  responseOptions?: ResponseOption[]

  // ── Boolean ───────────────────────────────────────────────────────────────
  /** Textos personalizados para los botones Sí/No */
  booleanOptions?: { yes: string; no: string }

  // ── Text ──────────────────────────────────────────────────────────────────
  placeholder?: string
  maxLength?: number
  validation?: ValidationRules

  // ── MultipleChoice ────────────────────────────────────────────────────────
  /** Opciones de selección */
  options?: QuestionOption[]

  // ── Lógica condicional ────────────────────────────────────────────────────
  /** Si se define, solo muestra esta pregunta cuando se cumple la condición */
  showIf?: ShowIfCondition

  // ── Red flags ─────────────────────────────────────────────────────────────
  /** Marca esta pregunta como posible indicador de crisis */
  isRedFlag?: boolean
  /** Valores específicos que disparan una alerta de crisis */
  redFlagValues?: Array<string | number | boolean>
}

// ── Puntuación ──────────────────────────────────────────────────────────────

/** Regla de puntuación que mapea un rango de score a una categoría */
export interface ScoringRule {
  /** null en tests que clasifican por algoritmo y no por puntuación (ITQ) */
  min: number | null
  /** null significa "sin límite superior" */
  max: number | null
  /** Etiqueta de la categoría (ej: "Ansiedad leve") */
  category: string
  /** Color Tailwind para mostrar la categoría (ej: "green", "yellow", "red") */
  color: 'green' | 'yellow' | 'orange' | 'red'
  /** Clave para buscar el mensaje en `results.normal` de {lang}.json */
  messageKey: string
}

// ── Triggers de seguimiento ──────────────────────────────────────────────────

/** Disparador que activa una pregunta de seguimiento */
export interface FollowUpTrigger {
  /** ID de la pregunta que puede disparar el seguimiento */
  questionId: string
  /** Valor que activa el trigger */
  value: string | number | boolean
  /** Mensaje o ID de pregunta de seguimiento */
  followUpMessage: string
}

// ── Estructura del test ──────────────────────────────────────────────────────

/**
 * Definición completa de un test psicológico.
 * Se carga desde /data/tests/{testId}/metadata.json y {lang}.json.
 */
export interface TestDefinition {
  /** Identificador único del test (ej: "gad7") */
  id: string
  /** Nombre completo para mostrar */
  name: string
  /** Versión del test */
  version: string
  /** Código de idioma (ej: "es", "en") */
  lang: string
  /** Descripción corta del test */
  description?: string
  /** Número total de preguntas visibles por defecto */
  questions: Question[]
  /** Reglas para calcular e interpretar el score */
  scoring: ScoringRule[]
  /** Triggers opcionales para preguntas de seguimiento */
  followUpTriggers?: FollowUpTrigger[]
  /** Texto del disclaimer antes del test */
  disclaimerBefore?: string
  /** Instrucciones originales del instrumento validado. Se muestran encima de cada pregunta. */
  instructions?: string
  /** Opciones de respuesta Likert del instrumento, comunes a todas sus preguntas */
  responseOptions?: ResponseOption[]
  /** Si el test mide crisis y con qué criterios (sin este campo, nunca da crisis) */
  crisisCriteria?: CrisisCriteria
  /** Cómo se pintan las escalas de más de 5 opciones: rejilla (por defecto) o barra deslizante */
  likertDisplay?: 'grid' | 'slider'
  /** Subescalas para `scoreSubscaleMeans` (SCS) */
  subscales?: Subscale[]
}

/** Subescala de un test que puntúa por medias (`scoreSubscaleMeans`) */
export interface Subscale {
  key: string
  label: string
  /** IDs de las preguntas que la forman */
  items: string[]
  /** Cuenta invertida en el total (componentes negativos de la SCS) */
  reverseInTotal?: boolean
  /** Las subescalas del mismo grupo van en la misma línea del resultado */
  group?: number
}

/**
 * Criterios de crisis de un test. Que el campo exista indica que el test mide crisis;
 * entonces hay crisis si se cumple cualquiera de estos:
 * - un ítem crítico: pregunta con `isRedFlag` (severidad 'critical') y respuesta en `redFlagValues`;
 * - la categoría del score está en `categories` (claves `messageKey` de `scoring`).
 * Decisión clínica de Emmanuel: no se cambia sin su instrucción.
 */
export interface CrisisCriteria {
  categories?: string[]
}

// ── Mensajes de resultado ────────────────────────────────────────────────────

/** Mensaje estándar de resultado (tipo NORMAL) */
export interface NormalMessage {
  title: string
  body: string
  recommendation: string
}

/** Teléfono de crisis */
export interface CrisisPhone {
  label: string
  number: string
}

/** Recurso de apoyo */
export interface CrisisResource {
  label: string
  url?: string
}

/**
 * Mensaje de crisis (tipo CRISIS). `title` es el aviso; `body` describe el ítem crítico
 * y solo se muestra si la crisis la disparó un ítem, no la puntuación.
 */
export interface CrisisMessage {
  title: string
  body: string
  /** Obsoleto: los teléfonos salen de src/config/crisisPhones.ts */
  phones?: CrisisPhone[]
  /** Obsoleto: no se renderiza */
  resources?: CrisisResource[]
}

/** Mapa de mensajes por clave */
export interface MessagesMap {
  [testId: string]: {
    [lang: string]: {
      normal: { [messageKey: string]: NormalMessage }
      crisis: CrisisMessage
    }
  }
}

// ── Estado del test ──────────────────────────────────────────────────────────

/** Estado del componente TestContainer */
export type TestState = 'loading' | 'answering' | 'calculating' | 'sharing' | 'result' | 'erased' | 'error'

/** Respuestas del usuario: mapa de questionId → valor */
export type AnswersMap = Record<string, string | number | boolean>

/** Resultado calculado tras completar el test */
export interface TestResult {
  /** Puntuación total (también en crisis) */
  score: number | null
  type: 'NORMAL' | 'CRISIS'
  category?: string
  color?: ScoringRule['color']
  message: NormalMessage | CrisisMessage
}

// ── Metadata del test ────────────────────────────────────────────────────────

export interface TestMetadataTranslation {
  validated: boolean
  reference?: string
  note?: string
}

export interface MedicalCondition {
  icd10: string
  name: string
  schemaOrgUrl: string
}

export interface ValidationReference {
  id?: number
  doi: string
  authors: string
  year: number
  journal: string
  volume?: string
  issue?: string
  pages?: string
  title: string
  url?: string
}

export interface TestValidation {
  isValidated: boolean
  references: ValidationReference[]
  spanishValidation?: {
    available: boolean
    note: string
  }
}

export interface TestAuthorship {
  author: string
  reviewedBy: string
}

export interface Author {
  id: string
  name: string
  role: string
  collegeNumber: string
  college: string
  education: string
  profileUrl: string
  photo: string
  specialties: string[]
  bio: string
}

export interface AuthorsRegistry {
  [authorId: string]: Author
}

export interface TestContentSection {
  heading: string
  body: string
}

export interface TestContent {
  status: 'draft-pending-clinical-review' | 'clinically-approved'
  lastEditedBy: string | null
  clinicallyApprovedBy: string | null
  clinicallyApprovedAt: string | null
  hero: {
    title: string
    subtitle: string
    clinicalContext?: string
    badges: string[]
  }
  whatItMeasures: TestContentSection
  whoIsItFor: TestContentSection & {
    indications: string[]
    limitations: string[]
  }
  howItWorks: TestContentSection & {
    steps: string[]
  }
  validation: TestContentSection & {
    references?: ValidationReference[]
  }
  interpretation: TestContentSection
  faq: { q: string; a: string }[]
  privacy: TestContentSection
}

export interface TestMetadata {
  id: string
  availableLangs: string[]
  category: 'psychometric' | 'screening'
  condition: string
  slug: string
  tags: string[]
  originalInstrument: string
  use: string[]
  measures: string[]
  validated: boolean
  medicalCondition: MedicalCondition
  validation: TestValidation
  authorship: TestAuthorship
  validationDetails: {
    original: {
      lang: string
      reference: string
      journal: string
      doi: string
      sample: string
      sensitivity: string
      specificity: string
    }
    translations: Record<string, TestMetadataTranslation>
  }
  ageRange: { min: number; max: number | null }
  selfAdministrable: boolean
  timeToComplete: string
  itemCount: number
  itemType: string
  scoringRange: { min: number; max: number }
  cutoffs: Record<string, [number, number]>
  copyright: string
  /** Aviso de copyright que el instrumento pide reproducir (sale en la ficha técnica y en el PDF) */
  copyrightNotice?: string
  /** Texto en lugar de los puntos de corte cuando el test clasifica por algoritmo (ITQ) */
  cutoffsNote?: string
}

// ── Landing page del test ─────────────────────────────────────────────────────

export interface TestLandingFaq {
  q: string
  a: string
}

export interface TestLanding {
  hook: string
  description: string
  whatItMeasures: string
  whoIsItFor: string
  howItWorks: string[]
  faq: TestLandingFaq[]
}

// ── Archivo de idioma completo ────────────────────────────────────────────────

export interface TestLangFile {
  id: string
  lang: string
  name: string
  version: string
  scoringFunction: string
  disclaimerBefore?: string
  /** Instrucciones originales del instrumento. Se muestran encima de cada pregunta. */
  instructions?: string
  /** Opciones de respuesta Likert del instrumento, comunes a todas sus preguntas */
  responseOptions?: ResponseOption[]
  landing: TestLanding
  questions: Question[]
  scoring: ScoringRule[]
  /** Si el test mide crisis y con qué criterios (sin este campo, nunca da crisis) */
  crisisCriteria?: CrisisCriteria
  /** Tests con ejemplos escritos (DES-II comentada): indicación del recuadro del PDF en blanco */
  examplesHint?: string
  /** Cómo se pintan las escalas de más de 5 opciones: rejilla (por defecto) o barra deslizante */
  likertDisplay?: 'grid' | 'slider'
  /** Subescalas para `scoreSubscaleMeans` (SCS) */
  subscales?: Subscale[]
  results: {
    normal: Record<string, NormalMessage>
    crisis: CrisisMessage
  }
}
