require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const { exec } = require('child_process');
const { run: runParseProject } = require('../scripts/parseProject');
const { initializeLogger, logActionAsync } = require('./utils/logger');
const xmlSyncService = require('./services/xmlSyncService');
const logger = require('./utils/winstonLogger');

const app = express();
const port = process.env.PORT || 5000;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(',');
app.use(cors({
    origin: allowedOrigins,
    credentials: true
}));

const db = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: process.env.DB_PORT || '3306',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: process.env.DB_NAME || 'projektdb',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Verify connectivity and initialize action logger
(async () => {
    try {
        await db.promise().query('SELECT 1');
        logger.info('Connected to the MySQL database');

        const actionLogger = initializeLogger(db);
        await actionLogger.initialize();
    } catch (err) {
        logger.error('Error connecting to the database', { error: err.message });
    }
})();

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Request logging middleware
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        const level = res.statusCode >= 400 ? 'warn' : 'info';
        logger[level](`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
    });
    next();
});

// Simple email-based login
app.post('/api/login', async (req, res) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    try {
        const sql = 'SELECT id, email, role, managed_repositories FROM uzivatele WHERE email = ?';
        const [results] = await db.promise().query(sql, [email]);

        if (results.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.status(200).json(results[0]);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error logging in' });
    }
});

// POST endpoint to handle adding a project
app.post('/api/projekty/novy', async (req, res) => {
    const { nazev, cesta, userEmail } = req.body;

    try {
        const checkSql = 'SELECT id FROM projekty WHERE nazev = ? AND cesta = ?';
        const [rows] = await db.promise().query(checkSql, [nazev, cesta]);

        if (rows.length > 0) {
            return res.status(409).json({ error: 'Project already exists' });
        }

        const sql = 'INSERT INTO projekty (nazev, cesta) VALUES (?, ?)';
        const [result] = await db.promise().query(sql, [nazev, cesta]);
        logger.info('New project added', { id: result.insertId });

        res.status(201).json('Project added successfully');

        if (userEmail) {
            logActionAsync(userEmail, 'create', 'projekty', {
                id: result.insertId,
                nazev,
                cesta
            }, null, { nazev, cesta });
        }
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error adding project' });
    }
});

// DELETE endpoint to delete a project and all its children
app.delete('/api/projekty/:id', async (req, res) => {
    const { id } = req.params;
    const { userId, userEmail } = req.query;

    try {
        const [userRows] = await db.promise().query('SELECT role FROM uzivatele WHERE id = ?', [userId]);
        if (userRows.length === 0) return res.status(404).json({ error: 'User not found' });
        if (userRows[0].role !== 'admin') return res.status(403).json({ error: 'Forbidden' });

        const [beforeRows] = await db.promise().query('SELECT id, nazev, cesta FROM projekty WHERE id = ?', [id]);
        if (beforeRows.length === 0) return res.status(404).json({ error: 'Project not found' });
        const beforeState = beforeRows[0];

        const conn = await db.promise().getConnection();
        try {
            await conn.beginTransaction();
            await conn.query(
                `DELETE r FROM repozitare r
                 JOIN zarizeni z ON r.zarizeni = z.id
                 JOIN vetve_verze vv ON z.vetev_verze = vv.id
                 WHERE vv.projekt = ?`, [id]
            );
            await conn.query(
                `DELETE FROM repozitar_list WHERE id NOT IN (SELECT DISTINCT packageListId FROM repozitare WHERE packageListId IS NOT NULL)`
            );
            await conn.query(
                `DELETE z FROM zarizeni z
                 JOIN vetve_verze vv ON z.vetev_verze = vv.id
                 WHERE vv.projekt = ?`, [id]
            );
            await conn.query('DELETE FROM vetve_verze WHERE projekt = ?', [id]);
            await conn.query('DELETE FROM projekty WHERE id = ?', [id]);
            await conn.commit();
        } catch (txErr) {
            await conn.rollback();
            throw txErr;
        } finally {
            conn.release();
        }

        res.status(200).json({ message: 'Project deleted successfully' });

        if (userEmail) {
            logActionAsync(userEmail, 'delete', 'projekty', { id }, beforeState, null);
        }
    } catch (err) {
        logger.error('Error deleting project', { error: err.message });
        return res.status(500).json({ error: 'Error deleting project' });
    }
});

// GET endpoint to fetch all projects
app.get('/api/projekty/select/vse', async (req, res) => {
    const search = req.query.search || '';
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const searchPattern = `%${search}%`;

    try {
        const [countResults] = await db.promise().query(
            'SELECT COUNT(*) AS total FROM projekty WHERE nazev LIKE ? OR cesta LIKE ?',
            [searchPattern, searchPattern]
        );
        const total = countResults[0].total;

        const [results] = await db.promise().query(
            'SELECT id, nazev, cesta FROM projekty WHERE nazev LIKE ? OR cesta LIKE ? ORDER BY nazev LIMIT ? OFFSET ?',
            [searchPattern, searchPattern, limit, offset]
        );
        res.status(200).json({ items: results, total, limit, offset });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching projects' });
    }
});

// GET endpoint to fetch project by id
app.get('/api/projekty/select/vse/id', async (req, res) => {
    const { id } = req.query;

    if (!id) {
        return res.status(400).json({ error: 'ID parameter is required' });
    }

    try {
        const [results] = await db.promise().query(
            'SELECT id, nazev, cesta FROM projekty WHERE id = ?', [id]
        );

        if (results.length === 0) {
            return res.status(404).json({ error: 'Project not found' });
        }

        res.status(200).json(results[0]);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching project' });
    }
});

// GET endpoint to fetch project ID by name and path
app.get('/api/projekty/select/id', async (req, res) => {
    const { nazev, cesta } = req.query;

    try {
        const [results] = await db.promise().query(
            'SELECT id FROM projekty WHERE nazev = ? AND cesta = ?', [nazev, cesta]
        );
        if (results.length === 0) {
            return res.status(404).json({ error: 'Project not found' });
        }
        res.status(200).json(results[0]);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching project ID' });
    }
});

// GET projects accessible for a user
app.get('/api/projekty/select/user', async (req, res) => {
    const { userId } = req.query;
    const search = req.query.search || '';
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const searchPattern = `%${search}%`;

    if (!userId) {
        return res.status(400).json({ error: 'userId parameter is required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let countSql, dataSql, countParams, dataParams;

        if (user.role === 'admin') {
            countSql = 'SELECT COUNT(*) AS total FROM projekty WHERE nazev LIKE ? OR cesta LIKE ?';
            countParams = [searchPattern, searchPattern];
            dataSql = 'SELECT id, nazev, cesta FROM projekty WHERE nazev LIKE ? OR cesta LIKE ? ORDER BY nazev LIMIT ? OFFSET ?';
            dataParams = [searchPattern, searchPattern, limit, offset];
        } else {
            countSql = `SELECT COUNT(DISTINCT p.id) AS total
                         FROM projekty p
                         JOIN repozitare r ON r.projekt = p.id
                         WHERE FIND_IN_SET(r.packageListId, ?) > 0
                         AND (p.nazev LIKE ? OR p.cesta LIKE ?)`;
            countParams = [user.managed_repositories, searchPattern, searchPattern];
            dataSql = `SELECT DISTINCT p.id, p.nazev, p.cesta
                         FROM projekty p
                         JOIN repozitare r ON r.projekt = p.id
                         WHERE FIND_IN_SET(r.packageListId, ?) > 0
                         AND (p.nazev LIKE ? OR p.cesta LIKE ?)
                         ORDER BY p.nazev LIMIT ? OFFSET ?`;
            dataParams = [user.managed_repositories, searchPattern, searchPattern, limit, offset];
        }

        const [countResults] = await db.promise().query(countSql, countParams);
        const total = countResults[0].total;
        const [results] = await db.promise().query(dataSql, dataParams);
        res.status(200).json({ items: results, total, limit, offset });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching projects' });
    }
});

// GET packages accessible for a user
app.get('/api/repozitar_list/select/user', async (req, res) => {
    const { userId } = req.query;
    const search = req.query.search || '';
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const searchPattern = `%${search}%`;

    if (!userId) {
        return res.status(400).json({ error: 'userId parameter is required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let countSql, dataSql, countParams, dataParams;

        if (user.role === 'admin') {
            countSql = 'SELECT COUNT(*) AS total FROM repozitar_list WHERE nazev LIKE ? OR cesta LIKE ?';
            countParams = [searchPattern, searchPattern];
            dataSql = 'SELECT id, nazev, cesta FROM repozitar_list WHERE nazev LIKE ? OR cesta LIKE ? ORDER BY nazev LIMIT ? OFFSET ?';
            dataParams = [searchPattern, searchPattern, limit, offset];
        } else {
            countSql = 'SELECT COUNT(*) AS total FROM repozitar_list WHERE FIND_IN_SET(id, ?) > 0 AND (nazev LIKE ? OR cesta LIKE ?)';
            countParams = [user.managed_repositories, searchPattern, searchPattern];
            dataSql = 'SELECT id, nazev, cesta FROM repozitar_list WHERE FIND_IN_SET(id, ?) > 0 AND (nazev LIKE ? OR cesta LIKE ?) ORDER BY nazev LIMIT ? OFFSET ?';
            dataParams = [user.managed_repositories, searchPattern, searchPattern, limit, offset];
        }

        const [countResults] = await db.promise().query(countSql, countParams);
        const total = countResults[0].total;
        const [results] = await db.promise().query(dataSql, dataParams);
        res.status(200).json({ items: results, total, limit, offset });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching packages' });
    }
});

// GET all packages
app.get('/api/repozitar_list/select/vse', async (req, res) => {
    const search = req.query.search || '';
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const searchPattern = `%${search}%`;

    try {
        const [countResults] = await db.promise().query(
            'SELECT COUNT(*) AS total FROM repozitar_list WHERE nazev LIKE ? OR cesta LIKE ?',
            [searchPattern, searchPattern]
        );
        const total = countResults[0].total;

        const [results] = await db.promise().query(
            'SELECT id, nazev, cesta FROM repozitar_list WHERE nazev LIKE ? OR cesta LIKE ? ORDER BY nazev LIMIT ? OFFSET ?',
            [searchPattern, searchPattern, limit, offset]
        );
        res.status(200).json({ items: results, total, limit, offset });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching packages' });
    }
});

// POST endpoint to handle adding a record to vetve_verze
app.post('/api/vetve_verze/novy', async (req, res) => {
    const { verze, vetev, projekt, userEmail } = req.body;

    try {
        const checkSql = 'SELECT id FROM vetve_verze WHERE verze = ? AND vetev = ? AND projekt = ?';
        const [rows] = await db.promise().query(checkSql, [verze, vetev, projekt]);

        if (rows.length > 0) {
            return res.status(409).json({ error: 'Record already exists' });
        }

        const sql = 'INSERT INTO vetve_verze (verze, vetev, projekt) VALUES (?, ?, ?)';
        const [result] = await db.promise().query(sql, [verze, vetev, projekt]);
        logger.info('New record added to vetve_verze', { id: result.insertId });

        res.status(201).json('Record added successfully');

        if (userEmail) {
            logActionAsync(userEmail, 'create', 'vetve_verze', {
                id: result.insertId,
                verze,
                vetev,
                projekt
            }, null, { verze, vetev, projekt });
        }
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error adding record to vetve_verze' });
    }
});

// DELETE endpoint to delete a vetve_verze and all its children
app.delete('/api/vetve_verze/:id', async (req, res) => {
    const { id } = req.params;
    const { userId, userEmail } = req.query;

    try {
        const [userRows] = await db.promise().query('SELECT role FROM uzivatele WHERE id = ?', [userId]);
        if (userRows.length === 0) return res.status(404).json({ error: 'User not found' });
        if (userRows[0].role !== 'admin') return res.status(403).json({ error: 'Forbidden' });

        const [beforeRows] = await db.promise().query(
            'SELECT id, verze, vetev, projekt FROM vetve_verze WHERE id = ?', [id]
        );
        if (beforeRows.length === 0) return res.status(404).json({ error: 'Version not found' });
        const beforeState = beforeRows[0];

        const conn = await db.promise().getConnection();
        try {
            await conn.beginTransaction();
            await conn.query(
                `DELETE r FROM repozitare r
                 JOIN zarizeni z ON r.zarizeni = z.id
                 WHERE z.vetev_verze = ?`, [id]
            );
            await conn.query(
                `DELETE FROM repozitar_list WHERE id NOT IN (SELECT DISTINCT packageListId FROM repozitare WHERE packageListId IS NOT NULL)`
            );
            await conn.query('DELETE FROM zarizeni WHERE vetev_verze = ?', [id]);
            await conn.query('DELETE FROM vetve_verze WHERE id = ?', [id]);
            await conn.commit();
        } catch (txErr) {
            await conn.rollback();
            throw txErr;
        } finally {
            conn.release();
        }

        res.status(200).json({ message: 'Version deleted successfully' });

        if (userEmail) {
            logActionAsync(userEmail, 'delete', 'vetve_verze', { id }, beforeState, null);
        }
    } catch (err) {
        logger.error('Error deleting version', { error: err.message });
        return res.status(500).json({ error: 'Error deleting version' });
    }
});

// GET endpoint to fetch all versions and branches by project ID
app.get('/api/vetve_verze/select', async (req, res) => {
    const { projekt } = req.query;

    if (!projekt) {
        return res.status(400).json({ error: 'projekt parameter is required' });
    }

    logger.debug('Loading versions for project', { projekt });

    try {
        const [results] = await db.promise().query(
            'SELECT id, verze, vetev FROM vetve_verze WHERE projekt = ? ORDER BY verze DESC, vetev', [projekt]
        );
        logger.debug('Found versions', { count: results.length });
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching records from vetve_verze' });
    }
});

// GET versions accessible for a user
app.get('/api/vetve_verze/select/user', async (req, res) => {
    const { projekt, userId } = req.query;

    if (!projekt || !userId) {
        return res.status(400).json({ error: 'projekt and userId parameters are required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let sql, values;

        if (user.role === 'admin') {
            sql = 'SELECT id, verze, vetev FROM vetve_verze WHERE projekt = ? ORDER BY verze DESC, vetev';
            values = [projekt];
        } else {
            sql = `SELECT DISTINCT vv.id, vv.verze, vv.vetev
                   FROM vetve_verze vv
                   JOIN zarizeni z ON z.vetev_verze = vv.id
                   JOIN repozitare r ON r.zarizeni = z.id
                   WHERE vv.projekt = ? AND FIND_IN_SET(r.packageListId, ?) > 0
                   ORDER BY vv.verze DESC, vv.vetev`;
            values = [projekt, user.managed_repositories];
        }

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching records from vetve_verze' });
    }
});

// GET endpoint to fetch all branches by project ID
app.get('/api/vetve_verze/select/vetev', async (req, res) => {
    const { projekt } = req.query;

    try {
        const [results] = await db.promise().query(
            'SELECT DISTINCT vetev FROM vetve_verze WHERE projekt = ?', [projekt]
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching vetev' });
    }
});

// GET endpoint to fetch versions by branch and project ID
app.get('/api/vetve_verze/select/verze', async (req, res) => {
    const { vetev, projekt } = req.query;

    try {
        const [results] = await db.promise().query(
            'SELECT verze FROM vetve_verze WHERE vetev = ? AND projekt = ?', [vetev, projekt]
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching verze' });
    }
});

// GET endpoint to fetch id by branch and project ID
app.get('/api/vetve_verze/select/id', async (req, res) => {
    const { vetev, verze, projekt } = req.query;
    logger.debug('Fetching vetve_verze id', { vetev, verze, projekt });

    try {
        const [results] = await db.promise().query(
            'SELECT id FROM vetve_verze WHERE vetev = ? AND verze = ? AND projekt = ?', [vetev, verze, projekt]
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching verze' });
    }
});

// GET endpoint to fetch all devices by verze_vetve id
app.get('/api/zarizeni/select/vse', async (req, res) => {
    const { vetev } = req.query;

    if (!vetev) {
        return res.status(400).json({ error: 'vetev parameter is required' });
    }

    logger.debug('Loading devices for version', { vetev });

    try {
        const [results] = await db.promise().query(
            'SELECT id, nazev, nazev_xml_soubor, nazev_files_soubor FROM zarizeni WHERE vetev_verze = ? ORDER BY nazev', [vetev]
        );
        logger.debug('Found devices', { count: results.length });
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching devices' });
    }
});

// GET devices accessible for a user
app.get('/api/zarizeni/select/user', async (req, res) => {
    const { vetev, userId } = req.query;

    if (!vetev || !userId) {
        return res.status(400).json({ error: 'vetev and userId parameters are required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let sql, values;

        if (user.role === 'admin') {
            sql = 'SELECT id, nazev, nazev_xml_soubor, nazev_files_soubor FROM zarizeni WHERE vetev_verze = ? ORDER BY nazev';
            values = [vetev];
        } else {
            sql = `SELECT DISTINCT z.id, z.nazev, z.nazev_xml_soubor, z.nazev_files_soubor
                   FROM zarizeni z
                   JOIN repozitare r ON r.zarizeni = z.id
                   WHERE z.vetev_verze = ? AND FIND_IN_SET(r.packageListId, ?) > 0
                   ORDER BY z.nazev`;
            values = [vetev, user.managed_repositories];
        }

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching devices' });
    }
});

// GET endpoint to fetch device id by verze_vetve id and name
app.get('/api/zarizeni/select/id', async (req, res) => {
    const { vetev, nazev } = req.query;
    logger.debug('Fetching device id', { vetev, nazev });

    try {
        const [results] = await db.promise().query(
            'SELECT id FROM zarizeni WHERE vetev_verze = ? AND nazev = ?', [vetev, nazev]
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching verze' });
    }
});

// GET endpoint to fetch all repositories with full details
app.get('/api/repozitare/select/vse', async (req, res) => {
    const sql = `
        SELECT
            r.nazev,
            r.cesta,
            r.hash,
            r.datum,
            p.nazev as projektNazev,
            CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze,
            z.nazev as deviceName
        FROM repozitare r
        LEFT JOIN projekty p ON r.projekt = p.id
        LEFT JOIN zarizeni z ON r.zarizeni = z.id
        LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
        ORDER BY p.nazev, vv.verze, z.nazev, r.nazev
    `;

    try {
        const [results] = await db.promise().query(sql);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET endpoint to fetch repository
app.get('/api/repozitare/select/vse/', async (req, res) => {
    try {
        const [results] = await db.promise().query(
            'SELECT nazev, cesta, hash, datum FROM repozitare ORDER BY nazev'
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET endpoint to fetch repository by device id
app.get('/api/repozitare/select/vse/zarizeni', async (req, res) => {
    const { zarizeni } = req.query;

    try {
        const [results] = await db.promise().query(
            'SELECT nazev, cesta, hash, datum FROM repozitare WHERE zarizeni = ?', [zarizeni]
        );
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching verze' });
    }
});

// GET repositories for a specific device accessible for a user
app.get('/api/repozitare/select/user/zarizeni', async (req, res) => {
    const { userId, zarizeni } = req.query;

    if (!userId || !zarizeni) {
        return res.status(400).json({ error: 'userId and zarizeni parameters are required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let sql, values;

        if (user.role === 'admin') {
            sql = 'SELECT nazev, cesta, hash, datum FROM repozitare WHERE zarizeni = ? ORDER BY nazev';
            values = [zarizeni];
        } else {
            sql = 'SELECT nazev, cesta, hash, datum FROM repozitare WHERE zarizeni = ? AND FIND_IN_SET(packageListId, ?) > 0 ORDER BY nazev';
            values = [zarizeni, user.managed_repositories];
        }

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET endpoint to fetch repositories by path (with full join data)
app.get('/api/repozitare/select/vse/cesta', async (req, res) => {
    const { cesta } = req.query;

    const sql = `
        SELECT r.id, r.nazev, r.cesta, r.hash, r.datum,
               p.id AS projektId, p.nazev AS projektNazev,
               vv.id AS vetevVerzeId, CONCAT(vv.verze,' - ',vv.vetev) AS vetevVerze,
               z.id AS zarizeniId, z.nazev AS zarizeniNazev
        FROM repozitare r
        LEFT JOIN projekty p ON r.projekt = p.id
        LEFT JOIN zarizeni z ON r.zarizeni = z.id
        LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
        WHERE r.cesta = ?
        ORDER BY p.nazev, vv.verze, z.nazev, r.nazev`;

    try {
        const [results] = await db.promise().query(sql, [cesta]);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET repositories filtered by optional projektId, vetevVerzeId, zarizeniId
app.get('/api/repozitare/filter', async (req, res) => {
    const { projektId, vetevVerzeId, zarizeniId, userId } = req.query;

    if (!projektId && !vetevVerzeId && !zarizeniId) {
        return res.status(400).json({ error: 'At least one filter (projektId, vetevVerzeId, zarizeniId) is required' });
    }

    try {
        let managedRepositories = null;

        if (userId) {
            const [userRows] = await db.promise().query(
                'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
            );
            if (userRows.length === 0) return res.status(404).json({ error: 'User not found' });
            const user = userRows[0];
            if (user.role !== 'admin') {
                managedRepositories = user.managed_repositories;
            }
        }

        const conditions = [];
        const values = [];

        if (projektId) {
            conditions.push('r.projekt = ?');
            values.push(projektId);
        }
        if (vetevVerzeId) {
            conditions.push('z.vetev_verze = ?');
            values.push(vetevVerzeId);
        }
        if (zarizeniId) {
            conditions.push('r.zarizeni = ?');
            values.push(zarizeniId);
        }
        if (managedRepositories !== null) {
            conditions.push('FIND_IN_SET(r.packageListId, ?) > 0');
            values.push(managedRepositories);
        }

        const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

        const sql = `
            SELECT r.id, r.nazev, r.cesta, r.hash, r.datum,
                   p.id AS projektId, p.nazev AS projektNazev,
                   vv.id AS vetevVerzeId, CONCAT(vv.verze,' - ',vv.vetev) AS vetevVerze,
                   z.id AS zarizeniId, z.nazev AS zarizeniNazev
            FROM repozitare r
            LEFT JOIN projekty p ON r.projekt = p.id
            LEFT JOIN zarizeni z ON r.zarizeni = z.id
            LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
            ${whereClause}
            ORDER BY p.nazev, vv.verze, z.nazev, r.nazev`;

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET repositories accessible for a user
app.get('/api/repozitare/select/user', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'userId parameter is required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let sql, values = [];

        if (user.role === 'admin') {
            sql = `
                SELECT
                    r.nazev,
                    r.cesta,
                    r.hash,
                    r.datum,
                    p.nazev as projektNazev,
                    CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze,
                    z.nazev as deviceName
                FROM repozitare r
                LEFT JOIN projekty p ON r.projekt = p.id
                LEFT JOIN zarizeni z ON r.zarizeni = z.id
                LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
                ORDER BY p.nazev, vv.verze, z.nazev, r.nazev`;
        } else {
            sql = `
                SELECT
                    r.nazev,
                    r.cesta,
                    r.hash,
                    r.datum,
                    p.nazev as projektNazev,
                    CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze,
                    z.nazev as deviceName
                FROM repozitare r
                LEFT JOIN projekty p ON r.projekt = p.id
                LEFT JOIN zarizeni z ON r.zarizeni = z.id
                LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
                WHERE FIND_IN_SET(r.packageListId, ?) > 0
                ORDER BY p.nazev, vv.verze, z.nazev, r.nazev`;
            values = [user.managed_repositories];
        }

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET repositories for a package accessible for a user
app.get('/api/repozitare/select/user/package', async (req, res) => {
    const { userId, packageId } = req.query;

    if (!userId || !packageId) {
        return res.status(400).json({ error: 'userId and packageId parameters are required' });
    }

    try {
        const [userRows] = await db.promise().query(
            'SELECT role, managed_repositories FROM uzivatele WHERE id = ?', [userId]
        );
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = userRows[0];
        let sql, values;

        if (user.role === 'admin') {
            sql = `
                SELECT r.hash, z.nazev as deviceName, p.nazev as projectNazev, CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze
                FROM repozitare r
                LEFT JOIN projekty p ON r.projekt = p.id
                LEFT JOIN zarizeni z ON r.zarizeni = z.id
                LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
                WHERE r.packageListId = ?`;
            values = [packageId];
        } else {
            sql = `
                SELECT r.hash, z.nazev as deviceName, p.nazev as projectNazev, CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze
                FROM repozitare r
                LEFT JOIN projekty p ON r.projekt = p.id
                LEFT JOIN zarizeni z ON r.zarizeni = z.id
                LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
                WHERE r.packageListId = ? AND FIND_IN_SET(r.packageListId, ?) > 0`;
            values = [packageId, user.managed_repositories];
        }

        const [results] = await db.promise().query(sql, values);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET repositories for a package (no user filtering)
app.get('/api/repozitare/select/package', async (req, res) => {
    const { packageId } = req.query;

    if (!packageId) {
        return res.status(400).json({ error: 'packageId parameter is required' });
    }

    const sql = `
        SELECT r.hash, z.nazev as deviceName, p.nazev as projectNazev, CONCAT(vv.verze, ' - ', vv.vetev) as vetevVerze
        FROM repozitare r
        LEFT JOIN projekty p ON r.projekt = p.id
        LEFT JOIN zarizeni z ON r.zarizeni = z.id
        LEFT JOIN vetve_verze vv ON z.vetev_verze = vv.id
        WHERE r.packageListId = ?`;

    try {
        const [results] = await db.promise().query(sql, [packageId]);
        res.status(200).json(results);
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching repositories' });
    }
});

// GET endpoint to fetch number of all vetve_verze records
app.get('/api/vetve_verze/pocet', async (req, res) => {
    const { id } = req.query;

    try {
        const [results] = await db.promise().query(
            'SELECT COUNT(*) AS count FROM vetve_verze WHERE id = ?', [id]
        );
        const count = results[0].count;
        return res.status(200).json({ result: count > 1 });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error fetching verze' });
    }
});

// POST endpoint to update hash in repozitare table by path
app.post('/api/repozitare/hash', async (req, res) => {
    const { hash, cesta, userEmail } = req.body;

    try {
        let beforeState = null;
        try {
            const [selectResults] = await db.promise().query(
                'SELECT hash, nazev FROM repozitare WHERE cesta = ?', [cesta]
            );
            if (selectResults.length > 0) {
                beforeState = { hash: selectResults[0].hash, nazev: selectResults[0].nazev, cesta };
            }
        } catch (selectErr) {
            logger.error('Error querying current hash', { error: selectErr.message });
        }

        await db.promise().query('UPDATE repozitare SET hash = ? WHERE cesta = ?', [hash, cesta]);
        logger.info('Hash updated successfully in database');

        // Sync to XML files and git
        let syncResults = null;
        try {
            syncResults = await xmlSyncService.syncHashToGit(db, cesta, hash, userEmail);
            logger.info('XML sync completed', { syncResults });
        } catch (syncError) {
            logger.error('Error during XML sync', { error: syncError.message });
            syncResults = {
                databaseUpdate: true,
                xmlUpdates: [],
                gitOperations: [],
                errors: [{ stage: 'sync', message: syncError.message }]
            };
        }

        // Log to audit system
        if (userEmail) {
            logActionAsync(userEmail, 'update', 'repozitare', {
                cesta
            }, beforeState, {
                hash,
                nazev: beforeState ? beforeState.nazev : null,
                cesta
            });

            if (syncResults && syncResults.gitOperations.length > 0) {
                logActionAsync(userEmail, 'git_sync', 'repozitare', {
                    cesta,
                    hash,
                    xmlFilesUpdated: syncResults.xmlUpdates.length,
                    gitCommits: syncResults.gitOperations.length,
                    errors: syncResults.errors.length
                });
            }
        }

        res.status(200).json({
            message: 'Hash updated successfully',
            details: syncResults
        });
    } catch (err) {
        logger.error('Error executing query', { error: err.message });
        return res.status(500).json({ error: 'Error updating hash' });
    }
});

// POST endpoint to update hash for multiple repositories by id list
app.post('/api/repozitare/hash/multi', async (req, res) => {
    const { hash, ids, userEmail, autoCommit = true } = req.body;

    if (!hash || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'hash and non-empty ids are required' });
    }

    const results = [];

    for (const id of ids) {
        let beforeState = null;
        let cesta = null;
        try {
            const [selectResults] = await db.promise().query(
                'SELECT id, hash, nazev, cesta FROM repozitare WHERE id = ?', [id]
            );
            if (selectResults.length > 0) {
                beforeState = { hash: selectResults[0].hash, nazev: selectResults[0].nazev, cesta: selectResults[0].cesta };
                cesta = selectResults[0].cesta;
            }
        } catch (e) {
            // ignore pre-fetch errors
        }

        try {
            await db.promise().query('UPDATE repozitare SET hash = ? WHERE id = ?', [hash, id]);

            let syncResults = null;
            if (cesta) {
                try {
                    syncResults = await xmlSyncService.syncHashToGit(db, cesta, hash, userEmail, id, autoCommit);
                } catch (syncError) {
                    syncResults = {
                        databaseUpdate: true,
                        xmlUpdates: [],
                        gitOperations: [],
                        errors: [{ stage: 'sync', message: syncError.message }]
                    };
                }
            }

            if (userEmail && cesta) {
                logActionAsync(userEmail, 'update', 'repozitare', { id, cesta }, beforeState, { hash, cesta });
                if (syncResults && syncResults.gitOperations.length > 0) {
                    logActionAsync(userEmail, 'git_sync', 'repozitare', {
                        id, cesta, hash,
                        xmlFilesUpdated: syncResults.xmlUpdates.length,
                        gitCommits: syncResults.gitOperations.length,
                        errors: syncResults.errors.length
                    });
                }
            }

            results.push({ id, cesta, success: true, details: syncResults });
        } catch (err) {
            logger.error('Error updating hash', { id, error: err.message });
            results.push({ id, success: false, error: err.message });
        }
    }

    const failed = results.filter(r => !r.success);
    res.status(200).json({
        message: failed.length === 0
            ? `Hash updated for ${results.length} repositories`
            : `Hash updated with ${failed.length} error(s)`,
        results
    });
});

app.post('/api/repozitare/hash/commit-push', async (req, res) => {
    const { userEmail } = req.body;

    try {
        const results = await xmlSyncService.commitAllPendingChanges(db, userEmail);

        const succeeded = results.filter(r => r.success);
        const failed = results.filter(r => !r.success);

        if (userEmail && results.length > 0) {
            logActionAsync(userEmail, 'git_commit_push', 'repozitare', {
                projectsCommitted: succeeded.length,
                projectsFailed: failed.length
            });
        }

        res.status(200).json({
            message: results.length === 0
                ? 'No pending changes to commit'
                : `Committed ${succeeded.length} project(s)${failed.length > 0 ? `, ${failed.length} failed` : ''}`,
            results
        });
    } catch (err) {
        logger.error('Error in commit-push', { error: err.message });
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/script/novaVerze/novyProjekt', async (req, res) => {
    const { verze, vetev, projekId, projektNazev, cesta } = req.body;
    try {
        await runParseProject({
            directory: process.env.PROJECTS_BASE_PATH || path.join(__dirname, '..'),
            project: projektNazev,
            cesta,
            branch: vetev,
            version: verze,
            novy: true,
            novyProject: true
        });
        res.send('Script executed successfully');
    } catch (error) {
        logger.error('Error executing script', { error: error.message });
        res.status(500).send(`Error executing script: ${error.message}`);
    }
});

app.post('/api/script/novaVerze/', async (req, res) => {
    const { verze, vetev, projekId, updateAll, userEmail } = req.body;
    try {
        if (updateAll) {
            const allSql = `
                SELECT p.nazev as projektNazev, p.cesta, vv.verze, vv.vetev
                FROM projekty p
                JOIN vetve_verze vv ON p.id = vv.projekt
                ORDER BY p.nazev, vv.verze, vv.vetev
            `;

            const [results] = await db.promise().query(allSql);
            logger.info(`Updating ${results.length} project-version combinations...`);

            for (const row of results) {
                logger.info(`Processing: ${row.projektNazev} v${row.verze} (${row.vetev})`);
                await runParseProject({
                    directory: process.env.PROJECTS_BASE_PATH || path.join(__dirname, '..'),
                    project: row.projektNazev,
                    cesta: row.cesta,
                    branch: row.vetev,
                    version: row.verze,
                    aktualizovat: true
                });
            }

            res.send(`Successfully updated ${results.length} project-version combinations`);

            if (userEmail) {
                logActionAsync(userEmail, 'script_execution', 'update_all', {
                    updateAll: true,
                    totalProcessed: results.length
                });
            }
        } else {
            const [results] = await db.promise().query(
                'SELECT nazev, cesta FROM projekty WHERE id = ?', [projekId]
            );
            if (results.length === 0) {
                return res.status(404).send('Project not found');
            }

            const project = results[0];

            await runParseProject({
                directory: process.env.PROJECTS_BASE_PATH || path.join(__dirname, '..'),
                project: project.nazev,
                cesta: project.cesta,
                branch: vetev,
                version: verze,
                aktualizovat: true
            });
            res.send('Script executed successfully');
        }
    } catch (error) {
        logger.error('Error executing script', { error: error.message });
        res.status(500).send(`Error executing script: ${error.message}`);
    }
});

// Specific project-version import endpoint
app.post('/api/script/specificImport/', async (req, res) => {
    const { projektId, vetevVerzeId, userEmail } = req.body;

    try {
        const [projectResults] = await db.promise().query(
            'SELECT nazev, cesta FROM projekty WHERE id = ?', [projektId]
        );
        if (projectResults.length === 0) {
            return res.status(404).send('Project not found');
        }

        const [versionResults] = await db.promise().query(
            'SELECT verze, vetev FROM vetve_verze WHERE id = ?', [vetevVerzeId]
        );
        if (versionResults.length === 0) {
            return res.status(404).send('Version not found');
        }

        const project = projectResults[0];
        const version = versionResults[0];

        logger.info(`Importing specific: ${project.nazev} v${version.verze} (${version.vetev})`);

        await runParseProject({
            directory: process.env.PROJECTS_BASE_PATH || path.join(__dirname, '..'),
            project: project.nazev,
            cesta: project.cesta,
            branch: version.vetev,
            version: version.verze,
            specificImport: true
        });

        res.send(`Successfully imported ${project.nazev} v${version.verze} (${version.vetev})`);

        if (userEmail) {
            logActionAsync(userEmail, 'script_execution', 'import', {
                projektId,
                vetevVerzeId,
                projectName: project.nazev,
                version: version.verze,
                branch: version.vetev
            });
        }
    } catch (error) {
        logger.error('Error executing specific import', { error: error.message });
        res.status(500).send(`Error executing specific import: ${error.message}`);
    }
});

// GET all daily logs (list with date and entry count)
app.get('/api/logs/all', async (req, res) => {
    try {
        const sql = 'SELECT log_date, status, created_at, updated_at, JSON_LENGTH(log_content) as entry_count FROM action_logs ORDER BY log_date DESC';
        const [results] = await db.promise().query(sql);
        res.json(results);
    } catch (err) {
        logger.error('Error fetching logs', { error: err.message });
        return res.status(500).json({ error: 'Error fetching logs' });
    }
});

// GET specific day's log by date (YYYY-MM-DD)
app.get('/api/logs/date/:date', async (req, res) => {
    try {
        const { date } = req.params;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
        }

        const sql = 'SELECT log_date, log_content, status, created_at, updated_at FROM action_logs WHERE log_date = ?';
        const [results] = await db.promise().query(sql, [date]);

        if (results.length === 0) {
            return res.status(404).json({ error: 'No log found for this date' });
        }

        const logRecord = results[0];
        try {
            const logs = JSON.parse(logRecord.log_content);
            res.json({
                date: logRecord.log_date,
                status: logRecord.status,
                created_at: logRecord.created_at,
                updated_at: logRecord.updated_at,
                entry_count: logs.length,
                logs: logs
            });
        } catch (parseError) {
            logger.error('Error parsing log content', { error: parseError.message });
            res.status(500).json({ error: 'Error parsing log content' });
        }
    } catch (err) {
        logger.error('Error in /api/logs/date/:date', { error: err.message });
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET today's log (in-memory + saved)
app.get('/api/logs/today', (req, res) => {
    try {
        const { getLogger } = require('./utils/logger');
        const actionLogger = getLogger();
        const todayLogs = actionLogger.getTodayLogs();
        res.json(todayLogs);
    } catch (error) {
        logger.error('Error fetching today\'s logs', { error: error.message });
        res.status(500).json({ error: 'Error fetching today\'s logs' });
    }
});

// GET years with log counts
app.get('/api/action-logs/years', async (req, res) => {
    try {
        const userId = req.query.userId;

        let userRole = 'vývojář';
        let userEmail = '';
        if (userId) {
            const userQuery = 'SELECT role, email FROM uzivatele WHERE id = ?';
            const [userResults] = await db.promise().query(userQuery, [userId]);
            if (userResults.length > 0) {
                userRole = userResults[0].role;
                userEmail = userResults[0].email;
            }
        }

        let sql;
        let params = [];

        if (userRole === 'admin') {
            sql = `
                SELECT YEAR(log_date) as year, COUNT(*) as count
                FROM action_logs
                GROUP BY YEAR(log_date)
                ORDER BY year DESC
            `;
        } else {
            sql = `
                SELECT YEAR(log_date) as year, COUNT(*) as count
                FROM action_logs
                WHERE JSON_SEARCH(log_content, 'one', ?) IS NOT NULL
                GROUP BY YEAR(log_date)
                ORDER BY year DESC
            `;
            params = [userEmail];
        }

        const [results] = await db.promise().query(sql, params);
        res.json(results);
    } catch (error) {
        logger.error('Error fetching action log years', { error: error.message });
        res.status(500).json({ error: 'Error fetching action log years' });
    }
});

// GET months for a specific year
app.get('/api/action-logs/:year/months', async (req, res) => {
    try {
        const { year } = req.params;
        const userId = req.query.userId;

        let userRole = 'vývojář';
        let userEmail = '';
        if (userId) {
            const userQuery = 'SELECT role, email FROM uzivatele WHERE id = ?';
            const [userResults] = await db.promise().query(userQuery, [userId]);
            if (userResults.length > 0) {
                userRole = userResults[0].role;
                userEmail = userResults[0].email;
            }
        }

        let sql;
        let params = [];

        if (userRole === 'admin') {
            sql = `
                SELECT LPAD(MONTH(log_date), 2, '0') as month, COUNT(*) as count
                FROM action_logs
                WHERE YEAR(log_date) = ?
                GROUP BY LPAD(MONTH(log_date), 2, '0')
                ORDER BY month DESC
            `;
            params = [year];
        } else {
            sql = `
                SELECT LPAD(MONTH(log_date), 2, '0') as month, COUNT(*) as count
                FROM action_logs
                WHERE YEAR(log_date) = ? AND JSON_SEARCH(log_content, 'one', ?) IS NOT NULL
                GROUP BY LPAD(MONTH(log_date), 2, '0')
                ORDER BY month DESC
            `;
            params = [year, userEmail];
        }

        const [results] = await db.promise().query(sql, params);
        res.json(results);
    } catch (error) {
        logger.error('Error fetching action log months', { error: error.message });
        res.status(500).json({ error: 'Error fetching action log months' });
    }
});

// GET days for a specific month
app.get('/api/action-logs/:year/:month/days', async (req, res) => {
    try {
        const { year, month } = req.params;
        const userId = req.query.userId;

        let userRole = 'vývojář';
        let userEmail = '';
        if (userId) {
            const userQuery = 'SELECT role, email FROM uzivatele WHERE id = ?';
            const [userResults] = await db.promise().query(userQuery, [userId]);
            if (userResults.length > 0) {
                userRole = userResults[0].role;
                userEmail = userResults[0].email;
            }
        }

        let sql;
        let params = [];

        if (userRole === 'admin') {
            sql = `
                SELECT
                    DATE_FORMAT(log_date, '%Y-%m-%d') as date,
                    JSON_LENGTH(log_content) as count,
                    status
                FROM action_logs
                WHERE YEAR(log_date) = ? AND MONTH(log_date) = ?
                ORDER BY log_date DESC
            `;
            params = [year, month];
        } else {
            sql = `
                SELECT
                    DATE_FORMAT(log_date, '%Y-%m-%d') as date,
                    (
                        SELECT COUNT(*)
                        FROM JSON_TABLE(
                            log_content,
                            '$[*]' COLUMNS(email VARCHAR(255) PATH '$.email')
                        ) as jt
                        WHERE jt.email = ?
                    ) as count,
                    status
                FROM action_logs
                WHERE YEAR(log_date) = ? AND MONTH(log_date) = ?
                    AND JSON_SEARCH(log_content, 'one', ?) IS NOT NULL
                ORDER BY log_date DESC
            `;
            params = [userEmail, year, month, userEmail];
        }

        const [results] = await db.promise().query(sql, params);
        res.json(results);
    } catch (error) {
        logger.error('Error fetching action log days', { error: error.message });
        res.status(500).json({ error: 'Error fetching action log days' });
    }
});

// GET logs for a specific date
app.get('/api/action-logs/date/:date', async (req, res) => {
    try {
        const { date } = req.params;
        const userId = req.query.userId;

        let userRole = 'vývojář';
        let userEmail = '';
        if (userId) {
            const userQuery = 'SELECT role, email FROM uzivatele WHERE id = ?';
            const [userResults] = await db.promise().query(userQuery, [userId]);
            if (userResults.length > 0) {
                userRole = userResults[0].role;
                userEmail = userResults[0].email;
            }
        }

        const sql = 'SELECT log_content FROM action_logs WHERE log_date = ?';
        const [results] = await db.promise().query(sql, [date]);

        if (results.length === 0) {
            return res.json([]);
        }

        let logs = JSON.parse(results[0].log_content);

        // Filter logs for non-admin users
        if (userRole !== 'admin') {
            logs = logs.filter(log => log.email === userEmail);
        }

        res.json(logs);
    } catch (error) {
        logger.error('Error fetching action logs for date', { error: error.message });
        res.status(500).json({ error: 'Error fetching action logs' });
    }
});

const https = require('https');
const fs = require('fs');

let server;
if (process.env.HTTPS_ENABLED === 'true') {
    const keyPath = process.env.HTTPS_KEY_PATH || './certs/key.pem';
    const certPath = process.env.HTTPS_CERT_PATH || './certs/cert.pem';
    try {
        const sslOptions = {
            key: fs.readFileSync(keyPath),
            cert: fs.readFileSync(certPath)
        };
        server = https.createServer(sslOptions, app).listen(port, () => {
            logger.info(`Server is running on https://localhost:${port}`);
        });
    } catch (err) {
        logger.error(`Failed to read SSL certificates (key: ${keyPath}, cert: ${certPath})`, { error: err.message });
        process.exit(1);
    }
} else {
    server = app.listen(port, () => {
        logger.info(`Server is running on http://localhost:${port}`);
    });
}

async function gracefulShutdown(signal) {
    logger.info(`${signal} signal received: closing HTTP server`);
    server.close(async () => {
        logger.info('HTTP server closed');
        const { getLogger } = require('./utils/logger');
        try {
            const actionLogger = getLogger();
            await actionLogger.shutdown();
        } catch (err) {
            logger.error('Error during logger shutdown', { error: err.message });
        }
        try {
            await db.promise().end();
            logger.info('Database pool closed');
        } catch (err) {
            logger.error('Error closing database pool', { error: err.message });
        }
        process.exit(0);
    });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.message : String(reason) });
});

process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    process.exit(1);
});
