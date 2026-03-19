const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const mysql = require('mysql2/promise');

async function parseLog(logFile) {
  const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/);
  return lines
    .filter((l) => l && !l.startsWith('parsing'))
    .map((line) => line.split(','));
}

function getLogFile(files, outDir) {
  const logFile = path.join(outDir, `${path.basename(files, '-files')}-log.txt`);
  if (!fs.existsSync(logFile)) {
    throw new Error(`Log file not found: ${logFile}`);
  }
  console.log(`Reading pre-generated log: ${logFile}`);
  return logFile;
}

function cloneAndCheckout(dir, repo, branch) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    console.log(`Cloning ${repo} into ${dir}`);
    execSync(`git clone ${repo} ${dir}`, { stdio: 'inherit' });
  }
  if (branch) {
    execSync('git fetch', { cwd: dir, stdio: 'inherit' });
    execSync(`git checkout ${branch}`, { cwd: dir, stdio: 'inherit' });
    execSync('git pull', { cwd: dir, stdio: 'inherit' });
  }
}

async function createProject(conn, name, cesta) {
  const sql = 'INSERT IGNORE INTO projekty (nazev, cesta) VALUES (?, ?)';
  await conn.execute(sql, [name, cesta]);
}

async function getProjectId(conn, name, cesta) {
  const [rows] = await conn.execute(
    'SELECT id FROM projekty WHERE nazev = ? AND cesta = ?',
    [name, cesta]
  );
  return rows.length ? rows[0].id : null;
}

async function getProject(conn, id) {
  const [rows] = await conn.execute(
    'SELECT nazev, cesta FROM projekty WHERE id = ?',
    [id]
  );
  return rows.length ? rows[0] : null;
}

async function updateProjectDiskPath(conn, id, diskPath) {
  const sql = 'UPDATE projekty SET cestaNaDisku = ? WHERE id = ?';
  await conn.execute(sql, [diskPath, id]);
}

async function createBranchVersion(conn, projectId, verze, vetev) {
  const sql =
    'INSERT IGNORE INTO vetve_verze (projekt, verze, vetev) VALUES (?, ?, ?)';
  await conn.execute(sql, [projectId, verze, vetev]);
}

async function getBranchVersionId(conn, projectId, verze, vetev) {
  const [rows] = await conn.execute(
    'SELECT id FROM vetve_verze WHERE projekt = ? AND verze = ? AND vetev = ?',
    [projectId, verze, vetev]
  );
  return rows.length ? rows[0].id : null;
}

async function createDevice(conn, name, xmlName, filesName, vvId) {
  const sql =
    'INSERT IGNORE INTO zarizeni (nazev, vetev_verze, nazev_xml_soubor, nazev_files_soubor) VALUES (?, ?, ?, ?)';
  await conn.execute(sql, [name, vvId, xmlName, filesName]);
}

async function getDeviceId(conn, name, vvId) {
  const [rows] = await conn.execute(
    'SELECT id FROM zarizeni WHERE nazev = ? AND vetev_verze = ?',
    [name, vvId]
  );
  return rows.length ? rows[0].id : null;
}

async function getPackageId(conn, name, cesta) {
  const [rows] = await conn.execute(
    'SELECT id FROM repozitar_list WHERE nazev = ? AND cesta = ?',
    [name, cesta]
  );
  return rows.length ? rows[0].id : null;
}

async function ensurePackage(conn, name, cesta) {
  let id = await getPackageId(conn, name, cesta);
  if (!id) {
    await conn.execute('INSERT INTO repozitar_list (nazev, cesta) VALUES (?, ?)', [
      name,
      cesta,
    ]);
    id = await getPackageId(conn, name, cesta);
  }
  return id;
}

async function insertRepository(conn, row, deviceId, projectId) {
  const packageId = await ensurePackage(conn, row[0], row[1]);

  const repoSql =
    'INSERT IGNORE INTO repozitare (nazev, cesta, hash, datum, zarizeni, projekt, packageListId) VALUES (?, ?, ?, ?, ?, ?, ?)';
  await conn.execute(repoSql, [
    row[0],
    row[1],
    row[2],
    row[3],
    deviceId,
    projectId,
    packageId,
  ]);
}

