import { useEffect, useState } from 'react'
import { PERGUNTAS } from '../jogador/missaoEstado'
import { abaterRobux, conferirTarefa, definirFerias, desfazerAbatimento, desmarcarSemAula, linkAssinado, marcarSemAula, mensagemAbatimento } from '../lib/dados'
import { dataExtenso, diaSemana } from '../lib/regras'
import { resumoDaSemana, resumoDoDia } from './dadosPais'

const hhmm = (t) => String(t).slice(0, 5)
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function Copiar({ texto }) {
  const [rotulo, setRotulo] = useState('Copiar mensagem')
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setRotulo('Copiada')
    } catch {
      setRotulo('Segure o texto para copiar')
    }
  }
  return <button type="button" className="btn btn-small" onClick={copiar}>{rotulo}</button>
}

function Arquivos({ missao, ele }) {
  const [foto, setFoto] = useState(null)
  const [audio, setAudio] = useState(null)
  const [cheia, setCheia] = useState(false)
  useEffect(() => {
    let vivo = true
    if (missao.foto_path) linkAssinado(missao.foto_path).then((u) => vivo && setFoto(u))
    if (missao.audio_path) linkAssinado(missao.audio_path).then((u) => vivo && setAudio(u))
    return () => { vivo = false }
  }, [missao.foto_path, missao.audio_path])
  if (!missao.foto_path && !missao.audio_path) return null
  return (
    <div className="cartao">
      {missao.foto_path && (
        <>
          <p className="lbl">Foto da agenda</p>
          {foto ? <img className="foto-mini" src={foto} alt="Foto da agenda, toque para ampliar" onClick={() => setCheia(true)} /> : <p className="meta">Carregando a foto...</p>}
        </>
      )}
      {missao.audio_path && (
        <>
          <p className="lbl">O que {ele} contou</p>
          {audio ? <audio controls src={audio} style={{ width: '100%' }} /> : <p className="meta">Carregando o áudio...</p>}
          {missao.transcricao ? <p className="quote">“{missao.transcricao}”</p> : <p className="meta">Sem transcrição. Ouça o áudio.</p>}
        </>
      )}
      {cheia && foto && (
        <div className="foto-cheia" role="dialog" aria-label="Foto da agenda ampliada" onClick={() => setCheia(false)}>
          <img src={foto} alt="Foto da agenda" />
        </div>
      )}
    </div>
  )
}

