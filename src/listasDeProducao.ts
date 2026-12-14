// Listas de produção enviadas pelo PCP ("Programação 00, 01 e 03"; a 03 aparece como 2), só com o número do pedido. Lista nova ou pedido
// que mudou de lista: é aqui que se altera.

const LISTAS: Record<string, number[]> = {
  // até 08/12
  '0': [
    1714, 2024, 2029, 2132, 2135, 2168, 2230, 2259, 2267, 2349, 2356, 2376, 2401, 2427, 2443, 2462, 2491, 2530, 2539,
    2540, 2554, 2649, 2660,
  ],
  // até 11/12
  '1': [
    1454, 1702, 1794, 1896, 1989, 2037, 2041, 2057, 2060, 2081, 2124, 2146, 2153, 2160, 2171, 2224, 2274, 2301, 2304,
    2322, 2323, 2352, 2444,
  ],
  // até 18/12
  '2': [
    1886, 2001, 2065, 2154, 2170, 2184, 2194, 2237, 2243, 2244, 2247, 2248, 2300, 2304, 2305, 2313, 2324, 2373, 2377,
    2397, 2399, 2414, 2419, 2442, 2448, 2452, 2466, 2467, 2468, 2471, 2473, 2502, 2627,
  ],
};

/** Listas em que o pedido está ("0", "1", "2"); há pedido repetido em duas. */
export function listasDoPedido(numero: number): string[] {
  return Object.keys(LISTAS).filter((lista) => LISTAS[lista].includes(numero));
}
