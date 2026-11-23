/**
 * @file app/[lang]/test/[testId]/resultado/ResultadoClient.tsx
 * @description Muestra el resultado de un test compartido via URL.
 *
 * Decodifica el token #d=BASE64 (o ?d= en enlaces antiguos), reconstruye las respuestas, ejecuta el scoring
 * y renderiza un ResultCard en modo lectura (sin reset, sin re-share).
 * Desde el 2026-11-20 la app ya no crea estos enlaces (se comparte solo el test); la página sigue
 * para los que ya circulan, sin analítica (CookieBanner no carga GTM aquí) y con «Borrar».
 *
 * Preserva todas las respuestas individuales para análisis externo / PDF.
 */

'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { decodeAnswers, decodeAnswersWithKeys, moveLegacyTokenToHash, readShareToken } from '@/utils/shareEncoding'
import { getScoringFunction, getMaxScore } from '@/utils/scoringFunctions'
import type { TestLangFile } from '@/types/test'
import type { TestDefinitionForScoring } from '@/utils/scoringFunctions'
import ResultCard from '@/components/results/ResultCard'
import { eraseLocalData } from '@/utils/localData'

interface ResultadoClientProps {
  lang: string
  testId: string
}

const UI: Record<string, {
  loading: string
  errorTitle: string
  errorInvalidLink: string
  errorTestNotFound: string
  tryTest: string
  tryQuiz: string
  sharedBy: string
}> = {
  es: {
    loading:          'Cargando resultado…',
    errorTitle:       'No se pudo cargar el resultado',
    errorInvalidLink: 'El enlace no es válido o ha expirado.',
    errorTestNotFound:'No se encontró el test.',
    tryTest:          'Hacer el test',
    tryQuiz:          'Hacer el quiz',
    sharedBy:         'Resultado compartido',
  },
  en: {
    loading:          'Loading result…',
    errorTitle:       'Could not load result',
    errorInvalidLink: 'The link is invalid or has expired.',
    errorTestNotFound:'Test not found.',
    tryTest:          'Take the test',
    tryQuiz:          'Take the quiz',
    sharedBy:         'Shared result',
  },
  pt: {
    loading:          'Carregando resultado…',
    errorTitle:       'Não foi possível carregar o resultado',
    errorInvalidLink: 'O link é inválido ou expirou.',
    errorTestNotFound:'Teste não encontrado.',
    tryTest:          'Fazer o teste',
    tryQuiz:          'Fazer o quiz',
    sharedBy:         'Resultado compartilhado',
  },
}

export default function ResultadoClient({ lang, testId }: ResultadoClientProps) {
  const router       = useRouter()
  const ui           = UI[lang] ?? UI['es']

  type State = 'loading' | 'ready' | 'error'
  const [state,      setState]      = React.useState<State>('loading')
  const [errorMsg,   setErrorMsg]   = React.useState('')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [result,     setResult]     = React.useState<any>(null)
  const [testDef,    setTestDef]    = React.useState<TestLangFile | null>(null)
  const [maxScore,   setMaxScore]   = React.useState(0)
  const [testCategory, setTestCategory] = React.useState<string>('psychometric')

  React.useEffect(() => {
    const token = readShareToken()
    moveLegacyTokenToHash()
    if (!token) {
      setErrorMsg(ui.errorInvalidLink)
      setState('error')
      return
    }

    const load = async () => {
      try {
        const metaRes = await fetch(`/data/tests/${testId}/metadata.json`)
        if (!metaRes.ok) throw new Error(ui.errorTestNotFound)
        const meta = await metaRes.json() as { availableLangs: string[]; category?: string }

        const resolvedLang = meta.availableLangs.includes(lang) ? lang : 'es'
        if (meta.category) setTestCategory(meta.category)
        const langRes = await fetch(`/data/tests/${testId}/${resolvedLang}.json`)
        if (!langRes.ok) throw new Error(ui.errorTestNotFound)
        const langData = await langRes.json() as TestLangFile

        // Decode token after loading question IDs (supports both v1 and v2). El texto libre no
        // va en el enlace (shareableAnswers), así que sus preguntas no cuentan.
        const questionIds = langData.questions.filter((q) => q.type !== 'text').map((q) => q.id)
        const answers = decodeAnswersWithKeys(token, questionIds) ?? decodeAnswers(token)
        if (!answers) throw new Error(ui.errorInvalidLink)

        const testDefForScoring: TestDefinitionForScoring = {
          id:       langData.id,
          name:     langData.name,
          lang:     langData.lang,
          questions: langData.questions as import('@/utils/scoringFunctions').QuestionWithScoring[],
          scoring:  langData.scoring,
          crisisCriteria: langData.crisisCriteria,
          subscales: langData.subscales,
        }

        const messages = { [testId]: { [resolvedLang]: langData.results } }
        const scoringFn = getScoringFunction(langData.scoringFunction ?? 'scoreStandard')
        const scored    = scoringFn(testDefForScoring, answers, messages, resolvedLang)

        const max = getMaxScore(testDefForScoring.questions, langData.scoringFunction)

        setTestDef(langData)
        setResult(scored)
        setMaxScore(max)
        setState('ready')
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : ui.errorInvalidLink)
        setState('error')
      }
    }

    void load()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (state === 'loading') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-gray-500">
          <div
            className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200"
            style={{ borderTopColor: 'var(--color-primary)' }}
          />
          <p className="text-sm">{ui.loading}</p>
        </div>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <p className="text-lg font-semibold" style={{ color: 'var(--color-primary)' }}>
            {ui.errorTitle}
          </p>
          <p className="mt-2 text-sm text-gray-500">{errorMsg}</p>
          <button
            type="button"
            onClick={() => router.push(`/${lang}/test/${testId}`)}
            className="btn-primary mt-6"
          >
            {testCategory === 'quiz' ? ui.tryQuiz : ui.tryTest}
          </button>
        </div>
      </div>
    )
  }

  if (!result || !testDef) return null

  const mockTestData = {
    id:       testId,
    name:     testDef.name,
    lang,
    version:  testDef.version,
    questions: testDef.questions,
    scoring:  testDef.scoring,
  }

  return (
    <div className="flex flex-col">
      {/* Banner: shared result */}
      <div
        className="py-2 text-center text-xs font-medium"
        style={{ backgroundColor: 'var(--color-primary)', color: 'white' }}
      >
        {ui.sharedBy}
      </div>

      <div className="flex flex-1 items-start justify-center py-8 px-4">
        <ResultCard
          result={result}
          testData={mockTestData as Parameters<typeof ResultCard>[0]['testData']}
          onReset={() => router.push(`/${lang}/test/${testId}`)}
          onErase={() => {
            // Quita el token de la dirección y del historial y recarga la landing: no queda nada en memoria
            eraseLocalData()
            window.location.replace(`/${lang}/test/${testId}`)
          }}
          lang={lang}
          testId={testId}
          maxScore={maxScore}
          // No onShare — read-only mode
        />
      </div>
    </div>
  )
}
