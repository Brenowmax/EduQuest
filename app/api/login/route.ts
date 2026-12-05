import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/src/lib/supabase/server";
import { createAdminClient } from "@/src/lib/supabase/admin";
import { controlarTentativaLogin } from "@/src/lib/login-rate-limit";

const mensagemInvalida =
  "Não foi possível entrar. Verifique suas credenciais.";

function falha(status = 401) {
  return NextResponse.json(
    {
      sucesso: false,
      mensagem: status === 429
  ? "Muitas tentativas de acesso. Tente novamente mais tarde."
  : mensagemInvalida,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

// ==========================================
// AUTENTICACAO
// ==========================================

export async function POST(request: NextRequest) {

  try {

    // PROTECAO CONTRA REQUISICOES DE OUTRA ORIGEM

    const origem = request.headers.get("origin");

    if (origem !== request.nextUrl.origin) {
      return falha(403);
    }

    const corpo = await request.json();

    if (
      typeof corpo.identificador !== "string" ||
      typeof corpo.senha !== "string"
    ) {
      return falha(400);
    }

    const identificador = corpo.identificador.trim();
    const senha = corpo.senha;

    if (
      !identificador ||
      !senha ||
      identificador.length > 254 ||
      senha.length > 4096
    ) {
      return falha(400);
    }
// ========================================
// CONTROLE DE TENTATIVAS DE LOGIN
// ========================================

const identificadorNormalizado =
  identificador.includes("@")
    ? identificador.toLowerCase()
    : identificador
        .replace(/[\s.\-]+/g, "")
        .toUpperCase();

let tentativaAutorizada: boolean;

try {

  tentativaAutorizada =
    await controlarTentativaLogin(
      identificadorNormalizado,
      "origem-compartilhada"
    );

} catch {

  console.error(
    "LOGIN: Controle de tentativas indisponivel."
  );

  return falha(503);

}

if (!tentativaAutorizada) {

  console.warn(
    "LOGIN: Limite de tentativas atingido."
  );

  return falha(429);

}
    let emailAutenticacao: string;

    // ========================================
    // LOGIN POR E-MAIL
    // ========================================

    if (identificador.includes("@")) {

      emailAutenticacao = identificador.toLowerCase();

      // Contas internas de alunos devem utilizar RA.

      if (emailAutenticacao.endsWith("@eduquest.invalid")) {
        return falha();
      }

    } else {

      // ======================================
      // LOGIN POR RA
      // ======================================

      const ra = identificador
        .replace(/[\s.\-]+/g, "")
        .toUpperCase();

      if (!/^[0-9A-Z]+$/.test(ra)) {
        return falha();
      }

      const admin = createAdminClient();

      const {
        data: loginInterno,
        error: loginError,
      } = await admin.rpc(
        "resolver_login_aluno",
        {
          p_ra: ra,
        }
      );

      if (loginError) {
        console.error(
          "LOGIN: Falha na consulta do identificador."
        );

        return falha(503);
      }

      if (
        typeof loginInterno !== "string" ||
        !loginInterno
      ) {
        return falha();
      }

      emailAutenticacao = loginInterno;
    }

    // ========================================
    // AUTENTICAR NO SUPABASE
    // ========================================

    const supabase = await createClient();

    const {
      data,
      error,
    } = await supabase.auth.signInWithPassword({
      email: emailAutenticacao,
      password: senha,
    });

    if (error || !data.user) {
      return falha();
    }

    // ========================================
    // VALIDAR PERFIL
    // ========================================

    const {
      data: perfil,
      error: perfilError,
    } = await supabase
      .from("perfis")
      .select("id, tipo, ativo")
      .eq("id", data.user.id)
      .maybeSingle();

    const tiposPermitidos = [
      "aluno",
      "professor",
      "gestor",
      "desenvolvedor",
    ];

    if (
      perfilError ||
      !perfil ||
      !perfil.ativo ||
      !tiposPermitidos.includes(perfil.tipo)
    ) {

      await supabase.auth.signOut();

      return falha();
    }

    if (
      perfil.tipo === "aluno" &&
      identificador.includes("@")
    ) {

      await supabase.auth.signOut();

      return falha();
    }

    // ========================================
    // LOGIN CONCLUIDO
    // ========================================

    console.info("LOGIN: Autenticacao concluida.");

    return NextResponse.json(
      {
        sucesso: true,
        destino: "/painel",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch {

    console.error(
      "LOGIN: Falha interna de autenticacao."
    );

    return falha(500);
  }
}
