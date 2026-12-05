"use client";

import { useState } from "react";

import {
  baixarModeloAlunos,
  lerPlanilhaAlunos,
  LIMITE_ALUNOS_IMPORTACAO,
  type ResultadoImportacao,
  type TurmaImportacao,
} from "@/src/lib/importacao-alunos";

// ==========================================
// TIPOS
// ==========================================

type AnoLetivo = {
  id: string;
  ano: number;
};

type Props = {
  escolaId: string;
  escolaNome: string;
  anosLetivos: AnoLetivo[];
  turmas: TurmaImportacao[];
};

type RegistroValidado = {
  linha: number;
  valido: boolean;
  erros: string[];
};

type ResultadoServidor = {
  sucesso: boolean;
  mensagem: string;
  total: number;
  validos: number;
  invalidos: number;
  alunos: RegistroValidado[];
};

// ==========================================
// COMPONENTE
// ==========================================

export default function ImportacaoAlunos({
  escolaId,
  escolaNome,
  anosLetivos,
  turmas,
}: Props) {

  const [anoLetivoId, setAnoLetivoId] =
    useState("");

  const [arquivo, setArquivo] =
    useState<File | null>(null);

  const [baixando, setBaixando] =
    useState(false);

  const [processando, setProcessando] =
    useState(false);

  const [validando, setValidando] =
    useState(false);

  const [mensagem, setMensagem] =
    useState("");

  const [resultado, setResultado] =
    useState<ResultadoImportacao | null>(null);

  const [resultadoServidor, setResultadoServidor] =
    useState<ResultadoServidor | null>(null);

  const [versaoArquivo, setVersaoArquivo] =
    useState(0);

  const ocupado = processando || validando;

  const turmasDisponiveis = turmas.filter(
    (turma) =>
      turma.ano_letivo_id === anoLetivoId
  );

  // ========================================
  // BAIXAR PLANILHA MODELO
  // ========================================

  async function baixarPlanilha() {

    if (baixando || ocupado) return;

    setBaixando(true);
    setMensagem("");

    try {

      await baixarModeloAlunos();

      setMensagem(
        "Planilha modelo gerada com sucesso."
      );

    } catch {

      setMensagem(
        "Não foi possível gerar a planilha."
      );

    } finally {

      setBaixando(false);

    }

  }

  // ========================================
  // LIMPAR IMPORTACAO
  // ========================================

  function limparImportacao() {

    setArquivo(null);
    setResultado(null);
    setResultadoServidor(null);
    setMensagem("");

    setVersaoArquivo(
      (versao) => versao + 1
    );

  }

  // ========================================
  // ANALISAR PLANILHA LOCALMENTE
  // ========================================

  async function analisarPlanilha() {

    if (
      !arquivo ||
      !anoLetivoId ||
      ocupado
    ) {
      return;
    }

    setProcessando(true);
    setResultado(null);
    setResultadoServidor(null);
    setMensagem("");

    try {

      const analise =
        await lerPlanilhaAlunos(
          arquivo,
          anoLetivoId,
          turmas
        );

      setResultado(analise);

      setMensagem(
        "Análise local concluída. Nenhum aluno foi cadastrado."
      );

    } catch (erro) {

      setMensagem(
        erro instanceof Error
          ? erro.message
          : "Não foi possível analisar a planilha."
      );

    } finally {

      setArquivo(null);

      setVersaoArquivo(
        (versao) => versao + 1
      );

      setProcessando(false);

    }

  }

  // ========================================
  // VALIDAR REGISTROS NO SERVIDOR
  // ========================================

  async function validarNoServidor() {

    if (
      !resultado ||
      !anoLetivoId ||
      ocupado
    ) {
      return;
    }

    const alunosValidos =
      resultado.alunos
        .filter(
          (aluno) =>
            aluno.valido &&
            aluno.turmaId !== null
        )
        .map((aluno) => ({
          linha: aluno.linha,
          ra: aluno.ra,
          nome: aluno.nome,
          turmaId: aluno.turmaId,
        }));

    if (alunosValidos.length === 0) {

      setMensagem(
        "Não existem registros válidos para analisar."
      );

      return;

    }

    setValidando(true);
    setResultadoServidor(null);
    setMensagem("");

    try {

      const resposta = await fetch(
        "/api/alunos/validar",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            escolaId,
            anoLetivoId,
            alunos: alunosValidos,
          }),
        }
      );

      if (resposta.status === 401) {

        setMensagem(
          "Sua sessão expirou. Entre novamente no sistema."
        );

        return;

      }

      if (resposta.status === 403) {

        setMensagem(
          "Você não possui autorização para esta operação."
        );

        return;

      }

      const dados = await resposta.json();

      if (
        !resposta.ok ||
        dados.sucesso !== true
      ) {

        setMensagem(
          "Não foi possível concluir a pré-validação institucional."
        );

        return;

      }

      if (
        !Array.isArray(dados.alunos) ||
        dados.alunos.length !== alunosValidos.length ||
        dados.total !== alunosValidos.length
      ) {

        throw new Error(
          "Resposta incompleta do servidor."
        );

      }

      const linhasEsperadas = new Set(
        alunosValidos.map(
          (aluno) => aluno.linha
        )
      );

      const linhasRecebidas =
        new Set<number>();

      for (const aluno of dados.alunos) {

        if (
          !aluno ||
          !linhasEsperadas.has(aluno.linha) ||
          linhasRecebidas.has(aluno.linha) ||
          typeof aluno.valido !== "boolean" ||
          !Array.isArray(aluno.erros) ||
          !aluno.erros.every(
            (erro: unknown) =>
              typeof erro === "string"
          )
        ) {

          throw new Error(
            "Resposta inválida do servidor."
          );

        }

        linhasRecebidas.add(aluno.linha);

      }

      const quantidadeValidos =
        dados.alunos.filter(
          (aluno: RegistroValidado) =>
            aluno.valido
        ).length;

      if (
        dados.validos !== quantidadeValidos ||
        dados.invalidos !==
          dados.total - quantidadeValidos
      ) {

        throw new Error(
          "Contadores inconsistentes."
        );

      }

      setResultadoServidor(dados);

      setMensagem(
        "Pré-validação institucional concluída. Nenhuma conta foi criada."
      );

    } catch {

      setMensagem(
        "Falha na comunicação com o servidor."
      );

    } finally {

      setValidando(false);

    }

  }

  // ========================================
  // INTERFACE
  // ========================================

  return (

    <section className="mb-6 rounded-xl border border-slate-700 bg-slate-900 p-6">

      <h2 className="text-xl font-bold text-amber-400">
        Importação em lote
      </h2>

      <p className="mt-2 text-sm text-slate-400">
        {escolaNome}
      </p>

      <div className="mt-6 space-y-5">

        {/* ANO LETIVO */}

        <label className="block">

          Ano letivo

          <select
            value={anoLetivoId}
            disabled={ocupado}
            onChange={(e) => {

              setAnoLetivoId(e.target.value);
              limparImportacao();

            }}
            className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
          >

            <option value="">
              Selecione o ano letivo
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

        {/* TURMAS DISPONIVEIS */}

        {anoLetivoId && (

          <div className="rounded-lg border border-slate-700 bg-slate-950 p-4">

            <h3 className="font-bold text-amber-400">
              Turmas disponíveis
            </h3>

            {turmasDisponiveis.length === 0 ? (

              <p className="mt-2 text-sm text-amber-400">
                Nenhuma turma ativa disponível.
              </p>

            ) : (

              <div className="mt-3 flex flex-wrap gap-2">

                {turmasDisponiveis.map((turma) => (

                  <span
                    key={turma.id}
                    className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
                  >
                    {turma.nome}
                  </span>

                ))}

              </div>

            )}

          </div>

        )}

        {/* PLANILHA MODELO */}

        <div className="rounded-xl border border-green-800 bg-slate-950 p-5">

          <h3 className="font-bold text-green-400">
            Planilha padrão EduQuest
          </h3>

          <div className="mt-3 space-y-2 text-sm text-slate-300">

            <p>
              Colunas: RA, Nome, Série, Turma e Senha.
            </p>

            <p>
              Limite de {LIMITE_ALUNOS_IMPORTACAO} alunos
              por importação.
            </p>

            <p>
              Preserve os zeros à esquerda do RA.
            </p>

            <p>
              Utilize senhas com pelo menos
              12 caracteres e até 72 bytes.
            </p>

          </div>

          <button
            type="button"
            disabled={baixando || ocupado}
            onClick={baixarPlanilha}
            className="mt-5 rounded-lg bg-green-700 px-5 py-3 font-bold text-white hover:bg-green-600 disabled:opacity-50"
          >

            {baixando
              ? "Gerando planilha..."
              : "Baixar planilha modelo (.xlsx)"}

          </button>

        </div>

        {/* SELECIONAR ARQUIVO */}

        <div className="rounded-xl border border-dashed border-slate-600 bg-slate-950 p-6">

          <h3 className="font-bold text-slate-200">
            Importar arquivo Excel
          </h3>

          <p className="mt-2 text-sm text-slate-400">
            Utilize dados fictícios durante os testes.
          </p>

          <input
            key={versaoArquivo}
            type="file"
            accept=".xlsx"
            disabled={ocupado || !anoLetivoId}
            onChange={(e) => {

              setArquivo(
                e.target.files?.[0] ?? null
              );

              setResultado(null);
              setResultadoServidor(null);
              setMensagem("");

            }}
            className="mt-5 block w-full text-sm text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-700 file:px-4 file:py-3 file:text-white"
          />

          {arquivo && (

            <p className="mt-3 break-all text-sm text-green-400">
              Arquivo selecionado: {arquivo.name}
            </p>

          )}

          <button
            type="button"
            disabled={
              !arquivo ||
              !anoLetivoId ||
              ocupado
            }
            onClick={analisarPlanilha}
            className="mt-5 rounded-lg bg-amber-500 px-5 py-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
          >

            {processando
              ? "Analisando planilha..."
              : "Analisar planilha"}

          </button>

        </div>

        {/* RESULTADO LOCAL */}

        {resultado && (

          <div className="space-y-5">

            <h3 className="text-lg font-bold text-amber-400">
              Resultado da análise
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

              <div className="rounded-lg border border-slate-700 bg-slate-950 p-4">

                <p className="text-sm text-slate-400">
                  Total de registros
                </p>

                <p className="text-3xl font-bold text-white">
                  {resultado.total}
                </p>

              </div>

              <div className="rounded-lg border border-green-800 bg-slate-950 p-4">

                <p className="text-sm text-green-400">
                  Válidos localmente
                </p>

                <p className="text-3xl font-bold text-green-400">
                  {resultado.validos}
                </p>

              </div>

              <div className="rounded-lg border border-red-800 bg-slate-950 p-4">

                <p className="text-sm text-red-400">
                  Com erros
                </p>

                <p className="text-3xl font-bold text-red-400">
                  {resultado.invalidos}
                </p>

              </div>

            </div>

            {/* TABELA DOS ALUNOS */}

            <div className="overflow-x-auto rounded-lg border border-slate-700">

              <table className="w-full text-left text-sm">

                <thead className="bg-slate-800 text-slate-300">

                  <tr>

                    <th className="p-3">Linha</th>
                    <th className="p-3">RA</th>
                    <th className="p-3">Nome</th>
                    <th className="p-3">Turma</th>
                    <th className="p-3">Situação</th>

                  </tr>

                </thead>

                <tbody>

                  {resultado.alunos.map((aluno) => {

                    const validacaoServidor =
                      resultadoServidor?.alunos.find(
                        (item) =>
                          item.linha === aluno.linha
                      );

                    return (

                      <tr
                        key={aluno.linha}
                        className="border-t border-slate-700"
                      >

                        <td className="p-3">
                          {aluno.linha}
                        </td>

                        <td className="p-3">
                          {aluno.ra || "—"}
                        </td>

                        <td className="p-3">
                          {aluno.nome || "—"}
                        </td>

                        <td className="p-3">
                          {aluno.turma || "—"}
                        </td>

                        <td className="p-3">

                          {!aluno.valido ? (

                            <div className="space-y-1 text-red-400">

                              {aluno.erros.map(
                                (erro, indice) => (

                                  <p key={indice}>
                                    {erro}
                                  </p>

                                )
                              )}

                            </div>

                          ) : validacaoServidor ? (

                            validacaoServidor.valido ? (

                              <span className="font-bold text-green-400">
                                Pré-validado no servidor
                              </span>

                            ) : (

                              <div className="space-y-1 text-red-400">

                                {validacaoServidor.erros.map(
                                  (erro, indice) => (

                                    <p key={indice}>
                                      {erro}
                                    </p>

                                  )
                                )}

                              </div>

                            )

                          ) : (

                            <span className="font-bold text-green-400">
                              Válido localmente
                            </span>

                          )}

                        </td>

                      </tr>

                    );

                  })}

                </tbody>

              </table>

            </div>

            {/* VALIDACAO INSTITUCIONAL */}

            <div className="rounded-xl border border-blue-800 bg-slate-950 p-5">

              <h3 className="font-bold text-blue-400">
                Validação institucional
              </h3>

              <p className="mt-2 text-sm text-slate-400">
                Verifique a autorização institucional,
                o ano letivo e as turmas no servidor.
              </p>

              <button
                type="button"
                disabled={
                  ocupado ||
                  resultado.validos === 0
                }
                onClick={validarNoServidor}
                className="mt-5 rounded-lg bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-600 disabled:opacity-40"
              >

                {validando
                  ? "Validando no servidor..."
                  : resultadoServidor
                    ? "Validar novamente"
                    : "Validar no servidor"}

              </button>

            </div>

            {/* RESULTADO DO SERVIDOR */}

            {resultadoServidor && (

              <div className="rounded-xl border border-green-800 bg-slate-950 p-5">

                <h3 className="font-bold text-green-400">
                  Pré-validação institucional concluída
                </h3>

                <div className="mt-4 space-y-2 text-sm">

                  <p>
                    Registros enviados: {resultadoServidor.total}
                  </p>

                  <p className="text-green-400">
                    Pré-validados: {resultadoServidor.validos}
                  </p>

                  <p className="text-red-400">
                    Rejeitados pelo servidor: {resultadoServidor.invalidos}
                  </p>

                  <p className="text-red-400">
                    Rejeitados localmente: {resultado.invalidos}
                  </p>

                  <p>
                    Contas criadas: 0
                  </p>

                </div>

                <button
                  type="button"
                  disabled
                  className="mt-5 rounded-lg bg-slate-700 px-5 py-3 font-bold text-slate-400 opacity-60"
                >

                  Confirmar cadastro de {resultadoServidor.validos} alunos

                </button>

                <p className="mt-3 text-sm text-slate-400">
                  Cadastro em lote em desenvolvimento.
                </p>

              </div>

            )}

            {/* AVISO DE SEGURANCA */}

            <div className="rounded-lg border border-amber-800 bg-slate-950 p-4 text-sm text-amber-300">

              A disponibilidade definitiva dos RAs
              ainda não foi verificada.
              Nenhuma conta ou matrícula foi criada.

            </div>

            <button
              type="button"
              disabled={ocupado}
              onClick={limparImportacao}
              className="rounded-lg border border-slate-600 px-5 py-3 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              Limpar análise
            </button>

          </div>

        )}

        {/* MENSAGEM */}

        {mensagem && (

          <p
            role="status"
            className="text-sm text-slate-300"
          >
            {mensagem}
          </p>

        )}

      </div>

    </section>

  );

}
