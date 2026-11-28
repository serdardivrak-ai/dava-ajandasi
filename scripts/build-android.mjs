import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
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

// Sabit imza anahtarı deposu ve parolaları (depo dışında: ~/.dava-ajandasi/)
const keystoreDir = join(homedir(), '.dava-ajandasi');
const keystorePath = join(keystoreDir, 'release.keystore');
const keystorePropsPath = join(keystoreDir, 'keystore.properties');
const legacyPropsPath = join(androidDir, 'keystore.properties');
const keyAlias = 'dava-ajandasi';

if (!existsSync(keystorePropsPath)) {
  if (existsSync(legacyPropsPath)) {
    mkdirSync(keystoreDir, { recursive: true, mode: 0o700 });
    writeFileSync(keystorePropsPath, readFileSync(legacyPropsPath, 'utf8'), { encoding: 'utf8', mode: 0o600 });
    unlinkSync(legacyPropsPath);
    console.log(`İmza yapılandırması anahtar deposunun yanına taşındı: ${keystorePropsPath}`);
  } else if (existsSync(keystorePath)) {
    console.error(
      `Hata: ${keystorePath} zaten var ama ${keystorePropsPath} bulunamadı.\n` +
      'Mevcut anahtar deposunun üzerine yazılmadı. keystore.properties dosyasını eski parolalarla yeniden oluşturun.'
    );
    process.exit(1);
  } else {
    mkdirSync(keystoreDir, { recursive: true, mode: 0o700 });
    const pass = randomBytes(24).toString('base64url');
    const keytoolCmd = join(env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
    execFileSync(keytoolCmd, [
      '-genkeypair',
      '-v',
      '-keystore', keystorePath,
      '-alias', keyAlias,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-storepass', pass,
      '-keypass', pass,
      '-dname', 'CN=Dava Ajandasi, O=Kisisel, C=TR'
    ], { cwd: kok, env, stdio: 'inherit' });

    const normalizedPath = keystorePath.replace(/\\/g, '/');
    writeFileSync(
      keystorePropsPath,
      `storeFile=${normalizedPath}\nstorePassword=${pass}\nkeyAlias=${keyAlias}\nkeyPassword=${pass}\n`,
      { encoding: 'utf8', mode: 0o600 }
    );
    console.log(`\n[UYARI] İmza anahtarı ve yapılandırma oluşturuldu: ${keystoreDir}`);
    console.log('~/.dava-ajandasi klasörünü (anahtar + parola) yedekleyin; ikisi birlikte kaybolursa güncelleme kurulamaz.\n');
  }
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
execFileSync(gradlew, ['assembleRelease'], { cwd: androidDir, env, stdio: 'inherit' });

const apkPath = join(androidDir, 'app/build/outputs/apk/release/app-release.apk');
if (!existsSync(apkPath)) {
  console.error('Hata: İmzalı APK dosyası üretilemedi:', apkPath);
  process.exit(1);
}
const kb = Math.round(statSync(apkPath).size / 1024);
console.log(`İmzalı sürüm APK hazır: ${apkPath} (${kb} KB)`);
