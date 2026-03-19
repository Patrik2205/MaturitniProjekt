const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const xml2js = require('xml2js');
const logger = require('../utils/winstonLogger');

/**
 * Resolve the physical filesystem path to project/version directory
 * Handles nested version directories (e.g., smartgrid/2.0/2.0/)
 */
function resolveProjectPath(projectName, version) {
  const basePath = process.env.PROJECTS_BASE_PATH || path.join(__dirname, '..', '..');
  const standardPath = path.join(basePath, projectName, version);

  // Check for nested version directory
  const nestedPath = path.join(standardPath, version);

  if (fs.existsSync(nestedPath) && fs.statSync(nestedPath).isDirectory()) {
    return nestedPath;
  }

  return standardPath;
}

/**
 * Query database to find all XML files that reference this package
 */
async function findAffectedXMLFiles(db, cesta, repoId) {
  let sql = `
    SELECT DISTINCT
      p.id as project_id,
      p.nazev as project_name,
      p.cesta as project_git_url,
      vv.verze,
      vv.vetev as branch,
      z.nazev as device_name,
      z.nazev_xml_soubor as xml_file
    FROM repozitare r
    JOIN zarizeni z ON r.zarizeni = z.id
    JOIN vetve_verze vv ON z.vetev_verze = vv.id
    JOIN projekty p ON vv.projekt = p.id
    WHERE r.cesta = ?
  `;
  const params = [cesta];

  if (repoId) {
    sql += ' AND r.id = ?';
    params.push(repoId);
  }

  sql += ' ORDER BY p.nazev, vv.verze, z.nazev_xml_soubor';

  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) {
        reject(err);
      } else {
        resolve(results);
      }
    });
  });
}

/**
 * Create backup of XML file
 */
function backupXMLFile(xmlFilePath) {
  const backupPath = `${xmlFilePath}.backup`;
  fs.copyFileSync(xmlFilePath, backupPath);
  return backupPath;
}

/**
 * Restore XML file from backup
 */
function restoreXMLFile(xmlFilePath, backupPath) {
  if (fs.existsSync(backupPath)) {
    fs.copyFileSync(backupPath, xmlFilePath);
    fs.unlinkSync(backupPath);
  }
}

/**
 * Update mark attribute in a single XML file
 */
async function updateXMLMark(xmlFilePath, repository, newHash) {
  try {
    // Read XML file
    const xmlContent = fs.readFileSync(xmlFilePath, 'utf8');

    // Parse XML
    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(xmlContent);

    // Find and update package(s) with matching repository
    let updated = false;
    const packages = result.packages?.package;

    if (!packages) {
      return false;
    }

    // Handle both single package and array of packages
    const packageArray = Array.isArray(packages) ? packages : [packages];

    packageArray.forEach(pkg => {
      if (pkg.$ && pkg.$.repository === repository) {
        pkg.$.mark = newHash;
        pkg.$.markDate = new Date().toUTCString();
        updated = true;
      }
    });

    if (updated) {
      // Build XML back with formatting
      const builder = new xml2js.Builder({
        xmldec: { version: '1.0', encoding: 'utf-8' }
      });
      const newXml = builder.buildObject(result);

      // Write to file
      fs.writeFileSync(xmlFilePath, newXml, 'utf8');
    }

    return updated;

  } catch (error) {
    throw new Error(`Failed to update XML ${xmlFilePath}: ${error.message}`);
  }
}

/**
 * Commit and push changes to git repository
 */