async function parseToDB(conn, options) {
  const projectId = await getProjectId(conn, options.project, options.cesta);
  if (!projectId) {
    throw new Error('Project not found');
  }
  const vvId = await getBranchVersionId(
    conn,
    projectId,
    options.version,
    options.branch
  );
  if (!vvId) {
    await createBranchVersion(conn, projectId, options.version, options.branch);
  }
  const finalVvId =
    vvId || (await getBranchVersionId(conn, projectId, options.version, options.branch));

  let dir = path.join(options.directory, options.project, options.version);

  const nestedVersionDir = path.join(dir, options.version);
  if (fs.existsSync(nestedVersionDir) && fs.statSync(nestedVersionDir).isDirectory()) {
    console.log(`Found nested version folder, using: ${nestedVersionDir}`);
    dir = nestedVersionDir;
  }

  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.xml'));

  for (const xmlFile of files) {
    const xmlPath = path.join(dir, xmlFile);
    const match = /^(.*)@(.*)\./.exec(xmlFile);
    if (!match) continue;
    const projName = match[1];
    const pcName = match[2];
    const filesName = `${projName}@${pcName}-files`;
    const filesPath = path.join(dir, filesName);
    if (!fs.existsSync(filesPath)) continue;

    await createDevice(conn, pcName, xmlFile, filesName, finalVvId);
    const deviceId = await getDeviceId(conn, pcName, finalVvId);
    
    let logFile;
    try {
      logFile = getLogFile(filesPath, dir);
    } catch (error) {
      console.warn(`Log file not found for ${xmlFile}, skipping: ${error.message}`);
      continue;
    }
    
    if (!fs.existsSync(logFile)) continue;
    const rows = await parseLog(logFile);
    for (const row of rows) {
      if (row.length >= 4) {
        await insertRepository(conn, row, deviceId, projectId);
      }
    }
  }
}

async function main() {
  const argv = require('minimist')(process.argv.slice(2), {
    string: ['V'] 
  });
  if (argv.h || argv.help) {
    console.log(
      `Usage: node parseProject.js -p <dir> -c <git> -P <project> -b <branch> -V <version> [-i <id>] [-n] [-N] [-U] [-A]`
    );
    process.exit(0);
  }
  const options = {
    directory: argv.p || path.join(__dirname, '..'),
    cesta: argv.c || '',
    project: argv.P || '',
    branch: argv.b || '',
    version: argv.V || '',
    idProject: argv.i || 0,
    novy: argv.n || false,
    novyProject: argv.N || false,
    upravit: argv.U || false,
    aktualizovat: argv.A || false,
    specificImport: argv.S || false,
  };

  await run(options);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

async function run(options) {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: process.env.DB_NAME || 'projektdb',
  });

  try {
    const dir = path.join(options.directory, options.project, options.version);

    if (options.novy || options.novyProject) {
      cloneAndCheckout(dir, options.cesta, options.branch);
    } else if (options.aktualizovat) {
      if (fs.existsSync(dir)) {
        execSync(`git checkout ${options.branch}`, { cwd: dir, stdio: 'inherit' });
        execSync('git pull', { cwd: dir, stdio: 'inherit' });
      } else {
        console.log(`Directory doesn't exist, cloning first: ${dir}`);
        cloneAndCheckout(dir, options.cesta, options.branch);
      }
    } else if (options.specificImport) {
      if (!fs.existsSync(dir)) {
        console.log(`Specific import: Directory doesn't exist, cloning first: ${dir}`);
        cloneAndCheckout(dir, options.cesta, options.branch);
      } else {
        console.log(`Specific import mode - using existing directory for ${options.project} v${options.version} (${options.branch})`);
      }
    }

    if (options.novy || options.aktualizovat || options.specificImport) {
      await parseToDB(conn, options);
    }
  } finally {
    await conn.end();
  }
}

module.exports = { parseToDB, run };
