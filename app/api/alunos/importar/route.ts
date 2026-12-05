import { NextRequest, NextResponse } from "next/server";

import { revalidatePath } from "next/cache";

import {
  createClient,
} from "@/src/lib/supabase/server";

import {
  cadastrarAluno,
} from "@/src/lib/cadastro-alunos";

import {
  iniciarImportacao,
  finalizarImportacao,
  type BloqueioImportacao,
} from "@/src/lib/controle-importacoes";

// ==========================================
// CONFIGURACOES
// ==========================================


const LIMITE_ALUNOS = 100;

const LIMITE_REQUISICAO =
  256 * 1024;

// ==========================================
// TIPOS
// ==========================================

type RegistroImportacao = {
  linha: number;
  ra: string;
  nome: string;
  turmaId: string;
  senha: string;
};

type Situacao =
  | "cadastrado"
  | "rejeitado"
  | "incerto"
  | "interrompido"
  | "nao_processado";

type ResultadoRegistro = {
  linha: number;
  situacao: Situacao;
  mensagem: string;
};

// ==========================================
// FUNCOES AUXILIARES
// ==========================================

function idValido(
  id: unknown
): id is string {

  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  );

}

function normalizarRA(ra: string): string {

  return ra
    .trim()
    .replace(/[\s.\-]+/g, "")
    .toUpperCase();

}

function resposta(
  dados: object,
  status = 200
) {

  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });

}

function falha(
  mensagem: string,
  status = 400
) {

  return resposta({
    sucesso: false,
    mensagem,
  }, status);

}

// ==========================================
// API DE IMPORTACAO
// ==========================================

