// Faixa atrás do relógio e da bateria no iPhone (a área da ilha). Sem ela, o
// relógio branco some no fundo claro e o iOS 26 borra o que rola ali embaixo.
// Precisa ser cor sólida, de ponta a ponta: transparente o iOS ignora.
// Onde não há recuo no topo (computador, Android, Safari), a altura é zero.
export default function FaixaTopo() {
  return <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[90] h-[var(--topo-seguro)] bg-carvao-profundo" />;
}
