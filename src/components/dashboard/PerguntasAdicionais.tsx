// Seção "Perguntas adicionais" do dashboard por campanha: para cada pergunta
// cadastrada na campanha, agrega as respostas do período filtrado a partir do
// campo `respostas_adicionais` de cada survey_response.
// - Tipo nota (0–10): distribuição com o mesmo gráfico de faixas + média.
// - Tipo texto: lista das respostas, no mesmo tratamento dos comentários.
// Anonimato: rotuloContato devolve "Anônimo" e nunca expõe nome/e-mail.
// Respostas gravadas antes de a pergunta existir simplesmente não têm valor
// para ela — a agregação ignora a ausência sem quebrar.
import { useMemo } from 'react'
import { ListChecks, MessageCircle } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { GraficoDistribuicao } from '@/components/dashboard/GraficoDistribuicao'
import { calcularNps, rotuloContato } from '@/lib/nps/calculos'
import { fmtDataHora } from '@/lib/nps/exportacao'
import type { CampaignQuestion, SurveyResponse } from '@/types/nps'

interface ValorPergunta {
  valor: string | number
  criado: string
  rotulo: string
}

// Normaliza o enunciado para o casamento tolerante (perguntas são recriadas ao
// editar a campanha, então respostas antigas guardam o id de uma versão anterior).
function chaveEnunciado(texto: string): string {
  return texto.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function PerguntasAdicionais({
  perguntas,
  respostas,
}: {
  perguntas: CampaignQuestion[]
  respostas: SurveyResponse[] // já filtradas pelo período
}) {
  const agrupadas = useMemo(() => {
    // Enunciados repetidos não entram no casamento por texto (evita contagem dupla).
    const contagemEnunciados = new Map<string, number>()
    for (const q of perguntas) {
      const chave = chaveEnunciado(q.enunciado)
      contagemEnunciados.set(chave, (contagemEnunciados.get(chave) || 0) + 1)
    }

    return perguntas.map((q) => {
      const casarPorTexto = (contagemEnunciados.get(chaveEnunciado(q.enunciado)) || 0) === 1
      const valores: ValorPergunta[] = []

      for (const r of respostas) {
        const adicionais = Array.isArray(r.respostas_adicionais) ? r.respostas_adicionais : []
        for (const a of adicionais) {
          if (!a || typeof a !== 'object') continue
          const casa =
            a.question_id === q.id ||
            (casarPorTexto &&
              chaveEnunciado(String(a.enunciado || '')) === chaveEnunciado(q.enunciado))
          if (!casa) continue
          if (a.valor === undefined || a.valor === null || String(a.valor).trim() === '') continue
          valores.push({ valor: a.valor, criado: r.created, rotulo: rotuloContato(r) })
        }
      }

      return { pergunta: q, valores }
    })
  }, [perguntas, respostas])

  if (perguntas.length === 0) return null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pt-1">
        <ListChecks className="w-4 h-4 text-sky-600" />
        <h3 className="text-sm font-semibold text-slate-800">Perguntas adicionais</h3>
        <p className="text-xs text-slate-500">— respostas no período filtrado, por pergunta.</p>
      </div>

      {agrupadas.map(({ pergunta, valores }) => (
        <PerguntaCard key={pergunta.id} pergunta={pergunta} valores={valores} />
      ))}
    </div>
  )
}

function PerguntaCard({
  pergunta,
  valores,
}: {
  pergunta: CampaignQuestion
  valores: ValorPergunta[]
}) {
  const ehNota = pergunta.tipo === 'nota'

  const nota = useMemo(() => {
    if (!ehNota) return null
    const notas = valores
      .map((v) => Number(v.valor))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 10)
    return { dist: calcularNps(notas.map((nota) => ({ nota }))), media: calcularMedia(notas) }
  }, [ehNota, valores])

  return (
    <Card className="border-slate-200 shadow-sm bg-white">
      <CardHeader className="pb-0">
        <CardTitle>
          <h4 className="text-sm font-semibold text-slate-800 flex items-start gap-2">
            <MessageCircle className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
            <span>
              {pergunta.enunciado}
              <span className="ml-2 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {ehNota ? 'nota 0–10' : 'texto livre'}
              </span>
            </span>
          </h4>
        </CardTitle>
        <CardDescription className="text-xs text-slate-500">
          {valores.length === 0
            ? 'Sem respostas no período.'
            : ehNota && nota
              ? `${valores.length} resposta(s) · média ${nota.media}`
              : `${valores.length} resposta(s)`}
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-2">
        {valores.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Sem respostas no período selecionado.
          </p>
        ) : ehNota && nota ? (
          <GraficoDistribuicao counts={nota.dist.counts} />
        ) : (
          <ul role="list" className="divide-y divide-slate-100">
            {[...valores].reverse().map((v, i) => (
              <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-xs text-slate-700 whitespace-pre-wrap">“{String(v.valor)}”</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {fmtDataHora(v.criado)} ·{' '}
                  {v.rotulo === 'Anônimo' ? <span className="italic">Anônimo</span> : v.rotulo}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function calcularMedia(notas: number[]): string {
  if (notas.length === 0) return '—'
  const soma = notas.reduce((a, b) => a + b, 0)
  const media = soma / notas.length
  return media.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}
