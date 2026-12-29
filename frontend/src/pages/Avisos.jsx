import { useCallback, useEffect, useState } from 'react';
import { BellOff, BellRing, Send, Smartphone } from 'lucide-react';
import AppShell from '../components/AppShell';
import Botao from '../ui/Botao';
import { api } from '../lib/api';
import { desligarAvisos, estadoDosAvisos, ligarAvisos, testarAviso } from '../lib/avisos';
import { dataLoja } from '../lib/datas';
import { notificar } from '../ui/toast';

const TEXTO = {
  ligado: ['Avisos ligados neste aparelho', 'Quando entrar um pedido online, o aviso chega aqui mesmo com o sistema fechado.'],
  desligado: ['Avisos desligados neste aparelho', 'Ligue para saber do pedido online na hora, mesmo com o sistema fechado e a tela bloqueada.'],
  instalar: ['Falta colocar o ícone no iPhone', 'O iPhone só entrega avisos quando o sistema é aberto pelo ícone da tela de início.'],
  bloqueado: ['Os avisos estão bloqueados', 'Libere as notificações do Espetinho do Rico nos ajustes do celular e volte aqui.'],
  incompativel: ['Este aparelho não recebe avisos', 'Abra espetinhodorico.com no Chrome do Android ou, no iPhone, pelo ícone da tela de início.'],
};

/*
 * Aviso de pedido online no celular do gerente. Liga por aparelho, e a lista
 * mostra quem está recebendo.
 */
export default function Avisos({ sessao, aoSair }) {
  const [estado, setEstado] = useState(null);
  const [dados, setDados] = useState(null);
  const [ocupado, setOcupado] = useState('');

  const recarregar = useCallback(async () => {
    try {
      const [e, d] = await Promise.all([estadoDosAvisos(), api.avisos.situacao()]);
      setEstado(e);
      setDados(d);
    } catch (e) {
      notificar.erro('Avisos indisponíveis', e.message);
    }
  }, []);
  useEffect(() => {
    recarregar();
  }, [recarregar]);

  async function fazer(nome, acao, certo, falha) {
    setOcupado(nome);
    try {
      await acao();
      notificar.sucesso(...certo);
    } catch (e) {
      notificar.erro(falha, e.message);
    } finally {
      setOcupado('');
      await recarregar();
    }
  }

  const [titulo, texto] = TEXTO[estado] ?? ['Verificando este aparelho…', ''];
  const ligado = estado === 'ligado';
  const Icone = ligado ? BellRing : estado === 'instalar' ? Smartphone : BellOff;

  return (
    <AppShell titulo="Avisos" sessao={sessao} aoSair={aoSair}>
      <div className="mx-auto grid max-w-3xl gap-5">
        <section className={`rounded-3xl p-5 text-carvao md:p-6 ${ligado ? 'bg-ok-fundo' : 'bg-white'}`}>
          <div className="flex items-start gap-4">
            <Icone size={32} aria-hidden="true" className={`mt-0.5 shrink-0 ${ligado ? 'text-ok' : 'text-rico-red'}`} />
            <div className="min-w-0">
              <h2 className="font-display text-2xl leading-tight">{titulo}</h2>
              {texto && <p className="mt-2 text-sm text-carvao-suave">{texto}</p>}
            </div>
          </div>

          {estado === 'instalar' && (
            <ol className="mt-4 list-decimal space-y-2 rounded-xl bg-fundo py-4 pl-9 pr-4 text-sm">
              <li>No Safari, toque em Compartilhar.</li>
              <li>Escolha Adicionar à Tela de Início.</li>
              <li>Abra pelo ícone, entre com seu PIN e volte em Mais, Avisos.</li>
            </ol>
          )}

          {estado === 'desligado' && dados && (
            <Botao
              tamanho="lg"
              icone={BellRing}
              className="mt-5 w-full sm:w-auto"
              carregando={ocupado === 'ligar'}
              onClick={() => fazer('ligar', () => ligarAvisos(dados.chavePublica), ['Avisos ligados', 'Mande um teste para conferir.'], 'Não foi possível ligar')}
            >
              Ligar avisos
            </Botao>
          )}

          {ligado && (
            <div className="mt-5 grid gap-2 sm:flex">
              <Botao
                tamanho="lg"
                icone={Send}
                carregando={ocupado === 'testar'}
                onClick={() => fazer('testar', testarAviso, ['Teste enviado', 'Deve chegar em alguns segundos.'], 'O teste não saiu')}
              >
                Mandar um teste
              </Botao>
              <Botao
                tamanho="lg"
                variante="fantasma"
                icone={BellOff}
                carregando={ocupado === 'desligar'}
                onClick={() => fazer('desligar', desligarAvisos, ['Avisos desligados', 'Este aparelho não recebe mais.'], 'Não foi possível desligar')}
              >
                Desligar
              </Botao>
            </div>
          )}
        </section>

        {dados && (
          <section className="rounded-2xl bg-white p-5 md:p-6">
            <h2 className="font-display text-xl text-carvao">Quem recebe</h2>
            {dados.aparelhos.length === 0 ? (
              <p className="mt-2 text-sm text-carvao-suave">Nenhum aparelho com avisos ligados.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {dados.aparelhos.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl bg-fundo px-4 py-3 text-sm">
                    <span className="min-w-0 break-words font-semibold text-carvao">{a.nome}</span>
                    <span className="shrink-0 text-rotulo text-carvao-suave">desde {dataLoja(a.desde)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-rotulo text-carvao-suave">Garçons não recebem. Cada gerente liga no próprio celular.</p>
          </section>
        )}
      </div>
    </AppShell>
  );
}
