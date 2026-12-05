import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/src/lib/supabase/server";

// ==========================================
// CONFIGURACOES
// ==========================================

const LIMITE_ALUNOS = 100;
const LIMITE_REQUISICAO = 128 * 1024;

// ==========================================
// TIPOS
// ==========================================

type Registro = {
  linha: number;
  ra: string;
  nome: string;
  turmaId: string;
};

type ResultadoRegistro = {
  linha: number;
  valido: boolean;
  erros: string[];
};

// ==========================================
// FUNCOES AUXILIARES
// ==========================================

function idValido(id: unknown): id is string {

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
// VALIDAR IMPORTACAO
// ==========================================

export async function POST(
  request: NextRequest
) {

  try {

    // VALIDAR ORIGEM

    if (
      request.headers.get("origin") !==
      request.nextUrl.origin
    ) {

      return falha(
        "Origem não autorizada.",
        403
      );

    }

    // VALIDAR AUTENTICACAO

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

    // VALIDAR PERFIL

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

    // VALIDAR TAMANHO DA REQUISICAO

    const leitor = request.body?.getReader();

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

      if (tamanho > LIMITE_REQUISICAO) {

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

    // LER DADOS RECEBIDOS

    let corpo;

    try {

      corpo = JSON.parse(texto);

    } catch {

      return falha(
        "Formato de requisição inválido."
      );

    }

    if (
      !corpo ||
      !idValido(corpo.escolaId) ||
      !idValido(corpo.anoLetivoId) ||
      !Array.isArray(corpo.alunos) ||
      corpo.alunos.length === 0 ||
      corpo.alunos.length > LIMITE_ALUNOS
    ) {

      return falha(
        "Dados da importação inválidos."
      );

    }

    const escolaId: string = corpo.escolaId;

    const anoLetivoId: string =
      corpo.anoLetivoId;

    // VALIDAR E NORMALIZAR REGISTROS

    const registros: Registro[] = [];

    const linhas = new Set<number>();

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
        !idValido(aluno.turmaId)
      ) {

        return falha(
          "Registro de importação inválido."
        );

      }

      linhas.add(aluno.linha);

      registros.push({
        linha: aluno.linha,
        ra: normalizarRA(aluno.ra),
        nome: aluno.nome.trim(),
        turmaId: aluno.turmaId,
      });

    }

    // VALIDAR AUTORIZACAO INSTITUCIONAL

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

    // VALIDAR ESCOLA ATIVA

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

    // VALIDAR ANO LETIVO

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

    // CONSULTAR TURMAS AUTORIZADAS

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

    const turmasAutorizadas = new Set(
      turmas.map((turma) => turma.id)
    );

    // IDENTIFICAR RAS DUPLICADOS

    const contagemRAs =
      new Map<string, number>();

    for (const aluno of registros) {

      contagemRAs.set(
        aluno.ra,
        (contagemRAs.get(aluno.ra) ?? 0) + 1
      );

    }

    // VALIDAR CADA REGISTRO

    const resultados: ResultadoRegistro[] =
      registros.map((aluno) => {

        const erros: string[] = [];

        if (
          !/^[0-9A-Z]+$/.test(aluno.ra)
        ) {

          erros.push("RA inválido.");

        }

        if (aluno.nome.length < 3) {

          erros.push("Nome inválido.");

        }

        if (
          (contagemRAs.get(aluno.ra) ?? 0) > 1
        ) {

          erros.push(
            "RA duplicado na importação."
          );

        }

        if (
          !turmasAutorizadas.has(
            aluno.turmaId
          )
        ) {

          erros.push(
            "Turma inativa ou indisponível."
          );

        }

        return {
          linha: aluno.linha,
          valido: erros.length === 0,
          erros,
        };

      });

    const validos = resultados.filter(
      (aluno) => aluno.valido
    ).length;

    // RETORNAR RESULTADO

    return resposta({

      sucesso: true,

      mensagem:
        "Pré-validação institucional concluída.",

      total: resultados.length,

      validos,

      invalidos:
        resultados.length - validos,

      alunos: resultados,

      disponibilidadeRaVerificada: false,

      contasCriadas: 0,

    });

  } catch {

    console.error(
      "IMPORTACAO: Falha na pré-validação."
    );

    return falha(
      "Não foi possível validar a importação.",
      500
    );

  }

}