export function Hoje({ p, aoRapido }) {
  const [ocupado, setOcupado] = useState(false)
  const r = resumoDoDia({ missao: p.missao, tarefas: p.painel.tarefas, aulas: p.aulas, hora: p.hora, letivo: p.letivo, aluno: p.aluno })
  const nome = p.filho?.nome ?? 'Seu filho'
  const marcadoSemAula = p.painel.semAula.includes(p.hoje)

  const etiquetas = {
    aguardando: ['tag-idle', p.horario ? `Missão às ${hhmm(p.horario.libera)}` : 'Aguardando'],
    entregue: ['tag-ok', `Entregue às ${r.hora}`],
    parcial: ['tag-warn', `Entregue às ${r.hora}, falta a foto`],
    'sem-resposta': ['tag-warn', 'Sem resposta hoje'],
    'sem-aula': ['tag-idle', p.ferias ? 'Modo férias' : 'Sem aula hoje'],
  }
  const [classe, rotulo] = etiquetas[r.situacao]

  async function agir(acao) {
    setOcupado(true)
    try {
      await acao()
      await p.recarregar()
    } finally {
      setOcupado(false)
    }
  }

  const m = p.missao
  const respostas = m ? PERGUNTAS.filter((q) => m.respostas?.[q.id] === true) : []

  return (
    <>
      <div className="topo">
        <h2>{maiuscula(dataExtenso(p.hoje))}</h2>
        <span className={`tag ${classe}`}>{rotulo}</span>
      </div>

      {(r.situacao === 'aguardando' || r.situacao === 'sem-resposta') && (
        <>
          <div className="vazio">
            <p>{r.situacao === 'aguardando'
              ? `Quando ${p.aluno} entregar a missão, as tarefas aparecem aqui com as páginas, o prazo e o que a professora falou.`
              : `${maiuscula(p.aluno)} não entregou a missão hoje.`}</p>
          </div>
          <div className="bloco">
            <p className="lbl">Buscando na escola?</p>
            <p className="sub">{maiuscula(p.ele)} responde no seu celular, em um minuto.</p>
            <button type="button" className="btn" onClick={aoRapido}>{nome} está comigo</button>
          </div>
          <button type="button" className="btn btn-ghost btn-small" disabled={ocupado} onClick={() => agir(() => marcarSemAula(p.painel.familia.id, p.hoje))}>Hoje não tem aula</button>
        </>
      )}

      {r.situacao === 'sem-aula' && (
        <>
          <div className="vazio"><p>{p.ferias
            ? `${maiuscula(p.aluno)} está de férias. Sem missão e sem aviso até a volta às aulas. Os Robux guardados continuam na aba Semana.`
            : 'Hoje não tem missão.'}</p></div>
          {!p.ferias && marcadoSemAula && diaSemana(p.hoje) <= 5 && (
            <button type="button" className="btn btn-ghost btn-small" disabled={ocupado} onClick={() => agir(() => desmarcarSemAula(p.painel.familia.id, p.hoje))}>Desfazer: hoje tem aula</button>
          )}
        </>
      )}

      {m && (
        <>
          {m.nao_lembro && <p className="note">{maiuscula(p.aluno)} marcou “não lembro”. As mensagens para a professora estão prontas em cada tarefa.</p>}
          {!r.cartoes.length && <div className="vazio"><p>Sem tarefa hoje, segundo {p.aluno}.</p></div>}
          {r.cartoes.map((c) => (
            <article className="cartao" key={c.id}>
              <div className="cartao-topo">
                <div><b>{c.materia}</b>{c.professor && <small>{c.professor}</small>}</div>
                {c.selo === 'duvida'
                  ? <span className="tag tag-warn">Com dúvida</span>
                  : <span className="tag tag-ok">Completo</span>}
              </div>
              {c.paginas && <p><b>{c.paginas}.</b></p>}
              {c.texto && <p>{c.texto}</p>}
              {!c.paginas && !c.texto && <p>Tem tarefa, mas {p.ele} não lembrou a página.{c.fotoPendente ? ' Falta a foto da agenda.' : ''}</p>}
              {c.prazo && <p>Para {dataExtenso(c.prazo)}.</p>}
              {c.levar && <p className="meta">Levar: {c.levar}</p>}
              {c.fotoPendente && <p className="meta">Foto da agenda: pendente</p>}
              {c.recado && (
                <>
                  <p className="lbl">Mensagem pronta para a professora</p>
                  <p className="msg">{c.recado}</p>
                  <Copiar texto={c.recado} />
                </>
              )}
              <div className="linha">
                <button type="button" className={`btn btn-small ${c.conferencia === 'conferiu' ? '' : 'btn-ghost'}`} aria-pressed={c.conferencia === 'conferiu'} disabled={ocupado}
                  onClick={() => agir(() => conferirTarefa(c.id, c.conferencia === 'conferiu' ? null : 'conferiu'))}>Conferiu</button>
                <button type="button" className={`btn btn-small ${c.conferencia === 'faltou' ? '' : 'btn-ghost'}`} aria-pressed={c.conferencia === 'faltou'} disabled={ocupado}
                  onClick={() => agir(() => conferirTarefa(c.id, c.conferencia === 'faltou' ? null : 'faltou'))}>Faltou coisa</button>
              </div>
            </article>
          ))}
          {(respostas.length > 0 || m.texto_livre) && (
            <div className="cartao">
              <p className="lbl">A professora falou fora da agenda</p>
              {respostas.length > 0 && <div className="chips">{respostas.map((q) => <span className="chip" key={q.id}>{q.curto}</span>)}</div>}
              {m.texto_livre && <p className="quote">“{m.texto_livre}”</p>}
            </div>
          )}
          <Arquivos missao={m} ele={p.ele} />
          {r.cartoes.length > 0 && r.semTarefa.length > 0 && <p className="sub">Sem tarefa, segundo {p.ele}: {r.semTarefa.join(', ')}.</p>}
          <p className="note">Missão entregue. Pode liberar o jogo no controle de pais do celular {p.dele}.</p>
        </>
      )}
      <ModoFerias p={p} />
    </>
  )
}

