"use client";

import { useState, type FormEvent } from "react";

export default function LoginPage() {

  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function entrar(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    if (carregando) return;

    setCarregando(true);
    setMensagem("");

    try {

      const resposta = await fetch("/api/login", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        credentials: "same-origin",

        body: JSON.stringify({
          identificador: identificador.trim(),
          senha,
        }),
      });

      const resultado = await resposta.json();

      if (
        !resposta.ok ||
        !resultado.sucesso
      ) {

        setMensagem(
  resposta.status === 429
    ? "Muitas tentativas de acesso. Tente novamente mais tarde."
    : "Não foi possível entrar. Verifique suas credenciais."
);

return;
      }

      setSenha("");

      window.location.replace("/painel");

    } catch {

      setMensagem(
        "Erro de comunicação com o servidor."
      );

    } finally {

      setCarregando(false);
    }
  }

  return (

    <main className="min-h-screen flex items-center justify-center bg-slate-950 p-6">

      <section className="w-full max-w-md rounded-xl border border-amber-600 bg-slate-900 p-8 text-white">

        <h1 className="text-center text-4xl font-bold text-amber-400">
          EduQuest
        </h1>

        <p className="mt-2 mb-8 text-center text-slate-400">
          Aventureiro Pedagógico 2.0
        </p>

        <form onSubmit={entrar} className="space-y-5">

          {/* IDENTIFICADOR */}

          <div>

            <label htmlFor="identificador">
              E-mail ou RA
            </label>

            <input
              id="identificador"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={identificador}
              onChange={(e) =>
                setIdentificador(e.target.value)
              }
              placeholder="Informe seu e-mail ou RA"
              disabled={carregando}
              required
              className="mt-2 w-full rounded border border-slate-600 bg-slate-800 p-3"
            />

          </div>

          {/* SENHA */}

          <div>

            <label htmlFor="senha">
              Senha
            </label>

            <input
              id="senha"
              type={mostrarSenha ? "text" : "password"}
              autoComplete="current-password"
              value={senha}
              onChange={(e) =>
                setSenha(e.target.value)
              }
              disabled={carregando}
              required
              className="mt-2 w-full rounded border border-slate-600 bg-slate-800 p-3"
            />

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

          {/* BOTAO */}

          <button
            type="submit"
            disabled={carregando}
            className="w-full rounded bg-amber-500 p-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >

            {carregando ? "Entrando..." : "Entrar"}

          </button>

          {/* MENSAGENS */}

          {mensagem && (

            <p
              role="status"
              className="text-center text-amber-200"
            >
              {mensagem}
            </p>

          )}

        </form>

        <div className="mt-6 space-y-2 border-t border-slate-700 pt-5 text-center text-xs text-slate-400">

          <p>
            Alunos: utilize seu RA e senha.
          </p>

          <p>
            Equipe escolar: utilize seu e-mail cadastrado.
          </p>

        </div>

      </section>

    </main>
  );
}
