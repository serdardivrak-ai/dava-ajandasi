import { execFileSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(kok, 'android');

function ilkMevcut(yollar) {
  return yollar.find(y => y && existsSync(y));
}

const env = { ...process.env };

if (!env.JAVA_HOME || !existsSync(env.JAVA_HOME)) {
  const javaHome = ilkMevcut([
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/lib/jvm/java-17-openjdk-amd64'
  ]);
  if (javaHome) {
    env.JAVA_HOME = javaHome;
    env.PATH = `${join(javaHome, 'bin')}:${env.PATH || ''}`;
  }
}

const sdkDir = ilkMevcut([
  env.ANDROID_HOME,
  env.ANDROID_SDK_ROOT,
  join(homedir(), 'Library/Android/sdk'),
  join(homedir(), 'Android/Sdk')
]);

if (sdkDir) {
  env.ANDROID_HOME = sdkDir;
  env.ANDROID_SDK_ROOT = sdkDir;
}

if (!env.JAVA_HOME) {
  console.error('Hata: JAVA_HOME (JDK 17) bulunamadı.');
  process.exit(1);
}
if (!sdkDir) {
  console.error('Hata: Android SDK bulunamadı (ANDROID_HOME).');
  process.exit(1);
}

execFileSync(process.execPath, [join(kok, 'scripts/prepare-web.mjs')], { cwd: kok, env, stdio: 'inherit' });

const localProps = join(androidDir, 'local.properties');
if (existsSync(androidDir) && !existsSync(localProps)) {
  const escaped = sdkDir.replace(/\\/g, '\\\\');
  writeFileSync(localProps, `sdk.dir=${escaped}\n`, 'utf8');
}

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npxCmd, ['cap', 'sync', 'android'], { cwd: kok, env, stdio: 'inherit' });

const gradlew = join(androidDir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
execFileSync(gradlew, ['assembleDebug'], { cwd: androidDir, env, stdio: 'inherit' });

const apkPath = join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk');
if (!existsSync(apkPath)) {
  console.error('Hata: APK dosyası üretilemedi:', apkPath);
  process.exit(1);
}
const kb = Math.round(statSync(apkPath).size / 1024);
console.log(`APK hazır: ${apkPath} (${kb} KB)`);
