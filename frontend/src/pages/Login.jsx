import { useEffect, useState } from 'react';
import { Delete, Loader2 } from 'lucide-react';
import LogoOficial from '../components/LogoOficial';
import { saudacao } from '../lib/cardapioCliente';
import { api } from '../lib/api';
import { salvarSessao } from '../lib/sessao';
import { notificar, ToasterGlobal } from '../ui/toast';
import './login.css';

export default function Login({ aoEntrar, aoTrocarServidor }) {
  const [pin, setPin] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState('');
  // Muda a cada erro para remontar o campo e tocar a tremida de novo
  const [tentativaErrada, setTentativaErrada] = useState(0);

  function digitar(tecla) {
    if (entrando) return;
    setErro('');
    setPin((p) => (p + tecla).slice(0, 6));
  }

  function apagar() {
    setErro('');
    setPin((p) => p.slice(0, -1));
  }

  function limpar() {
    setErro('');
    setPin('');
  }

  async function entrar() {
    if (pin.length < 4 || entrando) return;
    setEntrando(true);
    try {
      const { token, usuario, avisoPinCurto } = await api.auth.login(pin);
      salvarSessao({ token, usuario });
      if (avisoPinCurto) {
        notificar.brasa('Troque seu PIN', 'Gerente agora usa PIN de 6 dígitos. Troque em Equipe > Trocar meu PIN.');
      }
      if (String(usuario.papel).toUpperCase() === 'GARCOM') window.location.hash = '#/garcom';
      aoEntrar({ token, usuario });
    } catch (e) {
      // O servidor responde "PIN não reconhecido" (401); bloqueio e falta de
      // rede trazem a própria mensagem. O erro aparece junto do campo.
      setErro(e.message || 'PIN não reconhecido');
      setTentativaErrada((n) => n + 1);
      setPin('');
    } finally {
      setEntrando(false);
    }
  }

  useEffect(() => {
    const aoTeclar = (evento) => {
      if (/^\d$/.test(evento.key)) {
        evento.preventDefault();
        digitar(evento.key);
      } else if (evento.key === 'Backspace') {
        evento.preventDefault();
        apagar();
      } else if (evento.key === 'Escape') {
        evento.preventDefault();
        limpar();
      } else if (evento.key === 'Enter') {
        evento.preventDefault();
        entrar();
      }
    };

    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [pin, entrando]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="login">
      <ToasterGlobal />
      <div className="login-marca">
        <LogoOficial alt="Espetinho do Rico" />
        <p>{saudacao()}, equipe!</p>
      </div>

      <main className="login-painel">
        <div className="login-caixa">
          <h1>Digite seu PIN</h1>

          {/* Um ponto por dígito digitado, sem fixar 4 ou 6 casas */}
          <div key={tentativaErrada} className={`login-pin ${erro ? 'animate-tremer' : ''}`}>
            {Array.from({ length: pin.length }, (_, i) => (
              <i key={i} aria-hidden="true" />
            ))}
            {erro && <p role="alert">{erro}</p>}
            {!erro && pin.length === 0 && <span className="dica">De 4 a 6 números</span>}
            <span className="sr-only" aria-live="polite">
              {pin.length === 1 ? '1 dígito digitado' : `${pin.length} dígitos digitados`}
            </span>
          </div>

          <div className="login-teclas">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
              <button key={n} type="button" onClick={() => digitar(n)}>
                {n}
              </button>
            ))}
            <button type="button" className="texto" onClick={limpar}>
              Limpar
            </button>
            <button type="button" onClick={() => digitar('0')}>
              0
            </button>
            <button type="button" onClick={apagar} aria-label="Apagar">
              <Delete size={28} aria-hidden="true" />
            </button>
          </div>

          <button type="button" className="login-entrar" onClick={entrar} disabled={pin.length < 4 || entrando}>
            {entrando && <Loader2 size={20} className="animate-spin" aria-hidden="true" />}
            {entrando ? 'Entrando' : 'Entrar'}
          </button>

          {aoTrocarServidor && (
            <button type="button" className="login-servidor" onClick={aoTrocarServidor}>
              Trocar servidor
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
