// Listas de produção enviadas pelo PCP, só com o número do pedido e na sequência enviada. Lista nova: acrescentar aqui
// (ela ganha sozinha o botão na aba Listas Programação PCP).

const LISTAS: Record<string, number[]> = {
  '01': [
    1995, 2001, 2283, 2377, 2473, 1901, 2248, 2152, 2298, 2305, 2315, 2383, 1773, 2224,
    2240, 2249, 2525, 2028, 2074, 2196, 2222, 2367, 2461, 1775, 1833, 1928, 2065, 2192,
    2301, 2323, 1868, 1971, 2057, 2280, 2476, 1828, 2093, 2214, 2255, 2671, 1886, 2048,
    2289, 2306, 2361, 2463, 1397, 2063, 2313, 2381, 2384, 2400, 2430, 2208, 2156, 2173,
    2223, 2471, 2474, 2131, 2273, 2278, 2141, 2164, 2292, 2355, 2388, 2444, 2531, 2674,
    2061, 1665, 2053, 2201, 2277, 2291, 2372, 2404, 2420, 2425, 2477, 2129, 2144, 2162,
    2247, 2085, 2124, 1721, 1908, 2101, 2410, 2422, 2507, 2598, 2583,
  ],
};

/** Listas em que o pedido está ("01", "02"...). */
export function listasDoPedido(numero: number): string[] {
  return Object.keys(LISTAS).filter((lista) => LISTAS[lista].includes(numero));
}

export const LISTAS_DE_PRODUCAO = Object.keys(LISTAS).sort().map((id) => ({ id, nome: `Lista ${id}`, numeros: LISTAS[id] }));
