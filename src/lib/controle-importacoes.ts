import "server-only";

import { randomUUID } from "node:crypto";

import {
  createAdminClient,
} from "@/src/lib/supabase/admin";

// ==========================================
// TIPOS
// ==========================================

export type BloqueioImportacao = {
  escolaId: string;
  gestorId: string;
  token: string;
};

// ==========================================
// INICIAR IMPORTACAO
// ==========================================

export async function iniciarImportacao(
  escolaId: string,
  gestorId: string
): Promise<BloqueioImportacao | null> {

  const admin = createAdminClient();

  const token = randomUUID();

  const {
    data,
    error,
  } = await admin.rpc(
    "iniciar_importacao_alunos",
    {
      p_escola_id: escolaId,
      p_gestor_id: gestorId,
      p_token: token,
    }
  );

  if (error) {

    console.error(
      "IMPORTACAO: Falha ao adquirir bloqueio.",
      { codigo: error.code }
    );

    throw new Error(
      "Não foi possível iniciar a importação."
    );

  }

  if (data !== true) {

    return null;

  }

  return {
    escolaId,
    gestorId,
    token,
  };

}

// ==========================================
// RENOVAR IMPORTACAO
// ==========================================

export async function renovarImportacao(
  bloqueio: BloqueioImportacao
): Promise<boolean> {

  const admin = createAdminClient();

  const {
    data,
    error,
  } = await admin.rpc(
    "renovar_importacao_alunos",
    {
      p_escola_id: bloqueio.escolaId,
      p_gestor_id: bloqueio.gestorId,
      p_token: bloqueio.token,
    }
  );

  if (error) {

    console.error(
      "IMPORTACAO: Falha ao renovar bloqueio.",
      { codigo: error.code }
    );

    throw new Error(
      "Não foi possível renovar a importação."
    );

  }

  return data === true;

}

// ==========================================
// FINALIZAR IMPORTACAO
// ==========================================

export async function finalizarImportacao(
  bloqueio: BloqueioImportacao
): Promise<boolean> {

  const admin = createAdminClient();

  const {
    data,
    error,
  } = await admin.rpc(
    "finalizar_importacao_alunos",
    {
      p_escola_id: bloqueio.escolaId,
      p_gestor_id: bloqueio.gestorId,
      p_token: bloqueio.token,
    }
  );

  if (error) {

    console.error(
      "IMPORTACAO: Falha ao liberar bloqueio.",
      { codigo: error.code }
    );

    throw new Error(
      "Não foi possível liberar a importação."
    );

  }

  return data === true;

}