// Liga e desliga o modo férias do filho. Em férias não tem missão, aviso nem chamada; o saldo de Robux fica como está.
function ModoFerias({ p }) {
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const ligar = !p.ferias
  const desde = p.painel.familia.ferias_desde

  async function mudar() {
    setOcupado(true)
    setErro('')
    try {
      await definirFerias(p.painel.familia.id, ligar)
      setConfirmando(false)
      await p.recarregar()
    } catch {
      setErro('Não consegui mudar. Tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  if (!confirmando) {
    return (
      <>
        {!ligar && desde && <p className="sub">Férias desde {dataExtenso(desde)}.</p>}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirmando(true)}>
          {ligar ? 'Começaram as férias' : 'Voltaram as aulas'}
        </button>
      </>
    )
  }
  return (
    <div className="cartao">
      <p>{ligar
        ? `Colocar ${p.aluno} em modo férias? As missões e os avisos param até você religar. Os Robux guardados continuam.`
        : `Religar as missões de ${p.aluno}? Os avisos voltam no próximo dia de aula.`}</p>
      <div className="linha">
        <button type="button" className="btn btn-small" disabled={ocupado} onClick={mudar}>Confirmar</button>
        <button type="button" className="btn btn-small btn-ghost" disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</button>
      </div>
      {erro && <p className="sub" role="alert">{erro}</p>}
    </div>
  )
}

const ATALHOS = [100, 200, 300, 500]
const diaMes = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` }

// Saldo guardado do filho e o abatimento do que foi usado (os pais compram os Robux fora do app).
function Guardados({ p, nome, semana }) {
  const saldo = p.saldo
  const [valor, setValor] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [desfazendo, setDesfazendo] = useState(null)
  const n = Number.parseInt(valor, 10) || 0
  const valido = n > 0 && n <= saldo
  const quem = (uid) => p.painel.membros.find((m) => m.user_id === uid)?.nome ?? 'Responsável'

  async function abater() {
    setOcupado(true)
    setErro('')
    try {
      await abaterRobux(p.painel.familia.id, n)
      setValor('')
      setConfirmando(false)
      await p.recarregar()
    } catch (e) {
      setErro(mensagemAbatimento(e))
    } finally {
      setOcupado(false)
    }
  }

  async function desfazer(id) {
    setOcupado(true)
    try {
      await desfazerAbatimento(id)
      setDesfazendo(null)
      await p.recarregar()
    } catch (e) {
      setErro(mensagemAbatimento(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="cartao">
      <div className="xp-top saldo"><span>Robux guardados de {nome}</span><b>{saldo}</b></div>
      <p className="sub">Nesta semana: +{semana}. Não zera na semana: o saldo vai juntando até vocês usarem.</p>
      {confirmando ? (
        <>
          <p>Abater <b>{n} Robux</b> de {nome}? Ficam {saldo - n} guardados.</p>
          <div className="linha">
            <button type="button" className="btn btn-small" disabled={ocupado} onClick={abater}>Confirmar</button>
            <button type="button" className="btn btn-small btn-ghost" disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</button>
          </div>
        </>
      ) : (
        <>
          <label className="lbl" htmlFor="abater">Comprou Robux? Quanto abater</label>
          <input id="abater" className="campo" type="number" inputMode="numeric" min="1" max={saldo} placeholder="Ex.: 500"
            value={valor} onChange={(e) => { setValor(e.target.value.replace(/\D/g, '')); setErro('') }} />
          <div className="chips">
            {ATALHOS.filter((v) => v < saldo).map((v) => (
              <button type="button" className="chip" key={v} onClick={() => setValor(String(v))}>{v}</button>
            ))}
            {saldo > 0 && <button type="button" className="chip" onClick={() => setValor(String(saldo))}>Tudo ({saldo})</button>}
          </div>
          {n > saldo && <p className="sub">O saldo é {saldo}.</p>}
          <button type="button" className="btn" disabled={!valido} onClick={() => setConfirmando(true)}>Abater</button>
        </>
      )}
      {erro && <p className="sub" role="alert">{erro}</p>}
      {p.painel.abatimentos.length > 0 && (
        <>
          <p className="lbl">Já abatido</p>
          {p.painel.abatimentos.map((a) => (
            <div className="abatido" key={a.id}>
              <span>{diaMes(a.feito_em)} · −{a.robux} · {quem(a.feito_por)}</span>
              {desfazendo === a.id ? (
                <span className="linha">
                  <button type="button" className="btn btn-small" disabled={ocupado} onClick={() => desfazer(a.id)}>Desfazer</button>
                  <button type="button" className="btn btn-small btn-ghost" disabled={ocupado} onClick={() => setDesfazendo(null)}>Não</button>
                </span>
              ) : (
                <button type="button" className="btn btn-small btn-ghost" onClick={() => setDesfazendo(a.id)}>Lançou errado?</button>
              )}
            </div>
          ))}
        </>
      )}
      <p className="sub">Vocês compram os Robux e abatem aqui. O app não compra nada.</p>
    </div>
  )
}

export function Semana({ p }) {
  const s = resumoDaSemana({ missoes: p.painel.missoes, semAula: p.painel.semAula, hoje: p.hoje, trocas: p.painel.trocas })
  const pct = Math.min(100, Math.round((s.robux / p.meta) * 100))
  const nome = p.filho?.nome ?? p.ele
  const classes = { ok: 'dia-ok', hoje: 'dia-hoje', perdido: 'dia-perdido', 'sem-aula': 'dia-sem-aula', futuro: '' }

  return (
    <>
      <h2>Semana de {nome}</h2>
      <Guardados p={p} nome={nome} semana={s.robux} />
      <div className="xp">
        <div className="xp-top"><span>Robux desta semana</span><b>{s.robux} / {p.meta}</b></div>
        <div className="meter" role="img" aria-label={`${s.robux} de ${p.meta} Robux`}><i style={{ '--w': `${pct}%` }} /></div>
        <p className="sub">Cada missão entregue vale {p.painel.familia.robux_por_missao} Robux.</p>
      </div>
      <div className="dias">
        {s.dias.map((d) => (
          <div className={`dia ${classes[d.estado]}`} key={d.dia}><span className="dot" /><small>{d.nome}</small></div>
        ))}
      </div>
      <p className="note">
        {s.sequencia} {s.sequencia === 1 ? 'dia seguido' : 'dias seguidos'} de missão entregue, {s.escudos} {s.escudos === 1 ? 'escudo' : 'escudos'}.
        O escudo segura a sequência quando {p.ele} perde um dia. Ganha um a cada 5 dias seguidos.
      </p>
    </>
  )
}
