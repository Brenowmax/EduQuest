
import "server-only";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";

import { exigirPerfil } from "@/src/lib/auth";
import { createClient } from "@/src/lib/supabase/server";
import { createAdminClient } from "@/src/lib/supabase/admin";

type Resultado = {
  sucesso: boolean;
  mensagem: string;
};

function idValido(id: string): boolean {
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

// ==========================================
// CADASTRAR ALUNO
// ==========================================

export async function cadastrarAluno(
  escolaId: string,
  anoLetivoId: string,
  turmaId: string,
  nome: string,
  ra: string,
  senha: string
): Promise<Resultado> {

  // ========================================
  // VALIDAR GESTOR AUTENTICADO
  // ========================================

  const gestor = await exigirPerfil("gestor");

  // ========================================
  // VALIDAR DADOS RECEBIDOS
  // ========================================

  if (
    !idValido(escolaId) ||
    !idValido(anoLetivoId) ||
    !idValido(turmaId) ||
    typeof nome !== "string" ||
    typeof ra !== "string" ||
    typeof senha !== "string"
  ) {
    return {
      sucesso: false,
      mensagem: "Dados inválidos.",
    };
  }

  nome = nome.trim();
  ra = normalizarRA(ra);

  if (nome.length < 3 || nome.length > 150) {
    return {
      sucesso: false,
      mensagem: "Informe um nome válido.",
    };
  }

  if (!/^[0-9A-Z]+$/.test(ra)) {
    return {
      sucesso: false,
      mensagem: "Informe um RA válido.",
    };
  }

  if (
    senha.length < 12 ||
    Buffer.byteLength(senha, "utf8") > 72
  ) {
    return {
      sucesso: false,
      mensagem:
        "A senha deve possuir pelo menos 12 caracteres e no máximo 72 bytes.",
    };
  }

  // ========================================
  // VALIDAR AUTORIZACAO INSTITUCIONAL
  // ========================================

  const supabase = await createClient();

  const {
    data: autorizado,
    error: autorizacaoError,
  } = await supabase.rpc(
    "sou_gestor_da_escola",
    {
      p_escola_id: escolaId,
    }
  );

  if (autorizacaoError || autorizado !== true) {

    console.error("ERRO AUTORIZACAO ALUNO:", {
      codigo: autorizacaoError?.code,
    });

    return {
      sucesso: false,
      mensagem:
        "Você não possui autorização para cadastrar alunos nesta instituição.",
    };
  }

  // ========================================
  // VALIDAR ANO LETIVO
  // ========================================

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
    return {
      sucesso: false,
      mensagem:
        "O ano letivo está inativo ou indisponível.",
    };
  }

  // ========================================
  // VALIDAR TURMA
  // ========================================

  const {
    data: turma,
    error: turmaError,
  } = await supabase
    .from("turmas")
    .select("id")
    .eq("id", turmaId)
    .eq("escola_id", escolaId)
    .eq("ano_letivo_id", anoLetivoId)
    .eq("ativa", true)
    .maybeSingle();

  if (turmaError || !turma) {
    return {
      sucesso: false,
      mensagem:
        "A turma está inativa ou indisponível.",
    };
  }

  // ========================================
  // CLIENTE ADMINISTRATIVO
  // ========================================

  const admin = createAdminClient();

  // ========================================
  // VERIFICAR DUPLICIDADE DE RA
  // ========================================

  const {
    data: raExistente,
    error: raError,
  } = await admin
    .from("perfis")
    .select("id")
    .eq("ra", ra)
    .maybeSingle();

  if (raError) {

    console.error("ERRO CONSULTA RA:", {
      codigo: raError.code,
    });

    return {
      sucesso: false,
      mensagem:
        "Não foi possível validar o cadastro.",
    };
  }

  if (raExistente) {
    return {
      sucesso: false,
      mensagem:
        "Não foi possível cadastrar o aluno com o RA informado. Solicite uma verificação administrativa.",
    };
  }

  // ========================================
  // GERAR IDENTIFICADOR INTERNO
  // ========================================

  const identificadorAuth =
    `aluno-${randomUUID()}@eduquest.invalid`;

  // ========================================
  // CRIAR CONTA NO SUPABASE AUTH
  // ========================================

  const {
    data: conta,
    error: contaError,
  } = await admin.auth.admin.createUser({
    email: identificadorAuth,
    password: senha,
    email_confirm: true,
  });

  if (contaError || !conta?.user) {

    console.error("ERRO AUTH ALUNO:", {
      codigo: contaError?.code,
      status: contaError?.status,
    });

    return {
      sucesso: false,
      mensagem:
        "Não foi possível confirmar a criação da conta. Solicite uma verificação administrativa antes de repetir o cadastro.",
    };
  }

  const usuarioId = conta.user.id;

  console.info(
    "ALUNO: Conta de autenticacao criada."
  );

  // ========================================
  // REGISTRAR PERFIL, LOGIN E MATRICULA
  // ========================================

  const {
    data: matriculaId,
    error: registroError,
  } = await admin.rpc(
    "registrar_novo_aluno",
    {
      p_gestor_id: gestor.id,
      p_usuario_id: usuarioId,
      p_nome: nome,
      p_ra: ra,
      p_identificador_auth: identificadorAuth,
      p_escola_id: escolaId,
      p_ano_letivo_id: anoLetivoId,
      p_turma_id: turmaId,
    }
  );

  // ========================================
  // TRATAR FALHAS NO REGISTRO
  // ========================================

  if (registroError) {

    console.error("ERRO SQL ALUNO:", {
      codigo: registroError.code,
    });

    const {
      data: perfilCriado,
      error: verificacaoError,
    } = await admin
      .from("perfis")
      .select("id")
      .eq("id", usuarioId)
      .maybeSingle();

    const codigo = registroError.code ?? "";

    // Somente compensar erros SQL conhecidos
    // que indicam rejeicao da operacao.

    const falhaSqlConfirmada =
      codigo === "P0001" ||
      codigo === "23505" ||
      codigo === "23503" ||
      codigo === "23514" ||
      codigo === "23502";

    if (
      falhaSqlConfirmada &&
      !verificacaoError &&
      !perfilCriado
    ) {

      const { error: exclusaoError } =
        await admin.auth.admin.deleteUser(
          usuarioId
        );

      if (!exclusaoError) {

        console.info(
          "ALUNO: Conta temporaria removida."
        );

        return {
          sucesso: false,
          mensagem:
            "Não foi possível registrar o aluno. A conta temporária foi removida.",
        };
      }

      console.error(
        "ERRO AO REMOVER CONTA TEMPORARIA:",
        {
          codigo: exclusaoError.code,
          status: exclusaoError.status,
        }
      );
    }

    return {
      sucesso: false,
      mensagem:
        "Não foi possível confirmar o cadastro. Solicite uma verificação administrativa antes de tentar novamente.",
    };
  }

  // ========================================
  // CONFIRMAR RETORNO DA MATRICULA
  // ========================================

  if (
    typeof matriculaId !== "string" ||
    !idValido(matriculaId)
  ) {

    console.error(
      "ALUNO: Retorno inesperado da matricula."
    );

    return {
      sucesso: false,
      mensagem:
        "O resultado do cadastro não pôde ser confirmado. Solicite uma verificação administrativa.",
    };
  }

  // ========================================
  // CADASTRO CONCLUIDO
  // ========================================

  console.info(
    "ALUNO: Perfil, login e matricula registrados."
  );

  revalidatePath("/painel/gestor");
  revalidatePath("/painel/gestor/alunos");

  return {
    sucesso: true,
    mensagem:
      `Aluno ${nome} cadastrado com sucesso!`,
  };
}
