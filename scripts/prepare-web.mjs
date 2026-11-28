import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(kok, 'www');
mkdirSync(webDir, { recursive: true });
copyFileSync(join(kok, 'index.html'), join(webDir, 'index.html'));
console.log('www/index.html hazırlandı.');
