"use client";

import { useState } from "react";

type Aluno = {
  id: string;
  nome: string;
  ra: string | null;
  ativo: boolean;
};

type Matricula = {
  id: string;
  aluno_id: string;
  ano_letivo_id: string;
  turma_id: string;
  status: string;
  data_matricula: string;
  data_encerramento: string | null;
};

type AnoLetivo = {
  id: string;
  ano: number;
};

type Turma = {
  id: string;
  nome: string;
  serie: number;
  ano_letivo_id: string;
};

type Props = {
  alunos: Aluno[];
  matriculas: Matricula[];
  anosLetivos: AnoLetivo[];
  turmas: Turma[];
};

const campo =
  "mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white";

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizarRA(ra: string) {
  return ra
    .replace(/[\s.\-]+/g, "")
    .toUpperCase();
}

function formatarData(data: string | null) {
  if (!data) return "Não informada";

  const partes = data.split("-");

  if (partes.length !== 3) return data;

  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

export default function ListaAlunos({
  alunos,
  matriculas,
  anosLetivos,
  turmas,
}: Props) {

  const [pesquisa, setPesquisa] = useState("");
  const [anoFiltro, setAnoFiltro] = useState("");
  const [turmaFiltro, setTurmaFiltro] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");

  const turmasDisponiveis = turmas.filter(
    (turma) =>
      !anoFiltro ||
      turma.ano_letivo_id === anoFiltro
  );

  const matriculasAtivas = matriculas.filter(
    (matricula) => matricula.status === "ativa"
  );

  const alunosAtivos = alunos.filter(
    (aluno) =>
      aluno.ativo &&
      matriculasAtivas.some(
        (matricula) =>
          matricula.aluno_id === aluno.id
      )
  ).length;

  const indicadores = [
    {
      titulo: "Alunos cadastrados",
      valor: alunos.length,
      cor: "text-amber-400",
    },
    {
      titulo: "Alunos ativos",
      valor: alunosAtivos,
      cor: "text-green-400",
    },
    {
      titulo: "Matrículas ativas",
      valor: matriculasAtivas.length,
      cor: "text-blue-400",
    },
    {
      titulo: "Matrículas encerradas",
      valor:
        matriculas.length -
        matriculasAtivas.length,
      cor: "text-slate-300",
    },
  ];

  const situacoes = [
    ...new Set(
      matriculas.map(
        (matricula) => matricula.status
      )
    ),
  ].sort();

  // FILTRAR MATRICULAS

  const matriculasFiltradas = matriculas.filter(
    (matricula) =>
      (!anoFiltro ||
        matricula.ano_letivo_id === anoFiltro) &&
      (!turmaFiltro ||
        matricula.turma_id === turmaFiltro) &&
      (!statusFiltro ||
        matricula.status === statusFiltro)
  );

  const alunosFiltrados = alunos
    .filter((aluno) => {

      const termo = normalizar(pesquisa);
      const termoRA = normalizarRA(pesquisa);

      const correspondePesquisa =
        !termo ||
        normalizar(aluno.nome).includes(termo) ||
        (
          termoRA.length > 0 &&
          normalizarRA(aluno.ra ?? "")
            .includes(termoRA)
        );

      const correspondeMatricula =
        matriculasFiltradas.some(
          (matricula) =>
            matricula.aluno_id === aluno.id
        );

      return (
        correspondePesquisa &&
        correspondeMatricula
      );
    })
    .sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR")
    );

  function limparFiltros() {
    setPesquisa("");
    setAnoFiltro("");
    setTurmaFiltro("");
    setStatusFiltro("");
  }

  return (

    <section className="rounded-xl border border-slate-700 bg-slate-900 p-6">

      <h2 className="mb-6 text-2xl font-bold text-amber-400">
        Corpo discente
      </h2>

      {/* INDICADORES */}

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {indicadores.map((item) => (

          <article
            key={item.titulo}
            className="rounded-xl border border-slate-700 bg-slate-950 p-5"
          >

            <p className="text-sm text-slate-400">
              {item.titulo}
            </p>

            <p className={`mt-3 text-3xl font-bold ${item.cor}`}>
              {item.valor}
            </p>

          </article>

        ))}

      </div>

      {/* FILTROS */}

      <div className="mb-6 rounded-xl border border-slate-700 bg-slate-950 p-5">

        <h3 className="mb-4 font-bold text-amber-400">
          Pesquisar alunos
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">

          <label>

            Nome ou RA

            <input
              type="search"
              value={pesquisa}
              onChange={(e) =>
                setPesquisa(e.target.value)
              }
              placeholder="Pesquisar aluno..."
              className={campo}
            />

          </label>

          <label>

            Ano letivo

            <select
              value={anoFiltro}
              onChange={(e) => {
                setAnoFiltro(e.target.value);
                setTurmaFiltro("");
              }}
              className={campo}
            >

              <option value="">
                Todos os anos
              </option>

              {anosLetivos.map((ano) => (

                <option
                  key={ano.id}
                  value={ano.id}
                >
                  {ano.ano}
                </option>

              ))}

            </select>

          </label>

          <label>

            Turma

            <select
              value={turmaFiltro}
              onChange={(e) =>
                setTurmaFiltro(e.target.value)
              }
              className={campo}
            >

              <option value="">
                Todas as turmas
              </option>

              {turmasDisponiveis.map((turma) => {

                const ano = anosLetivos.find(
                  (item) =>
                    item.id === turma.ano_letivo_id
                );

                return (

                  <option
                    key={turma.id}
                    value={turma.id}
                  >
                    {turma.nome} - {ano?.ano ?? ""}
                  </option>

                );

              })}

            </select>

          </label>

          <label>

            Situação da matrícula

            <select
              value={statusFiltro}
              onChange={(e) =>
                setStatusFiltro(e.target.value)
              }
              className={campo}
            >

              <option value="">
                Todas as situações
              </option>

              {situacoes.map((status) => (

                <option
                  key={status}
                  value={status}
                >
                  {status.charAt(0).toUpperCase() +
                    status.slice(1)}
                </option>

              ))}

            </select>

          </label>

        </div>

        <button
          type="button"
          onClick={limparFiltros}
          className="mt-5 rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
        >
          Limpar filtros
        </button>

      </div>

      <p className="mb-5 text-sm text-slate-400">
        {alunosFiltrados.length} aluno(s) encontrado(s).
      </p>

      {/* LISTAGEM */}

      {alunosFiltrados.length === 0 ? (

        <div className="rounded-xl border border-dashed border-slate-600 p-10 text-center">

          <h3 className="text-xl font-bold text-slate-300">
            Nenhum aluno encontrado
          </h3>

          <p className="mt-3 text-slate-400">
            Cadastre um novo aluno ou revise os filtros.
          </p>

        </div>

      ) : (

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">

          {alunosFiltrados.map((aluno) => {

            const matriculasAluno =
              matriculasFiltradas
                .filter(
                  (matricula) =>
                    matricula.aluno_id === aluno.id
                )
                .sort((a, b) =>
                  b.data_matricula.localeCompare(
                    a.data_matricula
                  )
                );

            const iniciais = aluno.nome
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((parte) =>
                parte.charAt(0).toUpperCase()
              )
              .join("");

            return (

              <article
                key={aluno.id}
                className="rounded-xl border border-slate-700 bg-slate-950 p-5"
              >

                {/* IDENTIFICACAO */}

                <div className="flex flex-wrap items-center gap-4">

                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-amber-700 bg-slate-800 text-xl font-bold text-amber-400">

                    {iniciais}

                  </div>

                  <div className="min-w-0 flex-1">

                    <h3 className="break-words text-xl font-bold text-amber-400">
                      {aluno.nome}
                    </h3>

                    <p className="mt-1 text-sm text-slate-400">
                      RA: {aluno.ra ?? "Não informado"}
                    </p>

                  </div>

                  <span
                    className={
                      aluno.ativo
                        ? "rounded-full bg-green-950 px-3 py-1 text-sm text-green-400"
                        : "rounded-full bg-red-950 px-3 py-1 text-sm text-red-400"
                    }
                  >
                    {aluno.ativo
                      ? "Perfil ativo"
                      : "Perfil inativo"}
                  </span>

                </div>

                {/* MATRICULAS */}

                <div className="mt-5 space-y-3 border-t border-slate-700 pt-4">

                  <h4 className="font-bold text-amber-400">
                    Matrículas escolares
                  </h4>

                  {matriculasAluno.map((matricula) => {

                    const turma = turmas.find(
                      (item) =>
                        item.id === matricula.turma_id
                    );

                    const ano = anosLetivos.find(
                      (item) =>
                        item.id === matricula.ano_letivo_id
                    );

                    return (

                      <div
                        key={matricula.id}
                        className="rounded-lg border border-slate-700 bg-slate-900 p-4"
                      >

                        <div className="flex flex-wrap items-center justify-between gap-2">

                          <p className="font-bold text-slate-200">
                            {turma?.nome ?? "Turma indisponível"}
                            {" - "}
                            {ano?.ano ?? "Ano indisponível"}
                          </p>

                          <span
                            className={
                              matricula.status === "ativa"
                                ? "text-sm text-green-400"
                                : "text-sm text-amber-400"
                            }
                          >
                            {matricula.status}
                          </span>

                        </div>

                        <p className="mt-3 text-sm text-slate-400">
                          Matrícula:{" "}
                          {formatarData(
                            matricula.data_matricula
                          )}
                        </p>

                        {matricula.data_encerramento && (

                          <p className="mt-1 text-sm text-slate-400">
                            Encerramento:{" "}
                            {formatarData(
                              matricula.data_encerramento
                            )}
                          </p>

                        )}

                      </div>

                    );

                  })}

                </div>

              </article>

            );

          })}

        </div>

      )}

    </section>

  );
}
