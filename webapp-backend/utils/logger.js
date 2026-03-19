/**
 * Daily Action Logger
 *
 * Logs user actions in-memory and periodically saves to database.
 * - One database record per day
 * - Saves every 30 minutes
 * - Resets at midnight UTC+1
 * - Non-blocking: logging errors never crash main functionality
 */

const winstonLogger = require('./winstonLogger');

class ActionLogger {
    constructor(dbConnection) {
        this.db = dbConnection;
        this.logs = []; // In-memory log array for current day
        this.currentDate = null;
        this.saveInterval = null;
        this.midnightCheckInterval = null;
        this.isSaving = false;
    }

    // Initialize the logger - load today's logs and start background processes
    async initialize() {
        try {
            await this.loadTodayLogs();
            this.startPeriodicSave();
            this.startMidnightCheck();
            winstonLogger.info('[ActionLogger] Initialized successfully');
        } catch (error) {
            winstonLogger.error('[ActionLogger] Initialization error', { error: error.message });
        }
    }

    // Get current date in UTC+1 timezone (format: YYYY-MM-DD)
    getCurrentDate() {
        const now = new Date();
        // Convert to UTC+1
        const utcPlus1 = new Date(now.getTime() + (60 * 60 * 1000));
        return utcPlus1.toISOString().split('T')[0];
    }

    // Load today's logs from database into memory on startup
    async loadTodayLogs() {
        const today = this.getCurrentDate();
        this.currentDate = today;

        const sql = 'SELECT log_content FROM action_logs WHERE log_date = ? AND status = "active"';
        const [results] = await this.db.promise().query(sql, [today]);

        if (results.length > 0 && results[0].log_content) {
            try {
                this.logs = JSON.parse(results[0].log_content);
                winstonLogger.info(`[ActionLogger] Loaded ${this.logs.length} existing logs for ${today}`);
            } catch (parseError) {
                winstonLogger.error('[ActionLogger] Error parsing log content', { error: parseError.message });
                this.logs = [];
            }
        } else {
            this.logs = [];
            winstonLogger.info(`[ActionLogger] No existing logs for ${today}, starting fresh`);
        }
    }

    // Add a log entry to in-memory array (non-blocking, async)
    async logAction(email, actionType, entityType, entityData, beforeState = null, afterState = null) {
        try {
            const today = this.getCurrentDate();
            if (today !== this.currentDate) {
                await this.resetDaily();
            }

            const now = new Date();
            const utcPlus1 = new Date(now.getTime() + (60 * 60 * 1000));

            const logEntry = {
                timestamp: utcPlus1.toISOString().replace('Z', '+01:00'),
                email,
                actionType,
                entityType,
                entityData,
                beforeState,
                afterState: afterState || entityData
            };

            this.logs.push(logEntry);

            winstonLogger.info(`[ActionLogger] ${actionType} ${entityType} by ${email}`);
        } catch (error) {
            winstonLogger.error('[ActionLogger] Error adding log entry', { error: error.message });
        }
    }

    // Save current logs to database (upsert today's record)
    async saveToDatabase() {
        if (this.isSaving) {
            winstonLogger.info('[ActionLogger] Save already in progress, skipping...');
            return;
        }

        this.isSaving = true;

        try {
            const today = this.getCurrentDate();
            const logContent = JSON.stringify(this.logs);

            const sql = `
                INSERT INTO action_logs (log_date, log_content, status)
                VALUES (?, ?, 'active')
                ON DUPLICATE KEY UPDATE
                    log_content = VALUES(log_content),
                    updated_at = CURRENT_TIMESTAMP
            `;

            await this.db.promise().query(sql, [today, logContent]);
            winstonLogger.info(`[ActionLogger] Saved ${this.logs.length} logs to database for ${today}`);
        } catch (error) {
            winstonLogger.error('[ActionLogger] Save to database failed', { error: error.message });
        } finally {
            this.isSaving = false;
        }
    }

    // Reset for a new day: mark yesterday as completed, create new record, clear memory
    async resetDaily() {
        try {
            winstonLogger.info('[ActionLogger] Performing daily reset...');

            // Save any remaining logs from previous day
            if (this.logs.length > 0) {
                await this.saveToDatabase();
            }

            // Mark yesterday's log as completed
            const yesterday = this.currentDate;
            if (yesterday) {
                const updateSql = 'UPDATE action_logs SET status = "completed" WHERE log_date = ?';
                await this.db.promise().query(updateSql, [yesterday]);
                winstonLogger.info(`[ActionLogger] Marked ${yesterday} as completed`);
            }

            // Update to new date and clear logs
            this.currentDate = this.getCurrentDate();
            this.logs = [];

            winstonLogger.info(`[ActionLogger] Reset complete. Now logging for ${this.currentDate}`);
        } catch (error) {
            winstonLogger.error('[ActionLogger] Error during daily reset', { error: error.message });
        }
    }

    // Start periodic save every 30 minutes
    startPeriodicSave() {
        const THIRTY_MINUTES = 30 * 60 * 1000; // 30 minutes

        this.saveInterval = setInterval(async () => {
            if (this.logs.length > 0) {
                winstonLogger.info('[ActionLogger] Periodic save triggered');
                await this.saveToDatabase();
            }
        }, THIRTY_MINUTES);

        winstonLogger.info('[ActionLogger] Periodic save started (every 30 minutes)');
    }

    // Check every minute if it's midnight UTC+1 and reset if needed
    startMidnightCheck() {
        // Check every minute for new day
        this.midnightCheckInterval = setInterval(async () => {
            const today = this.getCurrentDate();
            if (today !== this.currentDate) {
                winstonLogger.info('[ActionLogger] New day detected, performing reset...');
                await this.resetDaily();
            }
        }, 60 * 1000);

        winstonLogger.info('[ActionLogger] Midnight check started');
    }

    // Get today's logs (for API access)
    getTodayLogs() {
        return {
            date: this.currentDate,
            count: this.logs.length,
            logs: this.logs
        };
    }

    // Cleanup on server shutdown
    async shutdown() {
        try {
            winstonLogger.info('[ActionLogger] Shutting down, saving final logs...');

            // Clear intervals
            if (this.saveInterval) clearInterval(this.saveInterval);
            if (this.midnightCheckInterval) clearInterval(this.midnightCheckInterval);

            // Save any remaining logs
            if (this.logs.length > 0) {
                await this.saveToDatabase();
            }

            winstonLogger.info('[ActionLogger] Shutdown complete');
        } catch (error) {
            winstonLogger.error('[ActionLogger] Error during shutdown', { error: error.message });
        }
    }
}

// Export singleton instance creation function
let loggerInstance = null;

function initializeLogger(dbConnection) {
    if (!loggerInstance) {
        loggerInstance = new ActionLogger(dbConnection);
    }
    return loggerInstance;
}

function getLogger() {
    if (!loggerInstance) {
        throw new Error('Logger not initialized. Call initializeLogger() first.');
    }
    return loggerInstance;
}

/**
 * Helper function for async logging (fire-and-forget)
 * Usage: logActionAsync(email, 'create', 'projekty', { nazev, cesta })
 */
async function logActionAsync(email, actionType, entityType, entityData, beforeState = null, afterState = null) {
    try {
        const logger = getLogger();
        logger.logAction(email, actionType, entityType, entityData, beforeState, afterState)
            .catch(err => winstonLogger.error('[ActionLogger] Async log error', { error: err.message }));
    } catch (error) {
        winstonLogger.error('[ActionLogger] logActionAsync error', { error: error.message });
    }
}

module.exports = {
    initializeLogger,
    getLogger,
    logActionAsync
};
