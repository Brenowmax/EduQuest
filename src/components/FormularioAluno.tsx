"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import {
  cadastrarAluno,
} from "@/app/painel/gestor/alunos-actions";

type AnoLetivo = {
  id: string;
  ano: number;
};

type Turma = {
  id: string;
  ano_letivo_id: string;
  nome: string;
  serie: number;
};

type Props = {
  escolaId: string;
  escolaNome: string;
  anosLetivos: AnoLetivo[];
  turmas: Turma[];
};

const campo =
  "mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white";

export default function FormularioAluno({
  escolaId,
  escolaNome,
  anosLetivos,
  turmas,
}: Props) {

  const [aberto, setAberto] = useState(false);

  const [nome, setNome] = useState("");
  const [ra, setRa] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");

  const [anoLetivoId, setAnoLetivoId] = useState("");
  const [turmaId, setTurmaId] = useState("");

  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);

  const [mensagem, setMensagem] = useState("");
  const [sucesso, setSucesso] = useState(false);

  const turmasDisponiveis = turmas.filter(
    (turma) => turma.ano_letivo_id === anoLetivoId
  );

  const anoSelecionado = anosLetivos.find(
    (ano) => ano.id === anoLetivoId
  );

  const turmaSelecionada = turmasDisponiveis.find(
    (turma) => turma.id === turmaId
  );

  // LIMPAR FORMULARIO

  function limparFormulario() {
    setNome("");
    setRa("");
    setSenha("");
    setConfirmacao("");
    setAnoLetivoId("");
    setTurmaId("");
    setMostrarSenha(false);
  }

  // CADASTRAR ALUNO

  async function salvar(
    evento: FormEvent<HTMLFormElement>
  ) {

    evento.preventDefault();

    if (carregando) return;

    setMensagem("");
    setSucesso(false);

    const nomeNormalizado = nome.trim();

    const raNormalizado = ra
      .trim()
      .replace(/[\s.\-]+/g, "")
      .toUpperCase();

    if (
      nomeNormalizado.length < 3 ||
      nomeNormalizado.length > 150
    ) {
      setMensagem("Informe um nome válido.");
      return;
    }

    if (!/^[0-9A-Z]+$/.test(raNormalizado)) {
      setMensagem("Informe um RA válido.");
      return;
    }

    if (!anoSelecionado) {
      setMensagem("Selecione o ano letivo.");
      return;
    }

    if (!turmaSelecionada) {
      setMensagem("Selecione uma turma válida.");
      return;
    }

    if (senha !== confirmacao) {
      setMensagem("As senhas não coincidem.");
      return;
    }

    if (
      senha.length < 12 ||
      new TextEncoder().encode(senha).length > 72
    ) {
      setMensagem(
        "A senha deve possuir pelo menos 12 caracteres e no máximo 72 bytes."
      );
      return;
    }

    setCarregando(true);

    try {

      const resultado = await cadastrarAluno(
        escolaId,
        anoLetivoId,
        turmaId,
        nomeNormalizado,
        raNormalizado,
        senha
      );

      setSucesso(resultado.sucesso);
      setMensagem(resultado.mensagem);

      if (resultado.sucesso) {
        limparFormulario();
        setAberto(false);
      }

    } catch {

      setSucesso(false);

      setMensagem(
        "Não foi possível confirmar o cadastro. Solicite uma verificação antes de tentar novamente."
      );

    } finally {

      setCarregando(false);

    }
  }

  // INTERFACE

  return (

    <section className="mb-6 rounded-xl border border-slate-700 bg-slate-900 p-6">

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <h2 className="text-xl font-bold text-amber-400">
            Cadastro de alunos
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            {escolaNome}
          </p>

        </div>

        <button
          type="button"
          disabled={carregando}
          onClick={() => {
            setAberto(!aberto);
            setMensagem("");

            if (aberto) {
              limparFormulario();
            }
          }}
          className="rounded-lg bg-amber-500 px-5 py-3 font-bold text-slate-950 disabled:opacity-50"
        >
          {aberto ? "Cancelar" : "+ Novo aluno"}
        </button>

      </div>

      {aberto && (

        <form
          onSubmit={salvar}
          className="mt-6 space-y-5 rounded-xl border border-amber-700 bg-slate-800 p-6"
        >

          {/* NOME */}

          <label className="block">

            Nome completo

            <input
              type="text"
              required
              minLength={3}
              maxLength={150}
              autoComplete="off"
              value={nome}
              disabled={carregando}
              onChange={(e) => setNome(e.target.value)}
              className={campo}
            />

          </label>

          {/* RA */}

          <label className="block">

            Registro do aluno (RA)

            <input
              type="text"
              required
              autoComplete="off"
              value={ra}
              disabled={carregando}
              onChange={(e) => setRa(e.target.value)}
              className={campo}
            />

            <span className="mt-2 block text-sm text-slate-400">
              O RA será utilizado para acessar o EduQuest.
            </span>

          </label>

          {/* ANO LETIVO E TURMA */}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">

            <label>

              Ano letivo

              <select
                required
                value={anoLetivoId}
                disabled={carregando}
                onChange={(e) => {
                  setAnoLetivoId(e.target.value);
                  setTurmaId("");
                }}
                className={campo}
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

            <label>

              Turma

              <select
                required
                value={turmaId}
                disabled={carregando || !anoLetivoId}
                onChange={(e) => setTurmaId(e.target.value)}
                className={campo}
              >

                <option value="">
                  Selecione a turma
                </option>

                {turmasDisponiveis.map((turma) => (

                  <option
                    key={turma.id}
                    value={turma.id}
                  >
                    {turma.nome}
                  </option>

                ))}

              </select>

            </label>

          </div>

          {anosLetivos.length === 0 && (

            <p className="text-sm text-amber-400">
              Nenhum ano letivo ativo disponível.
            </p>

          )}

          {anoLetivoId && turmasDisponiveis.length === 0 && (

            <p className="text-sm text-amber-400">
              Nenhuma turma ativa disponível neste ano letivo.
            </p>

          )}

          {/* SENHAS */}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">

            <label>

              Senha inicial

              <input
                type={mostrarSenha ? "text" : "password"}
                required
                minLength={12}
                autoComplete="new-password"
                value={senha}
                disabled={carregando}
                onChange={(e) => setSenha(e.target.value)}
                className={campo}
              />

            </label>

            <label>

              Confirmar senha

              <input
                type={mostrarSenha ? "text" : "password"}
                required
                minLength={12}
                autoComplete="new-password"
                value={confirmacao}
                disabled={carregando}
                onChange={(e) => setConfirmacao(e.target.value)}
                className={campo}
              />

            </label>

          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300">

            <input
              type="checkbox"
              checked={mostrarSenha}
              disabled={carregando}
              onChange={(e) =>
                setMostrarSenha(e.target.checked)
              }
            />

            Mostrar senha

          </label>

          {/* INFORMACOES DA MATRICULA */}

          <div className="rounded-lg border border-slate-600 bg-slate-950 p-4">

            <p className="font-bold text-amber-400">
              Informações da matrícula
            </p>

            <p className="mt-2 text-sm text-slate-300">
              Instituição: {escolaNome}
            </p>

            <p className="mt-1 text-sm text-slate-300">
              Ano letivo: {anoSelecionado?.ano ?? "Não selecionado"}
            </p>

            <p className="mt-1 text-sm text-slate-300">
              Turma: {turmaSelecionada?.nome ?? "Não selecionada"}
            </p>

            <p className="mt-1 text-sm text-slate-300">
              Função: Aluno
            </p>

            <p className="mt-1 text-sm text-green-400">
              Matrícula inicial: Ativa
            </p>

            <p className="mt-3 text-sm text-slate-400">
              O estudante utilizará seu RA e a senha inicial
              para acessar o EduQuest, sem necessidade de
              e-mail pessoal.
            </p>

          </div>

          {/* BOTAO DE CADASTRO */}

          <button
            type="submit"
            disabled={
              carregando ||
              !anoLetivoId ||
              !turmaSelecionada
            }
            className="rounded-lg bg-green-700 px-6 py-3 font-bold text-white disabled:opacity-50"
          >
            {carregando
              ? "Cadastrando..."
              : "Cadastrar aluno"}
          </button>

        </form>

      )}

      {mensagem && (

        <p
          role="status"
          className={
            sucesso
              ? "mt-5 text-green-400"
              : "mt-5 text-red-400"
          }
        >
          {mensagem}
        </p>

      )}

    </section>

  );
}
