import { render, screen } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import FaixaTopo from './FaixaTopo';
import Sheet from './Sheet';

// iPhone com ilha: o jsdom não mede área segura, então aqui se confere o
// contrato no código. A posição real foi medida em navegador, com os recuos.
const raiz = join(process.cwd(), 'src');
const ler = (arquivo) => readFileSync(join(raiz, arquivo), 'utf8');
const telas = ['components', 'pages', 'ui'].flatMap((pasta) =>
  readdirSync(join(raiz, pasta))
    .filter((f) => f.endsWith('.jsx') && !f.includes('.test.'))
    .map((f) => `${pasta}/${f}`)
);

describe('iPhone com ilha', () => {
  it('a faixa atrás do relógio é fixa, de ponta a ponta e de cor sólida', () => {
    const { container } = render(<FaixaTopo />);
    const classes = container.firstChild.className;
    for (const c of ['fixed', 'inset-x-0', 'top-0', 'bg-carvao-profundo']) expect(classes).toContain(c);
  });

  it('a conta da mesa e os avisos descem para baixo da ilha', () => {
    expect(ler('components/SidebarConta.jsx')).toContain('var(--topo-seguro)');
    expect(ler('ui/toast.jsx')).toContain('var(--topo-seguro)');
  });

  it('o painel sem rodapé não termina embaixo da barrinha do iPhone', () => {
    render(<Sheet aberto aoFechar={() => {}} titulo="Mais">conteúdo</Sheet>);
    expect(screen.getByText('conteúdo').className).toContain('safe-area-inset-bottom');
  });

  // Campo com letra menor que 16px faz o iPhone dar zoom sozinho ao tocar.
  it.each(telas)('%s não tem campo com letra pequena no celular', (arquivo) => {
    const campos = ler(arquivo).match(/<(input|select|textarea)\b[^]*?\/?>\n|BASE_CONTROLE =\s*'[^']*'/g) ?? [];
    for (const campo of campos) expect(campo).not.toMatch(/[\s'"`]text-(sm|xs|rotulo)\b/);
  });
});
