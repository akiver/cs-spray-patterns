// Valve's CUniformRandomStream, the stream behind Source's RandomFloat().
//
// https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/public/vstdlib/random.h
// https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/common/GameUI/Random.cpp

const TABLE_SIZE = 32;
const IA = 16807;
const IM = 2147483647;
const IQ = 127773;
const IR = 2836;
const NDIV = 1 + (((IM - 1) / TABLE_SIZE) | 0);
const AM = 1.0 / IM;
const RNMX = 1.0 - 1.2e-7;

export class UniformRandomStream {
  idum = 0;
  iy = 0;
  iv: number[] = Array.from({ length: TABLE_SIZE }, () => 0);

  constructor(seed = 0) {
    this.setSeed(seed);
  }

  setSeed(seed: number): void {
    this.idum = seed < 0 ? seed : -seed;
    this.iy = 0;
  }

  generate(): number {
    let j: number;
    let k: number;

    if (this.idum <= 0 || this.iy === 0) {
      this.idum = -this.idum < 1 ? 1 : -this.idum;
      for (j = TABLE_SIZE + 7; j >= 0; j--) {
        k = (this.idum / IQ) | 0;
        this.idum = IA * (this.idum - k * IQ) - IR * k;
        if (this.idum < 0) {
          this.idum += IM;
        }
        if (j < TABLE_SIZE) {
          this.iv[j] = this.idum;
        }
      }
      this.iy = this.iv[0];
    }

    k = (this.idum / IQ) | 0;
    this.idum = IA * (this.idum - k * IQ) - IR * k;
    if (this.idum < 0) {
      this.idum += IM;
    }
    j = (this.iy / NDIV) | 0;
    this.iy = this.iv[j];
    this.iv[j] = this.idum;

    return this.iy;
  }

  // The game's RandomFloat takes and returns floats and keeps the [0, 1) draw in one, so each step rounds to 32 bits.
  // In doubles, about half of the recoil table entries come out a few ulps off.
  randomFloat(low = 0, high = 1): number {
    const lowF = Math.fround(low);
    const highF = Math.fround(high);
    let value = Math.fround(AM * this.generate());
    if (value > RNMX) {
      value = Math.fround(RNMX);
    }

    return Math.fround(Math.fround(value * Math.fround(highF - lowF)) + lowF);
  }
}
