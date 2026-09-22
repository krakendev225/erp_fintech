import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

function findPgBinary(binaryName) {
  try {
    execSync(`${binaryName} --version`, { stdio: 'ignore' });
    return binaryName;
  } catch (e) {
    const baseDir = 'C:\\Program Files\\PostgreSQL';
    if (fs.existsSync(baseDir)) {
      const dirs = fs.readdirSync(baseDir);
      for (const ver of dirs.sort().reverse()) {
        const candidate = path.join(baseDir, ver, 'bin', `${binaryName}.exe`);
        if (fs.existsSync(candidate)) {
          return `"${candidate}"`;
        }
      }
    }
    return null;
  }
}

export function performRestore() {
  const args = process.argv.slice(2);
  const dumpFileArg = args.find((a) => !a.startsWith('--'));
  const hasConfirm = args.includes('--confirm');

  if (!dumpFileArg) {
    throw new Error('Please specify a backup file path. Example: node scripts/restore-db.js backups/pehnawa_erp_backup_20260922.dump --confirm');
  }

  if (!hasConfirm) {
    throw new Error('Restoration is a destructive operation. You MUST include the --confirm flag to proceed.');
  }

  const dumpPath = path.resolve(dumpFileArg);
  if (!fs.existsSync(dumpPath)) {
    throw new Error(`Specified backup dump file '${dumpPath}' does not exist.`);
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL environment variable is required for restoration.');
  }

  const pgRestoreBin = findPgBinary('pg_restore');
  if (!pgRestoreBin) {
    throw new Error('pg_restore executable not found in PATH or C:\\Program Files\\PostgreSQL.');
  }

  const cleanUrl = dbUrl.split('?')[0];
  const safeUrl = cleanUrl.replace(/:([^:@]+)@/, ':****@');
  console.log(`Starting PostgreSQL restoration...`);
  console.log(`Source Dump: ${dumpPath}`);
  console.log(`Target Database: ${safeUrl}`);

  const cmd = `${pgRestoreBin} --clean --no-owner --dbname="${cleanUrl}" "${dumpPath}"`;
  execSync(cmd, { stdio: 'inherit' });

  console.log(`✅ Restoration successfully completed from: ${dumpPath}`);
}

if (process.argv[1] && process.argv[1].endsWith('restore-db.js')) {
  try {
    performRestore();
  } catch (err) {
    console.error(`❌ Restoration failed: ${err.message}`);
    process.exit(1);
  }
}
