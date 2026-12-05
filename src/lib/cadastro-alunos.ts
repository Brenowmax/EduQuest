import "server-only";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";

import { exigirPerfil } from "@/src/lib/auth";
import { createClient } from "@/src/lib/supabase/server";
import { createAdminClient } from "@/src/lib/supabase/admin";

import {
  renovarImportacao,
  type BloqueioImportacao,
} from "@/src/lib/controle-importacoes";

// ==========================================
// TIPOS
// ==========================================

export type ResultadoCadastroAluno = {
  sucesso: boolean;
  mensagem: string;
  situacao:
    | "cadastrado"
    | "rejeitado"
    | "incerto"
    | "interrompido";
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

function rejeitado(
  mensagem: string
): ResultadoCadastroAluno {

  return {
    sucesso: false,
    situacao: "rejeitado",
    mensagem,
  };

}

function incerto(
  mensagem: string
): ResultadoCadastroAluno {

  return {
    sucesso: false,
    situacao: "incerto",
    mensagem,
  };

}

function interrompido(
  mensagem: string
): ResultadoCadastroAluno {

  return {
    sucesso: false,
    situacao: "interrompido",
    mensagem,
  };

}

// ==========================================
// SERVICO CENTRAL DE CADASTRO
// ==========================================

export async function cadastrarAluno(
  escolaId: string,
  anoLetivoId: string,
  turmaId: string,
  nome: string,
  ra: string,
  senha: string,
  bloqueio?: BloqueioImportacao
): Promise<ResultadoCadastroAluno> {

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

    return rejeitado(
      "Dados inválidos."
    );

  }

  nome = nome.trim();
  ra = normalizarRA(ra);

  if (
    nome.length < 3 ||
    nome.length > 150
  ) {

    return rejeitado(
      "Informe um nome válido."
    );

  }

  if (
    !/^[0-9A-Z]+$/.test(ra) ||
    ra.length > 254
  ) {

    return rejeitado(
      "Informe um RA válido."
    );

  }

  if (
    senha.length < 12 ||
    Buffer.byteLength(senha, "utf8") > 72
  ) {

    return rejeitado(
      "A senha deve possuir pelo menos 12 caracteres e no máximo 72 bytes."
    );

  }

  // ========================================
  // VALIDAR CONTEXTO DA IMPORTACAO
  // ========================================

  if (bloqueio) {

    if (
      bloqueio.escolaId !== escolaId ||
      bloqueio.gestorId !== gestor.id ||
      !idValido(bloqueio.token)
    ) {

      return interrompido(
        "Importação não autorizada."
      );

    }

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

  if (
    autorizacaoError ||
    autorizado !== true
  ) {

    console.error(
      "ALUNO: Falha na autorização institucional.",
      { codigo: autorizacaoError?.code }
    );

    return interrompido(
      "Você não possui autorização para cadastrar alunos nesta instituição."
    );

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

    return interrompido(
      "O ano letivo está inativo ou indisponível."
    );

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

  if (turmaError) {

    return interrompido(
      "Não foi possível validar a turma."
    );

  }

  if (!turma) {

    return rejeitado(
      "A turma está inativa ou indisponível."
    );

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

    console.error(
      "ALUNO: Falha na consulta de RA.",
      { codigo: raError.code }
    );

    return interrompido(
      "Não foi possível validar o cadastro."
    );

  }

  if (raExistente) {

    return rejeitado(
      "Não foi possível cadastrar o aluno com o RA informado. Solicite uma verificação administrativa."
    );

  }

  // ========================================
  // RENOVAR BLOQUEIO ANTES DE CRIAR CONTA
  // ========================================

  if (bloqueio) {

    try {

      const renovado =
        await renovarImportacao(bloqueio);

      if (!renovado) {

        return interrompido(
          "O bloqueio da importação não está mais disponível."
        );

      }

    } catch {

      return interrompido(
        "Não foi possível confirmar o bloqueio da importação."
      );

    }

  }

  // ========================================
  // GERAR IDENTIFICADOR INTERNO
  // ========================================

  const identificadorAuth =
    `aluno-${randomUUID()}@eduquest.invalid`;

  // ========================================
  // CRIAR CONTA DE AUTENTICACAO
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

    console.error(
      "ALUNO: Falha na criação da conta.",
      {
        codigo: contaError?.code,
        status: contaError?.status,
      }
    );

    return incerto(
      "Não foi possível confirmar a criação da conta. Solicite uma verificação administrativa antes de repetir o cadastro."
    );

  }

  const usuarioId = conta.user.id;

  console.info(
    "ALUNO: Conta de autenticacao criada."
  );

  // ========================================
  // PREPARAR REGISTRO SQL
  // ========================================

  const parametros = {

    p_gestor_id: gestor.id,
    p_usuario_id: usuarioId,
    p_nome: nome,
    p_ra: ra,
    p_identificador_auth: identificadorAuth,
    p_escola_id: escolaId,
    p_ano_letivo_id: anoLetivoId,
    p_turma_id: turmaId,

  };

  // ========================================
  // CADASTRO INDIVIDUAL OU EM LOTE
  // ========================================

  const {
    data: matriculaId,
    error: registroError,
  } = bloqueio

    ? await admin.rpc(
        "registrar_aluno_importacao",
        {
          ...parametros,
          p_token: bloqueio.token,
        }
      )

    : await admin.rpc(
        "registrar_novo_aluno",
        parametros
      );

  // ========================================
  // TRATAR FALHAS NO REGISTRO
  // ========================================

  if (registroError) {

    console.error(
      "ALUNO: Falha no registro SQL.",
      { codigo: registroError.code }
    );

    const {
      data: perfilCriado,
      error: verificacaoError,
    } = await admin
      .from("perfis")
      .select("id")
      .eq("id", usuarioId)
      .maybeSingle();

    const codigo =
      registroError.code ?? "";

    const falhaSqlConfirmada =
      codigo === "P0001" ||
      codigo === "23505" ||
      codigo === "23503" ||
      codigo === "23514" ||
      codigo === "23502";

    // REMOVER SOMENTE CONTAS TEMPORARIAS
    // CUJO REGISTRO SQL FOI REJEITADO

    if (
      falhaSqlConfirmada &&
      !verificacaoError &&
      !perfilCriado
    ) {

      const {
        error: exclusaoError,
      } = await admin.auth.admin.deleteUser(
        usuarioId
      );

      if (!exclusaoError) {

        console.info(
          "ALUNO: Conta temporaria removida."
        );

        if (bloqueio) {

          return interrompido(
            "O registro SQL foi rejeitado e a conta temporária foi removida. A importação foi interrompida por segurança."
          );

        }

        return rejeitado(
          "Não foi possível registrar o aluno. A conta temporária foi removida."
        );

      }

      console.error(
        "ALUNO: Falha ao remover conta temporaria.",
        {
          codigo: exclusaoError.code,
          status: exclusaoError.status,
        }
      );

    }

    return incerto(
      "Não foi possível confirmar o cadastro. Solicite uma verificação administrativa antes de tentar novamente."
    );

  }

  // ========================================
  // CONFIRMAR MATRICULA
  // ========================================

  if (!idValido(matriculaId)) {

    return incerto(
      "O resultado do cadastro não pôde ser confirmado. Solicite uma verificação administrativa."
    );

  }

  console.info(
    "ALUNO: Perfil, login e matricula registrados."
  );

  // ========================================
  // ATUALIZAR PAINEL NO CADASTRO INDIVIDUAL
  // ========================================

  if (!bloqueio) {

    try {

      revalidatePath("/painel/gestor");

      revalidatePath(
        "/painel/gestor/alunos"
      );

    } catch {

      console.warn(
        "ALUNO: Cadastro concluido, mas a atualizacao do painel falhou."
      );

    }

  }

  // ========================================
  // RESULTADO FINAL
  // ========================================

  return {

    sucesso: true,

    situacao: "cadastrado",

    mensagem:
      `Aluno ${nome} cadastrado com sucesso!`,

  };

}
