import "server-only";

import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/src/lib/supabase/server";

// ==========================================
// TIPOS DE PERFIL
// ==========================================

export type TipoPerfil =
  | "desenvolvedor"
  | "gestor"
  | "professor"
  | "aluno";

type FuncaoInstitucional =
  | "gestor"
  | "professor";

// ==========================================
// OBTER PERFIL AUTENTICADO
// ==========================================

export async function obterPerfilAtual() {

  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("id, nome, tipo, ativo")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(
      "Não foi possível consultar o perfil."
    );
  }

  if (!perfil || !perfil.ativo) {
    redirect("/acesso-negado");
  }

  return perfil;
}

// ==========================================
// VALIDAR VINCULO INSTITUCIONAL
// ==========================================

async function validarAcessoInstitucional(
  perfilId: string,
  funcao: FuncaoInstitucional
): Promise<void> {

  const supabase = await createClient();

  const {
    data: vinculos,
    error: vinculoError,
  } = await supabase
    .from("vinculos_escolares")
    .select("escola_id")
    .eq("perfil_id", perfilId)
    .eq("funcao", funcao)
    .eq("ativo", true);

  if (
    vinculoError ||
    !vinculos ||
    vinculos.length === 0
  ) {
    redirect("/acesso-negado");
  }

  const escolasIds = [
    ...new Set(
      vinculos.map(
        (vinculo) => vinculo.escola_id
      )
    ),
  ];

  const {
    data: escolas,
    error: escolaError,
  } = await supabase
    .from("escolas")
    .select("id")
    .in("id", escolasIds)
    .eq("ativa", true)
    .limit(1);

  if (
    escolaError ||
    !escolas ||
    escolas.length === 0
  ) {
    redirect("/acesso-negado");
  }
}

// ==========================================
// VALIDAR MATRICULA DO ALUNO
// ==========================================

async function validarAcessoAluno(): Promise<void> {

  const supabase = await createClient();

  const {
    data: autorizado,
    error,
  } = await supabase.rpc(
    "sou_aluno_com_matricula_ativa"
  );

  // Negar acesso em caso de falha na consulta.

  if (error) {

    console.error(
      "AUTH: Falha na validacao da matricula.",
      error.code
    );

    redirect("/acesso-negado");
  }

  // Autorizar somente quando o banco retornar true.

  if (autorizado !== true) {

    redirect("/acesso-negado");

  }
}

// ==========================================
// EXIGIR PERFIL E PERMISSOES
// ==========================================

export async function exigirPerfil(
  tipo: TipoPerfil
) {

  const perfil = await obterPerfilAtual();

  // Impedir acesso a outros tipos de painel.

  if (perfil.tipo !== tipo) {

    redirect("/acesso-negado");

  }

  // Validar gestores e professores.

  if (
    tipo === "gestor" ||
    tipo === "professor"
  ) {

    await validarAcessoInstitucional(
      perfil.id,
      tipo
    );

  }

  // Validar a situacao escolar do aluno.

  if (tipo === "aluno") {

    await validarAcessoAluno();

  }

  return perfil;
}
