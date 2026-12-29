// Logo oficial da casa, inteira, em vetor (public/logo-oficial.svg, tirado de
// logo_clean.png). Não separe as letras, não troque as cores e não recorte.
export default function LogoOficial({ alt = '' }) {
  return <img className="logo-oficial" src="/logo-oficial.svg" alt={alt} width="845" height="466" />;
}
