/**
 * @file app/[lang]/condiciones/page.tsx
 * @description Condiciones de uso de Psicoprotego Tests.
 * Textos aprobados por Emmanuel (bloque D de la auditoría, 2026-11-04):
 * content-review/legal/textos-legales.borrador.md. Render: src/components/legal/LegalPage.tsx.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SUPPORTED_LANGS } from '@/config/brand'
import LegalPage, { type LegalContent } from '@/components/legal/LegalPage'
import { SITE_URL } from '@/config/site'

const LANGS = SUPPORTED_LANGS

const CONTENT: Record<string, LegalContent> = {
  es: {
    metaTitle:       "Condiciones de uso",
    metaDescription: "Condiciones de uso de Psicoprotego Tests: herramienta gratuita y sin publicidad, no es un diagnóstico, responsabilidad sobre descargas y enlaces, e instrumentos de uso libre.",
    heading:         "Condiciones de uso",
    updated:         "20 de noviembre de 2026",
    sections: [
      { title: "Qué es", body: "Psicoprotego Tests es una herramienta gratuita, sin publicidad y sin registro. La pueden usar libremente particulares y profesionales: por ejemplo, para responder un cuestionario y llevar el resultado a consulta, o para usar el PDF en blanco con sus pacientes." },
      { title: "No es un diagnóstico", body: "Los cuestionarios son herramientas de cribado orientativas. No son un diagnóstico clínico ni sustituyen la valoración de un profesional de la salud mental.\n\nEsta web no es un servicio de urgencias: si estás en peligro, llama al 112; si tienes pensamientos de suicidio, al 024 (Línea de atención a la conducta suicida). Más recursos en [Ayuda urgente](/es/ayuda-urgente)." },
      { title: "Lo que descargas, capturas o compartes", body: "Tus respuestas y tu resultado se calculan en tu navegador. Lo que hagas con ellos es responsabilidad tuya:\n\n- **PDF:** se genera en tu dispositivo. Si escribes tu nombre, solo se usa para el PDF.\n- **Capturas de pantalla:** quedan en tu dispositivo.\n- **Compartir el test:** comparte solo el enlace al test, sin tus respuestas ni tu resultado.\n- **Enlaces de resultado antiguos:** los que la web creaba hasta el 20 de noviembre de 2026 llevan tus respuestas codificadas, sin tu nombre ni datos que te identifiquen. Cualquier persona que tenga uno puede ver esas respuestas y ese resultado." },
      { title: "Instrumentos", body: "GAD-7, PHQ-9 y PHQ-15: desarrollados por los doctores Robert L. Spitzer, Janet B. W. Williams, Kurt Kroenke y colaboradores, con una subvención educativa de Pfizer Inc. No se requiere permiso para reproducirlos, traducirlos, mostrarlos o distribuirlos. Versión española del GAD-7 y el PHQ-9: «Spanish for Spain», [phqscreeners.com](https://www.phqscreeners.com/). Versión española del PHQ-15: Ros Montalbán S, Comas Vives A, Garcia-Garcia M. Actas Españolas de Psiquiatría, 2010; 38(6): 345-357.\n\nGDS-15: versión abreviada de la Escala de Depresión Geriátrica, de Javaid I. Sheikh y Jerome A. Yesavage (1986), a partir de la escala de Yesavage y colaboradores (1983). Es de dominio público ([web.stanford.edu/~yesavage](https://web.stanford.edu/~yesavage/GDS.html)). Versión española: Martínez de la Iglesia J, Onís Vilches MC, Dueñas Herrero R, Albert Colomer C, Aguado Taberné C, Luque Luque R. Medifam, 2002; 12(10): 620-630.\n\nSCS (Escala de Autocompasión): © Kristin D. Neff, que permite usarla para cualquier fin citando a Neff KD. Self and Identity, 2003; 2: 223-250 ([self-compassion.org](https://self-compassion.org/)). Versión española: Garcia-Campayo J, Navarro-Gil M, Andrés E, Montero-Marin J, López-Artal L, Demarzo MM. Health and Quality of Life Outcomes, 2014; 12: 4, licencia CC BY 2.0.\n\nUsamos solo instrumentos de uso libre o con permiso de uso. Si consideras que alguno no lo es, o que vulnera algún derecho, escríbenos a hola@psicoprotego.es y lo retiraremos de inmediato mientras lo revisamos." },
      { title: "Proyecto piloto", body: "La herramienta está en fase de pruebas: puede cambiar o contener errores." },
      { title: "Cambios", body: "Podemos actualizar estas condiciones. La versión vigente es la publicada en esta página." },
    ],
  },
}

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>
}): Promise<Metadata> {
  const { lang } = await params
  const c = CONTENT[lang] ?? CONTENT['es']
  return {
    title:       c.metaTitle,
    description: c.metaDescription,
    alternates: { canonical: `${SITE_URL}/${lang}/condiciones` },
  }
}

export default async function CondicionesPage({
  params,
}: {
  params: Promise<{ lang: string }>
}) {
  const { lang } = await params
  const c = CONTENT[lang]
  if (!c) notFound()

  return <LegalPage content={c} />
}
