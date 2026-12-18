// Conversa com o servidor: leitura do painel, entrega da missão, arquivos e ações dos pais.
import { supabase } from '../api/supabase'
import { diasDeFerias, hojeSP, somarDias } from './regras'
import { comprimirImagem } from './comprimirImagem'
import { normalizarLeitura } from './foto'

const HISTORICO_DIAS = 70
const ESPERA_LEITURA_MS = 22000

function dadoOuErro(r) {
  if (r.error) throw r.error
  return r.data
}

export async function carregarPainel(familiaId, agora = new Date()) {
  const hoje = hojeSP(agora)
  const desde = somarDias(hoje, -HISTORICO_DIAS)
  const [familia, membros, grade, horarios, semAula, missoes, trocas, saldo, abatimentos] = await Promise.all([
    supabase.from('ms_familias').select('*').eq('id', familiaId).single(),
    supabase.from('ms_membros').select('user_id,papel,nome,tratamento,moldura,usuario').eq('familia_id', familiaId),
    supabase.from('ms_grade').select('dia_semana,ordem,materia,professor').eq('familia_id', familiaId),
    supabase.from('ms_horarios').select('dia_semana,libera,bonus_ate').eq('familia_id', familiaId),
    supabase.from('ms_dias_sem_aula').select('dia').eq('familia_id', familiaId).gte('dia', desde),
    supabase.from('ms_missoes').select('*').eq('familia_id', familiaId).gte('dia', desde).order('dia'),
    supabase.from('ms_trocas').select('*').eq('familia_id', familiaId).gte('semana_inicio', desde),
    supabase.rpc('ms_saldo_robux', { p_familia: familiaId }),
    supabase.from('ms_abatimentos').select('*').eq('familia_id', familiaId).order('feito_em', { ascending: false }).limit(10),
  ])
  const lista = dadoOuErro(missoes)
  const missaoHoje = lista.find((m) => m.dia === hoje) ?? null
  const tarefas = missaoHoje
    ? dadoOuErro(await supabase.from('ms_tarefas').select('*').eq('missao_id', missaoHoje.id).order('materia'))
    : []
  const fam = dadoOuErro(familia)
  // Modo férias: os dias de férias entram como dias sem aula, e o resto do app já sabe o que fazer com eles.
  const ferias = diasDeFerias(fam.ferias_desde, hoje)
  return {
    hoje,
    familia: fam,
    ferias: ferias.length > 0,
    membros: dadoOuErro(membros),
    grade: dadoOuErro(grade),
    horarios: dadoOuErro(horarios),
    semAula: [...new Set([...dadoOuErro(semAula).map((d) => d.dia), ...ferias])],
    missoes: lista,
    trocas: dadoOuErro(trocas),
    // Robux acumulam: tudo o que ganhou menos o que os pais já abateram.
    saldo: normalizarSaldo(saldo.error ? null : saldo.data),
    abatimentos: abatimentos.error ? [] : abatimentos.data,
    missaoHoje,
    tarefas,
  }
}

export function normalizarSaldo(dado) {
  const linha = Array.isArray(dado) ? dado[0] : dado
  return { ganho: Number(linha?.ganho ?? 0), abatido: Number(linha?.abatido ?? 0), saldo: Number(linha?.saldo ?? 0) }
}

export async function abaterRobux(familiaId, robux) {
  return normalizarSaldo(dadoOuErro(await supabase.rpc('ms_abater_robux', { p_familia: familiaId, p_robux: robux })))
}

export async function desfazerAbatimento(id) {
  return dadoOuErro(await supabase.rpc('ms_desfazer_abatimento', { p_id: id }))
}

export function mensagemAbatimento(e) {
  const msg = String(e?.message ?? e ?? '')
  if (msg === 'saldo_insuficiente') return 'O valor passa do saldo guardado.'
  if (msg === 'valor_invalido') return 'Digite quantos Robux abater.'
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return 'Sem conexão. Tente de novo.'
  return 'Não consegui abater. Tente de novo.'
}

export async function entregarMissao(corpo) {
  return dadoOuErro(await supabase.rpc('ms_entregar_missao', { p: corpo }))
}

