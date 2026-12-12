import { parseArgs } from 'node:util';
import type { ParseArgsOptionsConfig } from 'node:util';

interface Positionals {
  min?: number;
  max?: number;
}

export function parseCommandLine<const T extends ParseArgsOptionsConfig>(
  usage: string,
  options: T,
  { min = 0, max = Infinity }: Positionals = {},
) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`usage: ${usage}`);
    process.exit(0);
  }

  const fail = (message: string): never => {
    console.error(`${message}\nusage: ${usage}`);
    process.exit(1);
  };

  const config = { args, options, allowPositionals: true, strict: true } as const;
  let parsed: ReturnType<typeof parseArgs<typeof config>>;
  try {
    parsed = parseArgs(config);
  } catch (error) {
    return fail((error as Error).message);
  }

  const count = parsed.positionals.length;
  if (count < min) {
    fail('missing argument');
  }

  if (count > max) {
    fail(`unexpected argument: ${parsed.positionals[max]}`);
  }

  return parsed;
}
