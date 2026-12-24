import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8').trim();
const accepted = new Set([
  'MIT', 'Apache-2.0', 'ISC', 'BSD-3-Clause', '(MPL-2.0 OR Apache-2.0)',
  'CC0-1.0', '(MIT AND Zlib)', 'Unlicense', '0BSD',
]);

// Some packages include the grant in README or only in their upstream repo.
export function notices() {
  const pkg = JSON.parse(read('package.json'));
  for (const version of Object.values({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.overrides })) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Pin an exact version: ' + version);
  }
  const sections = new Map();
  const { packages } = JSON.parse(read('package-lock.json'));
  for (const [path, entry] of Object.entries(packages)) {
    if (!path || entry.dev) continue;
    const name = path.split('node_modules/').pop();
    // Sass lists this macOS file watcher in the lockfile on every platform.
    // It is a Node-only tool and never enters either browser build.
    if (name === 'fsevents' && entry.optional) continue;
    const license = entry.license || ({ fuzzy: 'MIT', khroma: 'MIT' })[name];
    if (!accepted.has(license)) throw Error('Review license for ' + name);
    const key = name + '@' + entry.version + ' (' + license + ')';
    if (sections.has(key)) continue;
    const filenames = readdirSync(path).filter(f => /^(licen[cs]e|copying|notice)([.-]|$)/i.test(f));
    let grant = filenames.sort().map(f => read(path + '/' + f)).join('\n\n');
    if (name === 'fastdom' || name === 'strictdom') {
      grant = read(path + '/README.md').split('## License').at(-1).trim();
    }
    if (name === '@excalidraw/excalidraw' || name.startsWith('@radix-ui/')) {
      grant = 'See NOTICE above.';
    }
    if (!grant) throw Error('Missing license text for ' + name);
    sections.set(key, grant);
  }
  return [read('LICENSE'), read('NOTICE'), ...Array.from(sections).sort().map(
    ([name, grant]) => name + '\n' + grant
  )].join('\n\n');
}