export function mensagemEntrega(e) {
  const msg = String(e?.message ?? e ?? '')
  if (msg === 'cedo') return 'A missão ainda não liberou.'
  if (msg === 'sem_aula') return 'Hoje não tem missão.'
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return 'Sem conexão. Suas respostas estão guardadas.'
  return 'Não consegui entregar. Suas respostas estão guardadas.'
}

export async function enviarFoto(arquivo, familiaId, dia) {
  const pronta = await comprimirImagem(arquivo)
  const path = `${familiaId}/${dia}/foto.jpg`
  dadoOuErro(await supabase.storage.from('missao').upload(path, pronta, { upsert: true, contentType: pronta.type || 'image/jpeg' }))
  return path
}

// Nunca trava a missão: erro, demora ou foto ilegível devolvem { legivel: false }.
export async function lerAgenda(path, materias) {
  const espera = new Promise((resolver) => setTimeout(() => resolver(null), ESPERA_LEITURA_MS))
  const leitura = supabase.functions.invoke('ms-ler-agenda', { body: { path, materias } }).then((r) => (r.error ? null : r.data)).catch(() => null)
  return normalizarLeitura(await Promise.race([leitura, espera]), materias)
}

export async function enviarAudio(blob, ext, familiaId, dia) {
  const path = `${familiaId}/${dia}/audio.${ext}`
  dadoOuErro(await supabase.storage.from('missao').upload(path, blob, { upsert: true, contentType: blob.type || 'audio/webm' }))
  return path
}

// Sem transcrição o áudio continua valendo: os pais ouvem o original.
export async function transcrever(path) {
  try {
    const r = await supabase.functions.invoke('ms-transcrever', { body: { path } })
    return r.error ? '' : String(r.data?.texto ?? '')
  } catch {
    return ''
  }
}

export async function linkAssinado(path, segundos = 600) {
  const r = await supabase.storage.from('missao').createSignedUrl(path, segundos)
  return r.error ? null : r.data.signedUrl
}

// Avisa os pais na hora. Se falhar, o agendador do servidor manda em até 5 minutos.
export function avisarEntrega(familiaId) {
  supabase.functions.invoke('ms-avisos', { body: { motivo: 'entrega', familia: familiaId } }).catch(() => {})
}

// Quadros (filhos) que já entregaram a missão de hoje, entre os que a pessoa enxerga.
export async function entreguesHoje(agora = new Date()) {
  const r = await supabase.from('ms_missoes').select('familia_id').eq('dia', hojeSP(agora))
  return r.error ? [] : r.data.map((m) => m.familia_id)
}

export async function marcarTroca(segunda, familiaId) {
  return dadoOuErro(await supabase.rpc('ms_marcar_troca', { p_segunda: segunda, p_familia: familiaId }))
}

export async function conferirTarefa(id, valor) {
  return dadoOuErro(await supabase.rpc('ms_conferir_tarefa', { p_tarefa: id, p_valor: valor }))
}

export async function marcarSemAula(familiaId, dia) {
  return dadoOuErro(await supabase.from('ms_dias_sem_aula').upsert({ familia_id: familiaId, dia }))
}

export async function desmarcarSemAula(familiaId, dia) {
  return dadoOuErro(await supabase.from('ms_dias_sem_aula').delete().eq('familia_id', familiaId).eq('dia', dia))
}

// Modo férias: liga ou desliga o quadro do filho. Só os pais.
export async function definirFerias(familiaId, ligar) {
  return dadoOuErro(await supabase.rpc('ms_definir_ferias', { p_familia: familiaId, p_ligar: ligar }))
}

// App Android: quem chama o jogador é o alarme do celular. Sem isto, o aviso do navegador sairia em dobro.
export function apagarInscricoesDeAviso(userId) {
  supabase.from('ms_push_inscricoes').delete().eq('user_id', userId).then(() => {}, () => {})
}

export async function definirMoldura(n) {
  return dadoOuErro(await supabase.rpc('ms_definir_moldura', { p_moldura: n }))
}
