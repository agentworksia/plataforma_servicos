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
const ALTURA = 'clamp(10px, 1.1vw, 16px)';

// tons da própria marca entre o azul e o branco, com início e fim suaves
const TONS_AZUL: [string, number][] = [
  [AZUL, 0], ['#14335a', 0.12], ['#234a78', 0.27], ['#446f9f', 0.43],
  ['#7a9ec5', 0.58], ['#b3cae1', 0.73], ['#e0eaf4', 0.87], ['#ffffff', 1],
];
const TONS_CREME: [string, number][] = [[CREME, 0], ['#faf8f4', 0.5], ['#ffffff', 1]];
const degrade = (lado: 'bottom' | 'top', tons: [string, number][]) =>
  `linear-gradient(to ${lado}, ${tons.map(([c, p]) => `${c} calc(${ALTURA} * ${p})`).join(', ')}, transparent calc(${ALTURA} + 1px))`;

// A animação reserva espaço vazio acima e abaixo da logo. Aqui ele é recortado (em % da
// largura), para a faixa ficar rente à logo sem diminuí-la.
const SOBRA = { completo: '-10.5%', simbolo: '-19%' };

// os grãos que voam até a borda somem aos poucos em vez de serem cortados
const BORDA = 'linear-gradient(to bottom, transparent, #000 14px, #000 calc(100% - 14px), transparent)';

export function FaixaLogo({ formato = 'completo', fundo = 'claro', espera = 6, repetir = 5 }: Props) {
  const claro = fundo === 'claro';
  return (
    <section
      aria-label="Prime Diárias"
      style={{
        // o -1px evita um fio claro entre a faixa e a capa azul, logo abaixo
        marginBottom: -1,
        background: claro
          ? `${degrade('bottom', TONS_CREME)} top / 100% 50% no-repeat, ${degrade('top', TONS_AZUL)} bottom / 100% 50% no-repeat, #fff`
          : AZUL,
      }}
    >
      <div style={{ overflow: 'hidden', paddingBlock: `calc(${ALTURA} + 16px)`, maskImage: BORDA, WebkitMaskImage: BORDA }}>
        <div style={{ maxWidth: formato === 'completo' ? 1040 : 460, marginInline: 'auto' }}>
          <div style={{ marginBlock: SOBRA[formato] }}>
            <LogoPrime formato={formato} fundo={fundo} espera={espera} repetir={repetir} caixa={false} />
          </div>
        </div>
      </div>
    </section>
  );
}
