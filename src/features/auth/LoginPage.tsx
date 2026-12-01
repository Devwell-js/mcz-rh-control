import React, { useState } from 'react';
import { CalendarCheck2, Clock, Eye, EyeOff, Lock, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, ApiError } from '../../lib/api';
import { Button } from '../../components/ui/Button';

export function LoginPage() {
  const { loginSuccess } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed || !password) {
      setError('Informe usuário e senha.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login(trimmed, password);
      await loginSuccess(res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Não foi possível conectar ao servidor.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#061428] text-slate-900">
      {/* Institutional Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-[48%] xl:w-[52%] relative flex-col justify-between p-12 bg-gradient-to-br from-[#071b36] via-[#0b3161] to-[#051020] text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-[#c49a3d]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-blue-500/15 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-4">
          <div className="flex h-14 w-36 items-center justify-center rounded-2xl bg-white px-3 py-2 shadow-lg">
            <img
              src="/assets/logo-horizontal.png"
              alt="Catering MCZ"
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div>
            <span className="inline-block rounded-full border border-[#e0b85a]/40 bg-[#e0b85a]/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-widest text-[#e0b85a]">
              Plataforma Corporativa
            </span>
            <h2 className="mt-1.5 text-xl font-bold tracking-tight text-white">Catering MCZ</h2>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight text-white">
            Gestão integrada de <span className="text-[#e0b85a]">pessoas, escalas</span> e operação.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Controle centralizado de escalas mensais, ponto e adicional noturno CLT, férias,
            afastamentos, cursos obrigatórios e credenciais operacionais da Catering MCZ.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { icon: CalendarCheck2, label: 'Escalas mensais e cópia rápida' },
              { icon: Clock, label: 'Cálculo CLT de hora noturna e extras' },
              { icon: Users, label: 'Fichas cadastrais e vencimentos' },
              { icon: ShieldCheck, label: 'Auditoria e controle por perfil' }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/5 p-3"
                >
                  <Icon className="h-4 w-4 text-[#e0b85a] shrink-0 mt-0.5" />
                  <span className="text-xs font-medium text-slate-200 leading-snug">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-5">
          <span>MCZ RH Control</span>
          <span>Refeição Transportada • Maceió / AL</span>
        </div>
      </div>

      {/* Login Form Side */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8 bg-[#f8fafc] dark:bg-[#090e17]">
        <div className="w-full max-w-[420px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-9 shadow-[var(--shadow-md)]">
          <div className="flex flex-col items-center text-center mb-7">
            <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-white p-1.5 shadow-sm border border-slate-200">
              <img
                src="/assets/logo-round.png"
                alt="Catering MCZ"
                className="h-full w-full object-contain"
              />
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
              MCZ RH Control
            </h2>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Acesso ao Sistema
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="loginUser"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Usuário
              </label>
              <input
                id="loginUser"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Digite seu usuário"
                required
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none focus:ring-3 focus:ring-[#0b3b6e]/15"
              />
            </div>

            <div>
              <label
                htmlFor="loginPass"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <input
                  id="loginPass"
                  name="password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  required
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-3.5 pr-11 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none focus:ring-3 focus:ring-[#0b3b6e]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <Button type="submit" size="lg" loading={submitting} className="w-full mt-2">
              <Lock className="h-4 w-4" />
              {submitting ? 'Autenticando...' : 'Entrar no sistema'}
            </Button>
          </form>

          <p className="mt-6 text-center text-[11px] text-[var(--text-muted)]">
            Sessão protegida por criptografia e cookies seguros.
          </p>
        </div>
      </div>
    </div>
  );
}
