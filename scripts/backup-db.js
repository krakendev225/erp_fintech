import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

function findPgBinary(binaryName) {
  // Check if binaryName works directly in PATH
  try {
    execSync(`${binaryName} --version`, { stdio: 'ignore' });
    return binaryName;
  } catch (e) {
    // Search standard Windows PostgreSQL install paths
    const baseDir = 'C:\\Program Files\\PostgreSQL';
    if (fs.existsSync(baseDir)) {
      const dirs = fs.readdirSync(baseDir);
      for (const ver of dirs.sort().reverse()) {
        const candidate = path.join(baseDir, ver, 'bin', `${binaryName}.exe`);
        if (fs.existsSync(candidate)) {
          return `"${candidate}"`;
        }
        const candidatePgAdmin = path.join(baseDir, ver, 'pgAdmin 4', 'runtime', `${binaryName}.exe`);
        if (fs.existsSync(candidatePgAdmin)) {
          return `"${candidatePgAdmin}"`;
        }
      }
    }
    return null;
  }
}

export function performBackup() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL environment variable is required for backup.');
  }

  const pgDumpBin = findPgBinary('pg_dump');
  if (!pgDumpBin) {
    throw new Error('pg_dump executable not found in PATH or C:\\Program Files\\PostgreSQL.');
  }

  const backupsDir = path.resolve('backups');
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const now = new Date();
  const timestamp = now.toISOString().replace(/[-T:]/g, '').split('.')[0]; // YYYYMMDDHHMMSS
  const filename = `pehnawa_erp_backup_${timestamp}.dump`;
  const outputPath = path.join(backupsDir, filename);

  console.log(`Starting PostgreSQL custom-archive backup...`);
  const cleanUrl = dbUrl.split('?')[0];
  const safeUrl = cleanUrl.replace(/:([^:@]+)@/, ':****@');
  console.log(`Target Database: ${safeUrl}`);

  const cmd = `${pgDumpBin} -Fc --dbname="${cleanUrl}" -f "${outputPath}"`;
  execSync(cmd, { stdio: 'inherit' });

  console.log(`✅ Backup successfully created: ${outputPath}`);
  return outputPath;
}

if (process.argv[1] && process.argv[1].endsWith('backup-db.js')) {
  try {
    performBackup();
  } catch (err) {
    console.error(`❌ Backup failed: ${err.message}`);
    process.exit(1);
  }
}
