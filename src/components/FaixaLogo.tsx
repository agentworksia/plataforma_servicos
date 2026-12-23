// Seção de largura total com a logo viva da Prime Diárias.
// Abre a página: sai do creme do site, logo abaixo do menu, e termina no azul da capa.
import { LogoPrime } from './LogoPrime';

type Props = {
  formato?: 'simbolo' | 'completo';
  fundo?: 'claro' | 'azul';
  espera?: number | 'nunca';
  repetir?: number;
};

const AZUL = '#0f2b4c'; // marinho-800, o mesmo da capa
const CREME = '#f4f0e8'; // areia-100, o fundo do site

// altura de cada degradê: fino e discreto. Para mudar, mexa só aqui
const ALTURA = 'clamp(28px, 4vw, 56px)';

// tons da própria marca entre o azul e o branco, com início e fim suaves
const TONS_AZUL: [string, number][] = [
  [AZUL, 0], ['#14335a', 0.12], ['#234a78', 0.27], ['#446f9f', 0.43],
  ['#7a9ec5', 0.58], ['#b3cae1', 0.73], ['#e0eaf4', 0.87], ['#ffffff', 1],
];
const TONS_CREME: [string, number][] = [[CREME, 0], ['#faf8f4', 0.5], ['#ffffff', 1]];
const degrade = (lado: 'bottom' | 'top', tons: [string, number][]) =>
  `linear-gradient(to ${lado}, ${tons.map(([c, p]) => `${c} calc(${ALTURA} * ${p})`).join(', ')}, transparent calc(${ALTURA} + 1px))`;

export function FaixaLogo({ formato = 'completo', fundo = 'claro', espera = 6, repetir = 5 }: Props) {
  const claro = fundo === 'claro';
  return (
    <section
      aria-label="Prime Diárias"
      style={{
        overflow: 'hidden',
        // o -1px evita um fio claro entre a faixa e a capa azul, logo abaixo
        marginBottom: -1,
        background: claro
          ? `${degrade('bottom', TONS_CREME)} top / 100% 50% no-repeat, ${degrade('top', TONS_AZUL)} bottom / 100% 50% no-repeat, #fff`
          : AZUL,
        paddingBlock: claro ? `calc(${ALTURA} + 8px)` : 'clamp(24px, 5vw, 64px)',
      }}
    >
      <div style={{ maxWidth: formato === 'completo' ? 1040 : 460, marginInline: 'auto' }}>
        <LogoPrime formato={formato} fundo={fundo} espera={espera} repetir={repetir} caixa={false} />
      </div>
    </section>
  );
}
