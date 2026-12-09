/// <reference path="../pb_data/types.d.ts" />

// ROTA TEMPORÁRIA DE VERIFICAÇÃO (remover após a prova).
// GET /backend/v1/nps/_selftest-respostas
// Uso: curl <base>/backend/v1/nps/_selftest-respostas
// Executa contra a API pública de registros (HTTP real):
//   1. POST sem token em campanha de convites individuais  → espera 400
//   2. POST com token válido                                → espera 200 + respondido=true
//   3. POST repetindo o mesmo token                         → espera 400 "já foi utilizado"
//   4. POST sem token 2x em campanha de link aberto         → espera 200/200
// Todos os registros de teste são criados e APAGADOS aqui (nada permanece).
routerAdd('GET', '/backend/v1/nps/_selftest-respostas', (e) => {
  const base = 'https://nps-fundatec-3d990.shrd01.internal.goskip.dev'
  const resultados = []
  const criados = { respostas: [], participant: null, campaign: null }

  function postResposta(corpo) {
    return $http.send({
      url: base + '/api/collections/survey_responses/records',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    })
  }

  function statusDe(r) {
    return r.status_code !== undefined ? r.status_code : r.statusCode
  }

  function corpoTexto(r) {
    const b = r.body
    if (b instanceof Array) {
      let s = ''
      for (const c of b) s += String.fromCharCode(c)
      return s
    }
    return typeof b === 'string' ? b : JSON.stringify(b)
  }

  function idDe(r) {
    try {
      return JSON.parse(corpoTexto(r)).id || ''
    } catch (_) {
      return ''
    }
  }

  function contagemRespostas(campId, partId) {
    try {
      return $app.findRecordsByFilter(
        'survey_responses',
        'campaign_id = {:c} && participant_id = {:p}',
        '',
        10,
        0,
        { c: campId, p: partId },
      ).length
    } catch (_) {
      return -1
    }
  }

  try {
    const rnd = $security.randomString(8)

    // --- Campanha temporária de convites individuais, ativa ---
    const campCol = $app.findCollectionByNameOrId('campaigns')
    const camp = new Record(campCol)
    camp.set('nome', 'SELFTEST hook ' + rnd)
    camp.set('area_id', '3x182kv3rgpgjwk')
    camp.set('pergunta_nps', 'Pergunta de teste do hook?')
    camp.set('modo_acesso', 'convites')
    camp.set('status', 'ativa')
    camp.set('vigencia_tipo', 'continua')
    camp.set('slug', 'selftest-hook-' + rnd)
    camp.set('justificativa_detrator', 'nenhuma')
    $app.save(camp)
    criados.campaign = camp.id

    // --- Participante temporário com token aleatório forte ---
    const partCol = $app.findCollectionByNameOrId('participants')
    const part = new Record(partCol)
    part.set('campaign_id', camp.id)
    part.set('nome', 'Participante Selftest')
    part.set('email', 'selftest-' + rnd + '@exemplo.org')
    part.set('token', 'tok_' + rnd + '_' + $security.randomString(8))
    part.set('respondido', false)
    $app.save(part)
    criados.participant = part.id

    // --- 1. POST sem token em campanha de convites → espera 400 ---
    const r1 = postResposta({
      campaign_id: camp.id,
      nota: 10,
      classificacao: 'promotor',
      anonimo: false,
    })
    resultados.push({
      teste: '1-sem-token',
      status: statusDe(r1),
      body: corpoTexto(r1),
    })

    // --- 2. POST com token válido → espera 200 e respondido=true ---
    const r2 = postResposta({
      campaign_id: camp.id,
      token: part.getString('token'),
      nota: 9,
      classificacao: 'promotor',
      anonimo: false,
    })
    const r2status = statusDe(r2)
    const r2id = idDe(r2)
    if (r2id !== '') criados.respostas.push(r2id)
    let respondidoApos = null
    try {
      respondidoApos = $app.findRecordById('participants', part.id).getBool('respondido')
    } catch (_) {}
    resultados.push({
      teste: '2-token-valido',
      status: r2status,
      respostaGravada: r2id !== '',
      respostasNoBanco: contagemRespostas(camp.id, part.id),
      participanteRespondido: respondidoApos,
      body: r2status >= 400 ? corpoTexto(r2) : '',
    })

    // --- 3. POST repetindo o mesmo token → espera 400 ---
    const r3 = postResposta({
      campaign_id: camp.id,
      token: part.getString('token'),
      nota: 5,
      classificacao: 'detrator',
      anonimo: false,
    })
    resultados.push({
      teste: '3-token-repetido',
      status: statusDe(r3),
      respostasNoBanco: contagemRespostas(camp.id, part.id),
      body: corpoTexto(r3),
    })

    // --- 4. Link aberto: 2 POSTs sem token → espera 200/200 ---
    camp.set('modo_acesso', 'link_aberto')
    $app.save(camp)
    const r4a = postResposta({
      campaign_id: camp.id,
      nota: 8,
      classificacao: 'neutro',
      anonimo: true,
    })
    const r4b = postResposta({
      campaign_id: camp.id,
      nota: 3,
      classificacao: 'detrator',
      anonimo: true,
    })
    for (const r of [r4a, r4b]) {
      const idr = idDe(r)
      if (statusDe(r) < 400 && idr !== '') criados.respostas.push(idr)
    }
    resultados.push({
      teste: '4-link-aberto-2-respostas',
      status1: statusDe(r4a),
      status2: statusDe(r4b),
      body1: statusDe(r4a) >= 400 ? corpoTexto(r4a) : '',
      body2: statusDe(r4b) >= 400 ? corpoTexto(r4b) : '',
    })

    // --- Limpeza: apaga respostas, participante e campanha de teste ---
    for (const idResposta of criados.respostas) {
      try {
        $app.delete($app.findRecordById('survey_responses', idResposta))
      } catch (_) {}
    }
    try {
      $app.delete($app.findRecordById('participants', criados.participant))
    } catch (_) {}
    try {
      $app.delete($app.findRecordById('campaigns', criados.campaign))
    } catch (_) {}

    return e.json(200, { ok: true, resultados: resultados })
  } catch (err) {
    // limpeza de emergência
    for (const idResposta of criados.respostas) {
      try {
        $app.delete($app.findRecordById('survey_responses', idResposta))
      } catch (_) {}
    }
    if (criados.participant) {
      try {
        $app.delete($app.findRecordById('participants', criados.participant))
      } catch (_) {}
    }
    if (criados.campaign) {
      try {
        $app.delete($app.findRecordById('campaigns', criados.campaign))
      } catch (_) {}
    }
    return e.json(500, { ok: false, error: err.message || String(err), resultados: resultados })
  }
})
