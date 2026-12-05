import "server-only";

import { createHmac } from "node:crypto";
import { createAdminClient } from "@/src/lib/supabase/admin";

// ==========================================
// CONFIGURACOES
// ==========================================

const LIMITE_IDENTIFICADOR = 5;
const LIMITE_ORIGEM = 50;

// ==========================================
// GERAR CHAVE PROTEGIDA
// ==========================================

function gerarChave(
  categoria: string,
  valores: string[]
): string {

  const segredo =
    process.env.LOGIN_RATE_LIMIT_SECRET;

  if (
    !segredo ||
    !/^[0-9a-f]{64}$/i.test(segredo)
  ) {

    throw new Error(
      "Configuracao de seguranca do login invalida."
    );

  }

  return createHmac(
    "sha256",
    Buffer.from(segredo, "hex")
  )
    .update(
      JSON.stringify([categoria, ...valores])
    )
    .digest("hex");
}

// ==========================================
// CONTROLAR TENTATIVAS
// ==========================================

export async function controlarTentativaLogin(
  identificador: string,
  origem: string
): Promise<boolean> {

  const admin = createAdminClient();

  const chaveOrigem = gerarChave(
    "origem",
    [origem]
  );

  const chaveIdentificador = gerarChave(
    "identificador-origem",
    [identificador, origem]
  );

  // LIMITE GERAL POR ORIGEM

  const {
    data: origemAutorizada,
    error: origemError,
  } = await admin.rpc(
    "controlar_tentativa_login",
    {
      p_chave: chaveOrigem,
      p_limite: LIMITE_ORIGEM,
    }
  );

  if (origemError) {

    throw new Error(
      "Falha no controle de tentativas."
    );

  }

  if (origemAutorizada !== true) {
    return false;
  }

  // LIMITE POR IDENTIFICADOR E ORIGEM

  const {
    data: identificadorAutorizado,
    error: identificadorError,
  } = await admin.rpc(
    "controlar_tentativa_login",
    {
      p_chave: chaveIdentificador,
      p_limite: LIMITE_IDENTIFICADOR,
    }
  );

  if (identificadorError) {

    throw new Error(
      "Falha no controle de tentativas."
    );

  }

  return identificadorAutorizado === true;
}