async function commitAndPushChanges(repoPath, branch, message, files) {
  try {
    // Verify we're in a git repository
    execSync('git status', { cwd: repoPath, stdio: 'pipe' });

    // Checkout correct branch
    execSync(`git checkout ${branch}`, { cwd: repoPath, stdio: 'pipe' });

    // Pull latest changes to avoid conflicts
    execSync('git pull', { cwd: repoPath, stdio: 'pipe' });

    // Stage files (use relative paths from repo root)
    files.forEach(filePath => {
      const relPath = path.relative(repoPath, filePath);
      execSync(`git add "${relPath}"`, { cwd: repoPath, stdio: 'pipe' });
    });

    // Commit with message (escape quotes)
    const escapedMessage = message.replace(/"/g, '\\"').replace(/`/g, '\\`');
    execSync(`git commit -m "${escapedMessage}"`, { cwd: repoPath, stdio: 'pipe' });

    // Push to origin
    execSync(`git push origin ${branch}`, { cwd: repoPath, stdio: 'pipe' });

    return {
      success: true,
      repoPath,
      branch,
      filesCommitted: files.length
    };

  } catch (error) {
    return {
      success: false,
      repoPath,
      error: error.message,
      stderr: error.stderr?.toString()
    };
  }
}

/**
 * Generate descriptive commit message
 */
function generateCommitMessage(cesta, newHash, userEmail, affectedFiles) {
  const shortHash = newHash.substring(0, 12);
  const fileList = affectedFiles.map(f => `  - ${f.xml_file}`).join('\n');

  return `Update package hash: ${cesta}

Package repository: ${cesta}
New hash: ${shortHash}
Updated by: ${userEmail}

XML files updated (${affectedFiles.length}):
${fileList}

Generated by webapp-backend hash management system`;
}

/**
 * Group affected files by their git repository
 */
function groupFilesByRepository(affectedFiles) {
  const filesByRepo = new Map();

  for (const file of affectedFiles) {
    const projectPath = resolveProjectPath(file.project_name, file.verze);
    const xmlFilePath = path.join(projectPath, file.xml_file);

    // Group by repository path for batch git operations
    if (!filesByRepo.has(projectPath)) {
      filesByRepo.set(projectPath, {
        branch: file.branch,
        files: []
      });
    }

    filesByRepo.get(projectPath).files.push({
      ...file,
      xmlFilePath
    });
  }

  return filesByRepo;
}

/**
 * Main entry point - syncs hash from database to XML files and commits to git
 */
async function syncHashToGit(db, cesta, newHash, userEmail, repoId, autoCommit = true) {
  const results = {
    databaseUpdate: true, // Assumed already done
    xmlUpdates: [],
    gitOperations: [],
    errors: []
  };

  const backups = []; // Track all backups for rollback

  try {
    // 1. Find all affected XML files
    const affectedFiles = await findAffectedXMLFiles(db, cesta, repoId);

    if (affectedFiles.length === 0) {
      results.errors.push({
        stage: 'query',
        message: 'No XML files found for this package path'
      });
      return results;
    }

    // 2. Group by repository
    const filesByRepo = groupFilesByRepository(affectedFiles);

    // 3. Verify all files exist and create backups
    for (const [repoPath, repoData] of filesByRepo) {
      for (const file of repoData.files) {
        if (!fs.existsSync(file.xmlFilePath)) {
          results.errors.push({
            stage: 'file_check',
            file: file.xmlFilePath,
            message: 'XML file not found on disk'
          });

          // Rollback all backups
          backups.forEach(backup => {
            try {
              restoreXMLFile(backup.xmlFilePath, backup.backupPath);
            } catch (e) {
              logger.error('Error restoring backup', { error: e.message });
            }
          });

          return results;
        }

        // Create backup
        const backupPath = backupXMLFile(file.xmlFilePath);
        backups.push({ xmlFilePath: file.xmlFilePath, backupPath });
      }
    }

    // 4. Update all XML files (with rollback on any failure)
    for (const [repoPath, repoData] of filesByRepo) {
      for (const file of repoData.files) {
        try {
          const updated = await updateXMLMark(
            file.xmlFilePath,
            cesta,
            newHash
          );

          if (updated) {
            results.xmlUpdates.push({
              success: true,
              file: file.xml_file,
              project: file.project_name,
              version: file.verze
            });
          } else {
            // Package not found in XML - this is an error
            results.errors.push({
              stage: 'xml_update',
              file: file.xml_file,
              message: 'Package not found in XML file'
            });

            // Rollback all changes
            backups.forEach(backup => {
              try {
                restoreXMLFile(backup.xmlFilePath, backup.backupPath);
              } catch (e) {
                logger.error('Error restoring backup', { error: e.message });
              }
            });

            return results;
          }

        } catch (error) {
          results.errors.push({
            stage: 'xml_update',
            file: file.xml_file,
            message: error.message
          });

          // Rollback all changes
          backups.forEach(backup => {
            try {
              restoreXMLFile(backup.xmlFilePath, backup.backupPath);
            } catch (e) {
              logger.error('Error restoring backup', { error: e.message });
            }
          });

          return results;
        }
      }
    }

    // 5. All XML updates succeeded - delete backups and proceed to git
    backups.forEach(backup => {
      try {
        if (fs.existsSync(backup.backupPath)) {
          fs.unlinkSync(backup.backupPath);
        }
      } catch (e) {
        logger.error('Error deleting backup', { error: e.message });
      }
    });

    // 6. Commit and push changes for each repository (skip if autoCommit is false)
    if (autoCommit) {
      for (const [repoPath, repoData] of filesByRepo) {
        const updatedFiles = repoData.files.map(f => f.xmlFilePath);

        if (updatedFiles.length > 0) {
          try {
            const commitMessage = generateCommitMessage(
              cesta,
              newHash,
              userEmail,
              repoData.files
            );

            const gitResult = await commitAndPushChanges(
              repoPath,
              repoData.branch,
              commitMessage,
              updatedFiles
            );

            results.gitOperations.push(gitResult);

            if (!gitResult.success) {
              results.errors.push({
                stage: 'git_commit',
                repo: repoPath,
                message: gitResult.error || 'Git operation failed'
              });
            }

          } catch (error) {
            results.errors.push({
              stage: 'git_commit',
              repo: repoPath,
              message: error.message
            });
          }
        }
      }
    } else {
      results.gitSkipped = true;
    }

  } catch (error) {
    results.errors.push({
      stage: 'sync_main',
      message: error.message
    });

    // Rollback all backups on unexpected error
    backups.forEach(backup => {
      try {
        restoreXMLFile(backup.xmlFilePath, backup.backupPath);
      } catch (e) {
        logger.error('Error restoring backup', { error: e.message });
      }
    });
  }

  return results;
}

/**
 * Commit and push all pending (uncommitted) changes across all project directories
 */
async function commitAllPendingChanges(db, userEmail) {
  const results = [];

  try {
    // Find all distinct project+version combos
    const sql = `
      SELECT DISTINCT
        p.nazev as project_name,
        vv.verze,
        vv.vetev as branch
      FROM projekty p
      JOIN vetve_verze vv ON vv.projekt = p.id
      ORDER BY p.nazev, vv.verze
    `;

    const rows = await new Promise((resolve, reject) => {
      db.query(sql, (err, res) => {
        if (err) reject(err);
        else resolve(res);
      });
    });

    for (const row of rows) {
      const projectPath = resolveProjectPath(row.project_name, row.verze);

      if (!fs.existsSync(projectPath)) continue;

      try {
        // Check for uncommitted changes
        const status = execSync('git status --porcelain', { cwd: projectPath, stdio: 'pipe' }).toString().trim();
        if (!status) continue;

        // Stage all changes
        execSync('git add -A', { cwd: projectPath, stdio: 'pipe' });

        // Commit
        const message = `Commit pending XML changes\n\nCommitted by: ${userEmail || 'unknown'}\nGenerated by webapp-backend hash management system`;
        const escapedMessage = message.replace(/"/g, '\\"').replace(/`/g, '\\`');
        execSync(`git commit -m "${escapedMessage}"`, { cwd: projectPath, stdio: 'pipe' });

        // Push
        execSync(`git push origin ${row.branch}`, { cwd: projectPath, stdio: 'pipe' });

        results.push({
          success: true,
          project: row.project_name,
          version: row.verze,
          branch: row.branch,
          repoPath: projectPath
        });
      } catch (error) {
        // Skip repos with no changes (git commit fails if nothing to commit)
        if (error.message && error.message.includes('nothing to commit')) continue;

        results.push({
          success: false,
          project: row.project_name,
          version: row.verze,
          branch: row.branch,
          repoPath: projectPath,
          error: error.message,
          stderr: error.stderr?.toString()
        });
      }
    }
  } catch (error) {
    results.push({
      success: false,
      error: `Failed to query projects: ${error.message}`
    });
  }

  return results;
}

module.exports = {
  syncHashToGit,
  findAffectedXMLFiles,
  updateXMLMark,
  commitAndPushChanges,
  commitAllPendingChanges,
  resolveProjectPath,
  backupXMLFile,
  restoreXMLFile,
  generateCommitMessage,
  groupFilesByRepository
};
