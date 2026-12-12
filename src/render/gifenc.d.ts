declare module 'gifenc' {
  type Palette = number[][];

  interface WriteFrameOptions {
    palette?: Palette;
    delay?: number; // ms
    repeat?: number; // 0 loops forever, -1 plays once
    transparent?: boolean;
    transparentIndex?: number;
    first?: boolean;
    dispose?: number;
  }

  interface Encoder {
    writeFrame(index: Uint8Array, width: number, height: number, options?: WriteFrameOptions): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
    reset(): void;
  }

  const gifenc: {
    GIFEncoder: (options?: { auto?: boolean; initialCapacity?: number }) => Encoder;
    quantize: (rgba: Uint8Array | Uint8ClampedArray, maxColors: number, options?: object) => Palette;
    applyPalette: (rgba: Uint8Array | Uint8ClampedArray, palette: Palette, format?: string) => Uint8Array;
  };

  export default gifenc;
}
