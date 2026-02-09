/* eslint-disable no-console */
const winston = require( "winston" );
const DatadogWinston = require( "datadog-winston" );
const SecretsManager = require( "./secrets" );

/**
 * @typedef {Object} LogProperties
 */

/**
 * StandardLogManager - Standardized logging system with fixed and optional parameters
 * 
 */
module.exports = class StandardLogManager
{
    /**
     * Logging levels enum
     * Defines available levels for standardized logging
     * 
     * Available levels:
     * - CRITICAL: Critical errors that require immediate attention
     * - ERROR: Standard errors that need investigation
     * - WARN: Warning messages for potential issues
     * - INFO: Informational messages for general tracking
     */
    static LOG_LEVEL = {
        CRITICAL: "critical",
        ERROR: "error",
        WARN: "warn",
        INFO: "info"
    };

    static logger = null;

    static LOGGING_LEVELS = {
        [StandardLogManager.LOG_LEVEL.CRITICAL]: 0,
        [StandardLogManager.LOG_LEVEL.ERROR]: 1,
        [StandardLogManager.LOG_LEVEL.WARN]: 2,
        [StandardLogManager.LOG_LEVEL.INFO]: 3,
    };

    static async initialize()
    {
        // Prevent multiple initializations
        if ( this.logger )
        {
            return;
        }

        const isLocalEnvironment = process.env.ENVIRONMENT === "local";

        if ( isLocalEnvironment )
        {
            // Configuration for local environment - console only
            this.logger = winston.createLogger( {
                level: "debug",
                levels: {
                    critical: 0,
                    error: 1,
                    warn: 2,
                    info: 3,
                    http: 4,
                    verbose: 5,
                    debug: 6,
                    silly: 7
                },
                format: winston.format.combine(
                    winston.format.timestamp(),
                    winston.format.printf( ( { timestamp, level, message, file, function: func, metadata } ) =>
                    {
                        const baseInfo = `${timestamp} [${level}] ${file}:${func}`;
                        const mainMessage = ` - ${message}`;
                        const metadataMessage = metadata ? ` - ${JSON.stringify( metadata )}` : "";

                        return `${baseInfo}${mainMessage}${metadataMessage}`;
                    } )
                ),
                transports: [
                    new winston.transports.Console( {
                        handleExceptions: true,
                        handleRejections: true
                    } )
                ]
            } );
        }
        else
        {
            // Configuration for non-local environments - Datadog
            const datadogApiKey = await SecretsManager.getSecret( "DD_CONFIG" );

            const datadogTransport = new DatadogWinston( {
                apiKey: datadogApiKey,
                hostname: process.env.DD_ENV,
                service: process.env.DD_SERVICE,
                ddsource: process.env.DD_SOURCE,
                ddtags: "",
                intakeRegion: "eu",
            } );

            this.logger = winston.createLogger( {
                level: "debug",
                levels: {
                    critical: 0,
                    error: 1,
                    warn: 2,
                    info: 3,
                    http: 4,
                    verbose: 5,
                    debug: 6,
                    silly: 7
                },
                transports: [datadogTransport],
            } );
        }
    }

    /**
     * Standardized log with required and optional parameters
     * 
     * @param {string} level - Logging level (LOG_LEVEL.CRITICAL, LOG_LEVEL.ERROR, LOG_LEVEL.WARN, etc.)
     * @param {string} message - Log message
     * @param {string} file - File that generates the log
     * @param {string} functionName - Specific function that generates the log
     * @param {object} metadata - Additional metadata
     */
    static async log( level, message, file, functionName, metadata )
    {
        // Lazy initialization - initialize if not already done
        if ( !this.logger )
        {
            await this.initialize();
        }

        // Validate required parameters
        if ( !level || !message || !file || !functionName )
        {
            console.error( "StandardLogManager: Missing required parameters", {
                level,
                message,
                file,
                functionName
            } );
            return;
        }

        // Create standardized log structure
        const logEntry = {
            timestamp: new Date().toISOString(),
            level: level.toUpperCase(),
            message,
            file,
            function: functionName,
            environment: process.env.ENVIRONMENT,
            metadata
        };

        // Send to Winston (Datadog or Console depending on environment)
        this.sendToWinston( logEntry );
    }

    /**
     * Convenience methods for different logging levels
     * 
     * These methods provide a simplified interface for logging at specific levels.
     * Slack notification logic:
     * - CRITICAL level automatically sends to Slack by default
     * - Any level with slackChannel specified will send to Slack regardless of level
     * - sendToSlack flag can override default behavior
     * 
     * @param {string} message - Log message
     * @param {string} file - File that generates the log
     * @param {string} functionName - Specific function that generates the log
     * @param {object} metadata - Additional metadata
     */
    static async critical( message, file, functionName, metadata )
    {
        return this.log( this.LOG_LEVEL.CRITICAL, message, file, functionName, metadata );
    }

    /**
     * Log an error message
     * 
     * @param {string} message - Log message
     * @param {string} file - File that generates the log
     * @param {string} functionName - Function name
     * @param {object} metadata - Additional metadata
     */
    static async error( message, file, functionName, metadata )
    {
        return this.log( this.LOG_LEVEL.ERROR, message, file, functionName, metadata );
    }

    /**
     * Log a warning message
     * 
     * @param {string} message - Log message
     * @param {string} file - File that generates the log
     * @param {string} functionName - Function name
     * @param {object} metadata - Additional metadata
     */
    static async warn( message, file, functionName, metadata )
    {
        return this.log( this.LOG_LEVEL.WARN, message, file, functionName, metadata );
    }

    /**
     * Log an informational message
     * 
     * @param {string} message - Log message
     * @param {string} file - File that generates the log
     * @param {string} functionName - Function name
     * @param {object} metadata - Additional metadata
     */
    static async info( message, file, functionName, metadata )
    {
        return this.log( this.LOG_LEVEL.INFO, message, file, functionName, metadata );
    }

    /**
     * Send log to Winston (Datadog or Console depending on environment)
     */
    static sendToWinston( logEntry )
    {
        if ( !this.logger )
        {
            console.warn( "StandardLogManager: Logger not initialized" );
            return;
        }

        const isLocalEnvironment = process.env.ENVIRONMENT === "local";

        if ( isLocalEnvironment )
        {
            // For local environment, send logEntry object directly
            switch ( logEntry.level.toLowerCase() )
            {
                case StandardLogManager.LOG_LEVEL.CRITICAL:
                    this.logger.critical( logEntry );
                    break;
                case StandardLogManager.LOG_LEVEL.ERROR:
                    this.logger.error( logEntry );
                    break;
                case StandardLogManager.LOG_LEVEL.WARN:
                    this.logger.warn( logEntry );
                    break;
                case StandardLogManager.LOG_LEVEL.INFO:
                    this.logger.info( logEntry );
                    break;
                default:
                    this.logger.info( logEntry );
            }
        }
        else
        {
            // For non-local environments, send to Datadog with tags
            const tags = this.buildDatadogTags( logEntry );
            const logMessage = JSON.stringify( logEntry );

            switch ( logEntry.level.toLowerCase() )
            {
                case StandardLogManager.LOG_LEVEL.CRITICAL:
                    this.logger.critical( logMessage, { ddtags: tags } );
                    break;
                case StandardLogManager.LOG_LEVEL.ERROR:
                    this.logger.error( logMessage, { ddtags: tags } );
                    break;
                case StandardLogManager.LOG_LEVEL.WARN:
                    this.logger.warn( logMessage, { ddtags: tags } );
                    break;
                case StandardLogManager.LOG_LEVEL.INFO:
                    this.logger.info( logMessage, { ddtags: tags } );
                    break;
                default:
                    this.logger.info( logMessage, { ddtags: tags } );
            }
        }
    }

    /**
     * Build tags for Datadog
     */
    static buildDatadogTags( logEntry )
    {
        const tags = [
            `level:${logEntry.level.toLowerCase()}`,
            `file:${logEntry.file}`,
            `function:${logEntry.function}`,
            `environment:${logEntry.environment}`
        ];
        return tags.join( "," );
    }
}; 