export async function POST(
  request: NextRequest
) {

  let bloqueio: BloqueioImportacao | null =
    null;

  const resultados: ResultadoRegistro[] =
    [];

  const registros: RegistroImportacao[] =
    [];

  let processamentoIniciado = false;

  let importacaoInterrompida = false;

  try {

    // ======================================
    // VALIDAR ORIGEM
    // ======================================

    if (
      request.headers.get("origin") !==
      request.nextUrl.origin
    ) {

      return falha(
        "Origem não autorizada.",
        403
      );

    }

    // ======================================
    // VALIDAR AUTENTICACAO
    // ======================================

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {

      return falha(
        "Sessão inválida.",
        401
      );

    }

    // ======================================
    // VALIDAR PERFIL
    // ======================================

    const {
      data: perfil,
      error: perfilError,
    } = await supabase
      .from("perfis")
      .select("id, tipo, ativo")
      .eq("id", user.id)
      .maybeSingle();

    if (
      perfilError ||
      !perfil ||
      perfil.tipo !== "gestor" ||
      !perfil.ativo
    ) {

      return falha(
        "Acesso não autorizado.",
        403
      );

    }

    // ======================================
    // VALIDAR TAMANHO DA REQUISICAO
    // ======================================

    const leitor =
      request.body?.getReader();

    if (!leitor) {

      return falha(
        "Requisição vazia."
      );

    }

    const decoder = new TextDecoder();

    let texto = "";
    let tamanho = 0;

    while (true) {

      const { done, value } =
        await leitor.read();

      if (done) break;

      tamanho += value.byteLength;

      if (
        tamanho > LIMITE_REQUISICAO
      ) {

        await leitor.cancel();

        return falha(
          "Requisição muito grande.",
          413
        );

      }

      texto += decoder.decode(value, {
        stream: true,
      });

    }

    texto += decoder.decode();

    // ======================================
    // INTERPRETAR REQUISICAO
    // ======================================

    let corpo;

    try {

      corpo = JSON.parse(texto);

    } catch {

      return falha(
        "Formato de requisição inválido."
      );

    }

    texto = "";

    if (
      !corpo ||
      corpo.confirmado !== true ||
      !idValido(corpo.escolaId) ||
      !idValido(corpo.anoLetivoId) ||
      !Array.isArray(corpo.alunos) ||
      corpo.alunos.length === 0 ||
      corpo.alunos.length > LIMITE_ALUNOS
    ) {

      return falha(
        "Dados ou confirmação da importação inválidos."
      );

    }

    const escolaId: string =
      corpo.escolaId;

    const anoLetivoId: string =
      corpo.anoLetivoId;

    // ======================================
    // VALIDAR TODOS OS REGISTROS
    // ======================================

    const linhas = new Set<number>();
    const ras = new Set<string>();

    for (const aluno of corpo.alunos) {

      if (
        !aluno ||
        !Number.isSafeInteger(aluno.linha) ||
        aluno.linha < 2 ||
        linhas.has(aluno.linha) ||
        typeof aluno.ra !== "string" ||
        aluno.ra.length > 254 ||
        typeof aluno.nome !== "string" ||
        aluno.nome.length > 150 ||
        typeof aluno.senha !== "string" ||
        !idValido(aluno.turmaId)
      ) {

        return falha(
          "Registro de importação inválido."
        );

      }

      const ra = normalizarRA(aluno.ra);

      const nome = aluno.nome.trim();

      if (
        !/^[0-9A-Z]+$/.test(ra) ||
        ras.has(ra) ||
        nome.length < 3 ||
        aluno.senha.trim().length < 12 ||
        Buffer.byteLength(
          aluno.senha,
          "utf8"
        ) > 72
      ) {

        return falha(
          "A importação possui registros inválidos ou duplicados."
        );

      }

      linhas.add(aluno.linha);
      ras.add(ra);

      registros.push({

        linha: aluno.linha,
        ra,
        nome,
        turmaId: aluno.turmaId,
        senha: aluno.senha,

      });

    }

    corpo = null;

    // ======================================
    // VALIDAR AUTORIZACAO INSTITUCIONAL
    // ======================================

    const {
      data: autorizado,
      error: autorizacaoError,
    } = await supabase.rpc(
      "sou_gestor_da_escola",
      {
        p_escola_id: escolaId,
      }
    );

    if (
      autorizacaoError ||
      autorizado !== true
    ) {

      return falha(
        "Instituição não autorizada.",
        403
      );

    }

    // ======================================
    // VALIDAR ESCOLA ATIVA
    // ======================================

    const {
      data: escola,
      error: escolaError,
    } = await supabase
      .from("escolas")
      .select("id")
      .eq("id", escolaId)
      .eq("ativa", true)
      .maybeSingle();

    if (escolaError || !escola) {

      return falha(
        "Instituição indisponível.",
        403
      );

    }

    // ======================================
    // VALIDAR ANO LETIVO
    // ======================================

    const {
      data: anoLetivo,
      error: anoError,
    } = await supabase
      .from("anos_letivos")
      .select("id")
      .eq("id", anoLetivoId)
      .eq("escola_id", escolaId)
      .eq("ativo", true)
      .maybeSingle();

    if (anoError || !anoLetivo) {

      return falha(
        "Ano letivo inativo ou indisponível."
      );

    }

    // ======================================
    // VALIDAR TURMAS
    // ======================================

    const turmasIds = [
      ...new Set(
        registros.map(
          (aluno) => aluno.turmaId
        )
      ),
    ];

    const {
      data: turmas,
      error: turmaError,
    } = await supabase
      .from("turmas")
      .select("id")
      .eq("escola_id", escolaId)
      .eq("ano_letivo_id", anoLetivoId)
      .eq("ativa", true)
      .in("id", turmasIds);

    if (turmaError || !turmas) {

      return falha(
        "Não foi possível validar as turmas.",
        503
      );

    }

    const turmasAutorizadas =
      new Set(
        turmas.map(
          (turma) => turma.id
        )
      );

    if (
      registros.some(
        (aluno) =>
          !turmasAutorizadas.has(
            aluno.turmaId
          )
      )
    ) {

      return falha(
        "A importação possui turmas indisponíveis."
      );

    }

    // ======================================
    // ADQUIRIR BLOQUEIO EXCLUSIVO
    // ======================================

    bloqueio = await iniciarImportacao(
      escolaId,
      perfil.id
    );

    if (!bloqueio) {

      return falha(
        "Não foi possível adquirir o bloqueio. A instituição pode possuir outra importação em andamento.",
        409
      );

    }

    processamentoIniciado = true;

    console.info(
      "IMPORTACAO: Processamento iniciado.",
      { quantidade: registros.length }
    );

    // ======================================
    // PROCESSAR CADASTROS SEQUENCIALMENTE
    // ======================================

    for (const aluno of registros) {

      if (
        importacaoInterrompida ||
        request.signal.aborted
      ) {

        importacaoInterrompida = true;

        resultados.push({

          linha: aluno.linha,

          situacao: "nao_processado",

          mensagem:
            "Registro não processado devido à interrupção da importação.",

        });

        aluno.senha = "";

        continue;

      }

      try {

        const resultado =
          await cadastrarAluno(
            escolaId,
            anoLetivoId,
            aluno.turmaId,
            aluno.nome,
            aluno.ra,
            aluno.senha,
            bloqueio
          );

        resultados.push({

          linha: aluno.linha,

          situacao: resultado.situacao,

          mensagem: resultado.sucesso
            ? "Aluno cadastrado com sucesso."
            : resultado.mensagem,

        });

        if (
          resultado.situacao === "incerto" ||
          resultado.situacao === "interrompido"
        ) {

          importacaoInterrompida = true;

        }

      } catch {

        resultados.push({

          linha: aluno.linha,

          situacao: "incerto",

          mensagem:
            "Não foi possível confirmar o resultado deste cadastro. Solicite uma verificação administrativa.",

        });

        importacaoInterrompida = true;

        console.error(
          "IMPORTACAO: Resultado de cadastro incerto."
        );

      } finally {

        aluno.senha = "";

      }

    }

    // ======================================
    // CONTABILIZAR RESULTADOS
    // ======================================

    const cadastrados = resultados.filter(
      (aluno) =>
        aluno.situacao === "cadastrado"
    ).length;

    const rejeitados = resultados.filter(
      (aluno) =>
        aluno.situacao === "rejeitado"
    ).length;

    const incertos = resultados.filter(
      (aluno) =>
        aluno.situacao === "incerto"
    ).length;

    const interrompidos = resultados.filter(
      (aluno) =>
        aluno.situacao === "interrompido"
    ).length;

    const naoProcessados = resultados.filter(
      (aluno) =>
        aluno.situacao === "nao_processado"
    ).length;

    // ======================================
    // ATUALIZAR PAINEL
    // ======================================

    if (cadastrados > 0) {

      try {

        revalidatePath(
          "/painel/gestor"
        );

        revalidatePath(
          "/painel/gestor/alunos"
        );

      } catch {

        console.warn(
          "IMPORTACAO: Falha na atualização do painel."
        );

      }

    }

    console.info(
      "IMPORTACAO: Processamento encerrado.",
      {
        cadastrados,
        rejeitados,
        incertos,
        interrompidos,
        naoProcessados,
      }
    );

    // ======================================
    // RETORNAR RELATORIO
    // ======================================

    return resposta({

      sucesso: true,

      concluida: !importacaoInterrompida,

      total: registros.length,

      cadastrados,

      rejeitados,

      incertos,

      interrompidos,

      naoProcessados,

      alunos: resultados,

      mensagem: importacaoInterrompida
        ? "Importação interrompida por segurança. Consulte o relatório."
        : "Processamento da importação concluído.",

    });

  } catch {

    console.error(
      "IMPORTACAO: Falha interna."
    );

    if (processamentoIniciado) {

      return resposta({

        sucesso: false,

        concluida: false,

        mensagem:
          "Não foi possível confirmar a conclusão do lote. Verifique os cadastros antes de repetir a importação.",

        alunos: resultados,

      }, 500);

    }

    return falha(
      "Não foi possível iniciar a importação.",
      500
    );

  } finally {

    // ======================================
    // DESCARTAR REFERENCIAS AS SENHAS
    // ======================================

    for (const aluno of registros) {

      aluno.senha = "";

    }

    // ======================================
    // LIBERAR BLOQUEIO DA ESCOLA
    // ======================================

    if (bloqueio) {

      try {

        const liberado =
          await finalizarImportacao(
            bloqueio
          );

        if (!liberado) {

          console.warn(
            "IMPORTACAO: Bloqueio não localizado durante a liberação."
          );

        }

      } catch {

        console.error(
          "IMPORTACAO: Falha ao liberar bloqueio."
        );

      }

    }

  }

}
