import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { exigirPerfil } from "@/src/lib/auth";
import { createClient } from "@/src/lib/supabase/server";

import BotaoSair from "@/src/components/BotaoSair";
import FormularioAluno from "@/src/components/FormularioAluno";
import ListaAlunos from "@/src/components/ListaAlunos";

type Aluno = {
  id: string;
  nome: string;
  ra: string | null;
  ativo: boolean;
};

type Matricula = {
  id: string;
  aluno_id: string;
  escola_id: string;
  ano_letivo_id: string;
  turma_id: string;
  status: string;
  data_matricula: string;
  data_encerramento: string | null;
};

const TAMANHO_PAGINA = 200;

// ==========================================
// PAGINA PROTEGIDA
// ==========================================

async function PaginaProtegida() {

  const gestor = await exigirPerfil("gestor");

  const supabase = await createClient();

  // ========================================
  // IDENTIFICAR VINCULOS DO GESTOR
  // ========================================

  const {
    data: vinculosGestor,
    error: vinculosError,
  } = await supabase
    .from("vinculos_escolares")
    .select("escola_id")
    .eq("perfil_id", gestor.id)
    .eq("funcao", "gestor")
    .eq("ativo", true);

  if (
    vinculosError ||
    !vinculosGestor?.length
  ) {
    redirect("/acesso-negado");
  }

  const escolasIds = [
    ...new Set(
      vinculosGestor.map(
        (vinculo) => vinculo.escola_id
      )
    ),
  ];

  // ========================================
  // CONSULTAR ESCOLAS AUTORIZADAS
  // ========================================

  const {
    data: escolas,
    error: escolasError,
  } = await supabase
    .from("escolas")
    .select("id, nome, codigo")
    .in("id", escolasIds)
    .eq("ativa", true)
    .order("nome");

  if (escolasError || !escolas?.length) {
    redirect("/acesso-negado");
  }

  const escolasAutorizadas = escolas.map(
    (escola) => escola.id
  );

  // ========================================
  // CONSULTAR ANOS LETIVOS E TURMAS
  // ========================================

  const [
    consultaAnos,
    consultaTurmas,
  ] = await Promise.all([

    supabase
      .from("anos_letivos")
      .select("id, escola_id, ano, ativo")
      .in("escola_id", escolasAutorizadas)
      .order("ano", { ascending: false }),

    supabase
      .from("turmas")
      .select(
        "id, escola_id, ano_letivo_id, nome, serie, ativa"
      )
      .in("escola_id", escolasAutorizadas)
      .order("serie")
      .order("nome"),

  ]);

  const anos = consultaAnos.data ?? [];
  const turmas = consultaTurmas.data ?? [];

  // ========================================
  // CONSULTAR MATRICULAS COM PAGINACAO
  // ========================================

  const matriculas: Matricula[] = [];

  let erroConsulta = Boolean(
    consultaAnos.error ||
    consultaTurmas.error
  );

  if (!erroConsulta) {

    let ultimoId: string | null = null;

    while (true) {

      const consulta = supabase
        .from("matriculas")
        .select(
          "id, aluno_id, escola_id, ano_letivo_id, turma_id, status, data_matricula, data_encerramento"
        )
        .in("escola_id", escolasAutorizadas)
        .order("id")
        .limit(TAMANHO_PAGINA);

      if (ultimoId) {
        consulta.gt("id", ultimoId);
      }

      const {
        data,
        error,
      } = await consulta;

      if (error || !data) {

        console.error(
          "ERRO CONSULTA MATRICULAS:",
          error?.code
        );

        erroConsulta = true;
        break;
      }

      if (data.length === 0) {
        break;
      }

      matriculas.push(...data);

      ultimoId = data[data.length - 1].id;
    }
  }

  // ========================================
  // IDENTIFICAR ALUNOS AUTORIZADOS
  // ========================================

  const alunosIds = [
    ...new Set(
      matriculas.map(
        (matricula) => matricula.aluno_id
      )
    ),
  ];

  const alunos: Aluno[] = [];

  // ========================================
  // CONSULTAR PERFIS EM LOTES
  // ========================================

  if (!erroConsulta) {

    for (
      let inicio = 0;
      inicio < alunosIds.length;
      inicio += 100
    ) {

      const lote = alunosIds.slice(
        inicio,
        inicio + 100
      );

      const {
        data,
        error,
      } = await supabase
        .from("perfis")
        .select("id, nome, ra, ativo")
        .in("id", lote)
        .eq("tipo", "aluno");

      if (error || !data) {

        console.error(
          "ERRO CONSULTA ALUNOS:",
          error?.code
        );

        erroConsulta = true;
        break;
      }

      alunos.push(...data);
    }
  }

  if (alunos.length !== alunosIds.length) {
    erroConsulta = true;
  }

  // ========================================
  // INTERFACE
  // ========================================

  return (

    <main className="min-h-screen bg-slate-950 p-6 text-white md:p-8">

      {/* CABECALHO */}

      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-amber-600 pb-6">

        <div>

          <h1 className="text-4xl font-bold text-amber-400">
            EduQuest
          </h1>

          <p className="mt-1 text-slate-400">
            Gerenciamento de alunos
          </p>

        </div>

        <BotaoSair />

      </header>

      {/* NAVEGACAO */}

      <nav className="mb-8 flex flex-wrap gap-3">

        <Link
          href="/painel/gestor"
          className="rounded-lg border border-slate-600 px-4 py-2 text-slate-300 hover:bg-slate-800"
        >
          Voltar ao painel
        </Link>

        <Link
          href="/painel/gestor/anos-letivos"
          className="rounded-lg border border-amber-600 px-4 py-2 text-amber-400 hover:bg-slate-800"
        >
          Anos letivos
        </Link>

        <Link
          href="/painel/gestor/turmas"
          className="rounded-lg border border-amber-600 px-4 py-2 text-amber-400 hover:bg-slate-800"
        >
          Turmas
        </Link>

        <Link
          href="/painel/gestor/professores"
          className="rounded-lg border border-amber-600 px-4 py-2 text-amber-400 hover:bg-slate-800"
        >
          Professores
        </Link>

        <Link
          href="/painel/gestor/tutores"
          className="rounded-lg border border-amber-600 px-4 py-2 text-amber-400 hover:bg-slate-800"
        >
          Tutoria
        </Link>

      </nav>

      {/* TRATAMENTO DE ERROS */}

      {erroConsulta ? (

        <section className="rounded-xl border border-red-700 bg-red-950 p-6">

          <h2 className="text-xl font-bold text-red-400">
            Erro ao consultar alunos
          </h2>

          <p className="mt-3 text-slate-300">
            Não foi possível consultar todos os dados
            escolares. Solicite uma verificação administrativa.
          </p>

        </section>

      ) : (

        escolas.map((escola) => {

          // DADOS DA INSTITUICAO

          const anosEscola = anos.filter(
            (ano) =>
              ano.escola_id === escola.id
          );

          const turmasEscola = turmas.filter(
            (turma) =>
              turma.escola_id === escola.id
          );

          const matriculasEscola =
            matriculas.filter(
              (matricula) =>
                matricula.escola_id === escola.id
            );

          const alunosEscolaIds = new Set(
            matriculasEscola.map(
              (matricula) =>
                matricula.aluno_id
            )
          );

          const alunosEscola = alunos.filter(
            (aluno) =>
              alunosEscolaIds.has(aluno.id)
          );

          // ANOS ATIVOS PARA CADASTRO

          const anosAtivos = anosEscola.filter(
            (ano) => ano.ativo
          );

          const anosAtivosIds = new Set(
            anosAtivos.map((ano) => ano.id)
          );

          // TURMAS ATIVAS PARA CADASTRO

          const turmasAtivas = turmasEscola.filter(
            (turma) =>
              turma.ativa &&
              anosAtivosIds.has(
                turma.ano_letivo_id
              )
          );

          return (

            <div
              key={escola.id}
              className="mb-10"
            >

              {/* IDENTIFICACAO INSTITUCIONAL */}

              <section className="mb-6 rounded-xl border border-amber-700 bg-slate-900 p-6">

                <div className="flex flex-wrap items-center justify-between gap-4">

                  <div>

                    <h2 className="text-2xl font-bold text-amber-400">
                      {escola.nome}
                    </h2>

                    <p className="mt-2 text-slate-400">
                      Código institucional:{" "}
                      {escola.codigo}
                    </p>

                  </div>

                  <span className="rounded-full bg-green-950 px-4 py-2 text-green-400">
                    Instituição ativa
                  </span>

                </div>

              </section>

              {/* CADASTRO INDIVIDUAL */}

              <FormularioAluno
                escolaId={escola.id}
                escolaNome={escola.nome}
                anosLetivos={anosAtivos}
                turmas={turmasAtivas}
              />

              {/* IMPORTACAO EM LOTE */}

              <section className="mb-6 rounded-xl border border-slate-700 bg-slate-900 p-6">

                <div className="flex flex-wrap items-center justify-between gap-4">

                  <div>

                    <h2 className="text-xl font-bold text-amber-400">
                      Importação em lote
                    </h2>

                    <p className="mt-2 text-sm text-slate-400">
                      Cadastro de alunos por planilha Excel.
                    </p>

                  </div>

                  <span className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-400">
                    Em desenvolvimento
                  </span>

                </div>

              </section>

              {/* LISTAGEM E HISTORICO */}

              <ListaAlunos
                alunos={alunosEscola}
                matriculas={matriculasEscola}
                anosLetivos={anosEscola}
                turmas={turmasEscola}
              />

            </div>

          );

        })

      )}

    </main>

  );
}

// ==========================================
// EXPORTACAO DA PAGINA
// ==========================================

export default function AlunosPage() {

  return (

    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 p-8 text-white">
          Carregando alunos...
        </main>
      }
    >

      <PaginaProtegida />

    </Suspense>

  );
}