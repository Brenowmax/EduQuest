"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";

import {
  baixarModeloAlunos,
  lerPlanilhaAlunos,
  prepararCadastroAlunos,
  LIMITE_ALUNOS_IMPORTACAO,
  type ResultadoImportacao,
  type TurmaImportacao,
  type RegistroCadastro,
  type RegistroValidado,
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

type ResultadoServidor = {
  sucesso: boolean;
  total: number;
  validos: number;
  invalidos: number;
  alunos: RegistroValidado[];
};

type Situacao =
  | "cadastrado"
  | "rejeitado"
  | "incerto"
  | "interrompido"
  | "nao_processado";

type ResultadoRegistro = {
  linha: number;
  situacao: Situacao;
  mensagem: string;
};

type Relatorio = {
  sucesso: boolean;
  concluida: boolean;
  total: number;
  cadastrados: number;
  rejeitados: number;
  incertos: number;
  interrompidos: number;
  naoProcessados: number;
  alunos: ResultadoRegistro[];
  mensagem: string;
};

const SITUACOES: Situacao[] = [
  "cadastrado",
  "rejeitado",
  "incerto",
  "interrompido",
  "nao_processado",
];

const ROTULOS: Record<Situacao, string> = {
  cadastrado: "Cadastrado",
  rejeitado: "Rejeitado",
  incerto: "Resultado incerto",
  interrompido: "Interrompido",
  nao_processado: "Não processado",
};

const ESTILO_BOTAO =
  "mt-4 rounded-lg px-5 py-3 font-bold disabled:opacity-40 disabled:cursor-not-allowed";

// ==========================================
// COMPONENTE
// ==========================================

export default function ImportacaoAlunos({
  escolaId,
  escolaNome,
  anosLetivos,
  turmas,
}: Props) {

  const router = useRouter();

  const operacaoAtiva = useRef(false);

  const [anoLetivoId, setAnoLetivoId] =
    useState("");

  const [arquivo, setArquivo] =
    useState<File | null>(null);

  const [versaoArquivo, setVersaoArquivo] =
    useState(0);

  const [etapa, setEtapa] =
    useState<
      "livre" |
      "baixando" |
      "analisando" |
      "validando" |
      "importando"
    >("livre");

  const [mensagem, setMensagem] =
    useState("");

  const [resultado, setResultado] =
    useState<ResultadoImportacao | null>(null);

  const [resultadoServidor, setResultadoServidor] =
    useState<ResultadoServidor | null>(null);

  const [relatorio, setRelatorio] =
    useState<Relatorio | null>(null);

  const [confirmado, setConfirmado] =
    useState(false);

  const [tentativaFinalizada, setTentativaFinalizada] =
    useState(false);

  const ocupado = etapa !== "livre";

  const turmasDisponiveis = turmas.filter(
    (turma) =>
      turma.ano_letivo_id === anoLetivoId
  );

  // ========================================
  // CONTROLAR OPERACOES
  // ========================================

  function iniciarOperacao(
    novaEtapa: Exclude<typeof etapa, "livre">
  ): boolean {

    if (operacaoAtiva.current) {
      return false;
    }

    operacaoAtiva.current = true;
    setEtapa(novaEtapa);
    setMensagem("");

    return true;

  }

  function encerrarOperacao() {

    operacaoAtiva.current = false;
    setEtapa("livre");

  }

  function limparImportacao() {

    if (operacaoAtiva.current) return;

    setArquivo(null);
    setResultado(null);
    setResultadoServidor(null);
    setRelatorio(null);
    setConfirmado(false);
    setTentativaFinalizada(false);
    setMensagem("");

    setVersaoArquivo(
      (versao) => versao + 1
    );

  }

  // ========================================
  // BAIXAR PLANILHA
  // ========================================

  async function baixarPlanilha() {

    if (!iniciarOperacao("baixando")) return;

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

      encerrarOperacao();

    }

  }

  // ========================================
  // ANALISAR PLANILHA
  // ========================================

  async function analisarPlanilha() {

    if (
      !arquivo ||
      !anoLetivoId ||
      !iniciarOperacao("analisando")
    ) {
      return;
    }

    setResultado(null);
    setResultadoServidor(null);
    setRelatorio(null);
    setConfirmado(false);
    setTentativaFinalizada(false);

    try {

      const analise = await lerPlanilhaAlunos(
        arquivo,
        anoLetivoId,
        turmas
      );

      setResultado(analise);

      setMensagem(
        "Análise local concluída."
      );

    } catch {

      setMensagem(
        "Não foi possível analisar a planilha. Confira os cabeçalhos, o formato e os limites do arquivo."
      );

    } finally {

      encerrarOperacao();

    }

  }

  // ========================================
  // VALIDAR NO SERVIDOR
  // ========================================

  async function validarNoServidor() {

    if (
      !resultado ||
      tentativaFinalizada ||
      !iniciarOperacao("validando")
    ) {
      return;
    }

    setResultadoServidor(null);
    setConfirmado(false);

    try {

      const alunos = resultado.alunos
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

      if (alunos.length === 0) {

        setMensagem(
          "Não existem registros válidos."
        );

        return;

      }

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
            alunos,
          }),
        }
      );

      if (resposta.status === 401) {

        setMensagem(
          "Sua sessão expirou. Entre novamente."
        );

        return;

      }

      if (resposta.status === 403) {

        setMensagem(
          "Operação não autorizada."
        );

        return;

      }

      const dados = await resposta.json();

      if (
        !resposta.ok ||
        dados.sucesso !== true ||
        !Array.isArray(dados.alunos) ||
        dados.alunos.length !== alunos.length ||
        dados.total !== alunos.length
      ) {

        throw new Error(
          "Resposta inválida do servidor."
        );

      }

      const esperadas = new Set(
        alunos.map((aluno) => aluno.linha)
      );

      const recebidas = new Set<number>();

      for (const aluno of dados.alunos) {

        if (
          !aluno ||
          !esperadas.has(aluno.linha) ||
          recebidas.has(aluno.linha) ||
          typeof aluno.valido !== "boolean" ||
          !Array.isArray(aluno.erros) ||
          !aluno.erros.every(
            (erro: unknown) =>
              typeof erro === "string"
          )
        ) {

          throw new Error(
            "Resposta inválida."
          );

        }

        recebidas.add(aluno.linha);

      }

      const validos = dados.alunos.filter(
        (aluno: RegistroValidado) =>
          aluno.valido
      ).length;

      if (
        dados.validos !== validos ||
        dados.invalidos !== alunos.length - validos
      ) {

        throw new Error(
          "Contadores inconsistentes."
        );

      }

      setResultadoServidor(dados);

      setMensagem(
        "Pré-validação institucional concluída."
      );

    } catch {

      setMensagem(
        "Não foi possível validar os registros no servidor."
      );

    } finally {

      encerrarOperacao();

    }

  }

  // ========================================
  // CADASTRO EFETIVO
  // ========================================

  async function importarAlunos() {

    if (
      !arquivo ||
      !resultado ||
      !resultadoServidor ||
      !confirmado ||
      tentativaFinalizada ||
      resultadoServidor.validos === 0 ||
      !iniciarOperacao("importando")
    ) {
      return;
    }

    let registros: RegistroCadastro[] = [];
    let requisicaoEnviada = false;

    setRelatorio(null);

    try {

      const linhasAprovadas =
        resultadoServidor.alunos
          .filter((aluno) => aluno.valido)
          .map((aluno) => aluno.linha);

      registros = await prepararCadastroAlunos(
        arquivo,
        anoLetivoId,
        turmas,
        resultado,
        linhasAprovadas
      );

      requisicaoEnviada = true;

      setTentativaFinalizada(true);

      const resposta = await fetch(
        "/api/alunos/importar",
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
            confirmado: true,
            alunos: registros,
          }),
        }
      );

      if (resposta.status === 409) {

        setMensagem(
          "Não foi possível iniciar a importação. Pode existir outra importação em andamento. Verifique antes de tentar novamente."
        );

        return;

      }

      if (
        resposta.status === 401 ||
        resposta.status === 403
      ) {

        setMensagem(
          "Sessão inválida ou operação não autorizada. Nenhum cadastro foi iniciado por esta solicitação."
        );

        return;

      }

      const dados = await resposta.json();

      if (
        !resposta.ok ||
        dados.sucesso !== true ||
        typeof dados.concluida !== "boolean" ||
        dados.total !== registros.length ||
        !Array.isArray(dados.alunos) ||
        dados.alunos.length !== registros.length
      ) {

        throw new Error(
          "Não foi possível confirmar o relatório."
        );

      }

      const esperadas = new Set(
        registros.map((aluno) => aluno.linha)
      );

      const recebidas = new Set<number>();

      for (const aluno of dados.alunos) {

        if (
          !aluno ||
          !esperadas.has(aluno.linha) ||
          recebidas.has(aluno.linha) ||
          !SITUACOES.includes(aluno.situacao) ||
          typeof aluno.mensagem !== "string"
        ) {

          throw new Error(
            "Relatório inválido."
          );

        }

        recebidas.add(aluno.linha);

      }

      const contar = (situacao: Situacao) =>
        dados.alunos.filter(
          (aluno: ResultadoRegistro) =>
            aluno.situacao === situacao
        ).length;

      if (
        dados.cadastrados !== contar("cadastrado") ||
        dados.rejeitados !== contar("rejeitado") ||
        dados.incertos !== contar("incerto") ||
        dados.interrompidos !== contar("interrompido") ||
        dados.naoProcessados !== contar("nao_processado")
      ) {

        throw new Error(
          "Contadores inconsistentes."
        );

      }

      setRelatorio(dados);

      setMensagem(
        dados.concluida
          ? "Processamento concluído. Consulte o relatório."
          : "Importação interrompida. Consulte o relatório antes de repetir a operação."
      );

      router.refresh();

    } catch {

      setMensagem(
        requisicaoEnviada
          ? "Não foi possível confirmar o resultado da importação. Verifique os cadastros antes de repetir a operação."
          : "Não foi possível preparar os registros. Analise novamente a planilha."
      );

    } finally {

      for (const registro of registros) {
        registro.senha = "";
      }

      if (requisicaoEnviada) {

        setArquivo(null);
        setConfirmado(false);

        setVersaoArquivo(
          (versao) => versao + 1
        );

      }

      encerrarOperacao();

    }

  }

  // ========================================
  // INTERFACE
  // ========================================

  return (

    <section className="mb-6 space-y-5 rounded-xl border border-slate-700 bg-slate-900 p-6">

      <div>

        <h2 className="text-xl font-bold text-amber-400">
          Importação em lote
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          {escolaNome}
        </p>

      </div>

      {/* ANO LETIVO */}

      <label className="block">

        Ano letivo

        <select
          value={anoLetivoId}
          disabled={ocupado}
          onChange={(e) => {

            limparImportacao();
            setAnoLetivoId(e.target.value);

          }}
          className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
        >

          <option value="">
            Selecione o ano letivo
          </option>

          {anosLetivos.map((ano) => (

            <option key={ano.id} value={ano.id}>
              {ano.ano}
            </option>

          ))}

        </select>

      </label>

      {/* TURMAS */}

      {anoLetivoId && (

        <div className="rounded-lg border border-slate-700 bg-slate-950 p-4">

          <h3 className="font-bold text-amber-400">
            Turmas disponíveis
          </h3>

          <div className="mt-3 flex flex-wrap gap-2">

            {turmasDisponiveis.length === 0 && (

              <p className="text-sm text-amber-400">
                Nenhuma turma ativa disponível.
              </p>

            )}

            {turmasDisponiveis.map((turma) => (

              <span
                key={turma.id}
                className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
              >
                {turma.nome}
              </span>

            ))}

          </div>

        </div>

      )}

      {/* PLANILHA MODELO */}

      <div className="rounded-xl border border-green-800 bg-slate-950 p-5">

        <h3 className="font-bold text-green-400">
          Planilha padrão EduQuest
        </h3>

        <div className="mt-3 space-y-2 text-sm text-slate-300">

          <p>Colunas: RA, Nome, Série, Turma e Senha.</p>

          <p>
            Limite de {LIMITE_ALUNOS_IMPORTACAO} alunos.
          </p>

          <p>Preserve os zeros à esquerda do RA.</p>

          <p>Senhas entre 12 caracteres e 72 bytes.</p>

        </div>

        <button
          type="button"
          disabled={ocupado}
          onClick={baixarPlanilha}
          className={`${ESTILO_BOTAO} bg-green-700 text-white hover:bg-green-600`}
        >

          {etapa === "baixando"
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
          Utilize somente dados fictícios durante os testes.
        </p>

        <input
          key={versaoArquivo}
          type="file"
          accept=".xlsx"
          disabled={ocupado || !anoLetivoId || tentativaFinalizada}
          onChange={(e) => {

            setArquivo(e.target.files?.[0] ?? null);
            setResultado(null);
            setResultadoServidor(null);
            setRelatorio(null);
            setConfirmado(false);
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
            ocupado ||
            !arquivo ||
            !anoLetivoId ||
            tentativaFinalizada
          }
          onClick={analisarPlanilha}
          className={`${ESTILO_BOTAO} bg-amber-500 text-slate-950 hover:bg-amber-400`}
        >

          {etapa === "analisando"
            ? "Analisando..."
            : "Analisar planilha"}

        </button>

      </div>

      {/* RESULTADO DA ANALISE */}

      {resultado && (

        <div className="space-y-5">

          <h3 className="text-lg font-bold text-amber-400">
            Resultado da análise
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

            {[
              {
                titulo: "Total de registros",
                valor: resultado.total,
                cor: "text-white",
              },
              {
                titulo: "Válidos localmente",
                valor: resultado.validos,
                cor: "text-green-400",
              },
              {
                titulo: "Com erros",
                valor: resultado.invalidos,
                cor: "text-red-400",
              },
            ].map((item) => (

              <div
                key={item.titulo}
                className="rounded-lg border border-slate-700 bg-slate-950 p-4"
              >

                <p className="text-sm text-slate-400">
                  {item.titulo}
                </p>

                <p className={`mt-2 text-3xl font-bold ${item.cor}`}>
                  {item.valor}
                </p>

              </div>

            ))}

          </div>

          {/* TABELA */}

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

                  const validacao =
                    resultadoServidor?.alunos.find(
                      (item) => item.linha === aluno.linha
                    );

                  const final =
                    relatorio?.alunos.find(
                      (item) => item.linha === aluno.linha
                    );

                  return (

                    <tr
                      key={aluno.linha}
                      className="border-t border-slate-700"
                    >

                      <td className="p-3">{aluno.linha}</td>
                      <td className="p-3">{aluno.ra || "—"}</td>
                      <td className="p-3">{aluno.nome || "—"}</td>
                      <td className="p-3">{aluno.turma || "—"}</td>

                      <td className="p-3">

                        {final ? (

                          <div className={
                            final.situacao === "cadastrado"
                              ? "text-green-400"
                              : "text-amber-400"
                          }>

                            <p className="font-bold">
                              {ROTULOS[final.situacao]}
                            </p>

                            <p className="mt-1 text-xs">
                              {final.mensagem}
                            </p>

                          </div>

                        ) : !aluno.valido ? (

                          <div className="space-y-1 text-red-400">

                            {aluno.erros.map((erro, indice) => (
                              <p key={indice}>{erro}</p>
                            ))}

                          </div>

                        ) : validacao && !validacao.valido ? (

                          <div className="space-y-1 text-red-400">

                            {validacao.erros.map((erro, indice) => (
                              <p key={indice}>{erro}</p>
                            ))}

                          </div>

                        ) : tentativaFinalizada ? (

                          <span className="text-amber-400">
                            Resultado não confirmado
                          </span>

                        ) : (

                          <span className="font-bold text-green-400">

                            {validacao
                              ? "Pré-validado no servidor"
                              : "Válido localmente"}

                          </span>

                        )}

                      </td>

                    </tr>

                  );

                })}

              </tbody>

            </table>

          </div>

          {/* VALIDAR NO SERVIDOR */}

          {!tentativaFinalizada && (

            <div className="rounded-xl border border-blue-800 bg-slate-950 p-5">

              <h3 className="font-bold text-blue-400">
                Validação institucional
              </h3>

              <button
                type="button"
                disabled={
                  ocupado ||
                  resultado.validos === 0
                }
                onClick={validarNoServidor}
                className={`${ESTILO_BOTAO} bg-blue-700 text-white hover:bg-blue-600`}
              >

                {etapa === "validando"
                  ? "Validando..."
                  : resultadoServidor
                    ? "Validar novamente"
                    : "Validar no servidor"}

              </button>

            </div>

          )}

          {/* CONFIRMACAO DO CADASTRO */}

          {resultadoServidor && !tentativaFinalizada && (

            <div className="rounded-xl border border-amber-800 bg-slate-950 p-5">

              <h3 className="font-bold text-amber-400">
                Confirmar importação
              </h3>

              <div className="mt-3 space-y-2 text-sm">

                <p>
                  Pré-validados: {resultadoServidor.validos}
                </p>

                <p className="text-red-400">
                  Rejeitados localmente: {resultado.invalidos}
                </p>

                <p className="text-red-400">
                  Rejeitados pelo servidor: {resultadoServidor.invalidos}
                </p>

                <p className="text-slate-400">
                  A disponibilidade definitiva dos RAs será
                  verificada durante o cadastro.
                </p>

              </div>

              <label className="mt-5 flex items-start gap-3 text-sm text-slate-300">

                <input
                  type="checkbox"
                  checked={confirmado}
                  disabled={
                    ocupado ||
                    resultadoServidor.validos === 0
                  }
                  onChange={(e) =>
                    setConfirmado(e.target.checked)
                  }
                  className="mt-1"
                />

                <span>
                  Confirmo a criação das contas e matrículas
                  dos registros pré-validados.
                </span>

              </label>

              <button
                type="button"
                disabled={
                  ocupado ||
                  !confirmado ||
                  !arquivo ||
                  resultadoServidor.validos === 0
                }
                onClick={importarAlunos}
                className={`${ESTILO_BOTAO} bg-green-700 text-white hover:bg-green-600`}
              >

                {etapa === "importando"
                  ? "Importando alunos..."
                  : `Confirmar cadastro de ${resultadoServidor.validos} alunos`}

              </button>

            </div>

          )}

          {/* PROCESSAMENTO */}

          {etapa === "importando" && (

            <div
              role="status"
              className="rounded-xl border border-amber-800 bg-slate-950 p-5 text-amber-400"
            >

              <p className="font-bold animate-pulse">
                Processamento em andamento...
              </p>

              <p className="mt-2 text-sm">
                Os registros estão sendo processados
                sequencialmente. Evite fechar ou atualizar
                esta página durante a operação.
              </p>

            </div>

          )}

          {/* RELATORIO DEFINITIVO */}

          {relatorio && (

            <div className="rounded-xl border border-slate-600 bg-slate-950 p-5">

              <h3 className={
                relatorio.concluida
                  ? "text-lg font-bold text-green-400"
                  : "text-lg font-bold text-amber-400"
              }>

                {relatorio.concluida
                  ? "Processamento concluído"
                  : "Importação interrompida"}

              </h3>

              <div className="mt-4 space-y-3 text-sm">

                {[
                  ["Registros enviados", relatorio.total],
                  ["Cadastrados", relatorio.cadastrados],
                  ["Rejeitados localmente", resultado.invalidos],
                  ["Rejeitados na pré-validação", resultadoServidor?.invalidos ?? 0],
                  ["Rejeitados no cadastro", relatorio.rejeitados],
                  ["Resultados incertos", relatorio.incertos],
                  ["Interrompidos", relatorio.interrompidos],
                  ["Não processados", relatorio.naoProcessados],
                ].map(([titulo, valor]) => (

                  <div
                    key={titulo}
                    className="flex justify-between gap-4 border-b border-slate-800 pb-2"
                  >

                    <span>{titulo}</span>

                    <strong>{valor}</strong>

                  </div>

                ))}

              </div>

              <p className="mt-4 text-sm text-slate-400">
                {relatorio.mensagem}
              </p>

            </div>

          )}

          {/* LIMPAR ANALISE */}

          <button
            type="button"
            disabled={ocupado}
            onClick={limparImportacao}
            className="rounded-lg border border-slate-600 px-5 py-3 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >

            {tentativaFinalizada
              ? "Iniciar nova análise"
              : "Limpar análise"}

          </button>

        </div>

      )}

      {/* MENSAGENS */}

      {mensagem && (

        <p
          role="status"
          className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-sm text-slate-300"
        >
          {mensagem}
        </p>

      )}

    </section>

  );

}
