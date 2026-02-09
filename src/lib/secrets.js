const { SecretsManagerClient, GetSecretValueCommand } = require( "@aws-sdk/client-secrets-manager" );

/**
 * Manages AWS Secrets Service operations with caching capabilities
 */
class SecretsManager
{
    static config = {
        environment: process.env.ENVIRONMENT || "dev",
        region: process.env.AWS_REGION || "eu-west-3",
        secretPath: process.env.SECRET_PATH || "Staging/Secrets",
    };

    static secretName = SecretsManager.config.environment !== "prod"
        ? `dev/${SecretsManager.config.secretPath}`
        : `${SecretsManager.config.environment}/${SecretsManager.config.secretPath}`;

    static client = new SecretsManagerClient( { region: SecretsManager.config.region } );

    /** @type {Object.<string, string|null>} */
    static cachedSecrets = {};

    static secretData = {};

    /**
     * Configures the static service
     * @param {Object} options
     * @param {string} [options.environment] - Environment name
     * @param {string} [options.region] - AWS region
     * @param {string} [options.secretPath] - Path to the secret
     */
    static configure( options = {} )
    {
        SecretsManager.config = {
            ...SecretsManager.config,
            ...options
        };
        SecretsManager.secretName = SecretsManager.config.environment !== "prod"
            ? `dev/${SecretsManager.config.secretPath}`
            : `${SecretsManager.config.environment}/${SecretsManager.config.secretPath}`;
        SecretsManager.client = new SecretsManagerClient( { region: SecretsManager.config.region } );
    }

    /**
     * Gets the secret value from AWS Secrets Manager with caching
     * @param {string} [field="ENVIRONMENT"] - The JSON field to retrieve from the secret
     * @param {boolean} [clearCache=false] - Whether to clear the cached secret before getting
     * @returns {Promise<string>} The secret string value
     * @throws {Error} If secret retrieval fails or field doesn't exist
     */
    static async getSecret( field = "ENVIRONMENT", clearCache = false )
    {
        if ( typeof field !== "string" || !field.trim() )
        {
            throw new Error( "Field is required" );
        }

        if ( clearCache && SecretsManager.cachedSecrets[field] )
        {
            SecretsManager.cachedSecrets[field] = null;
        }

        if ( SecretsManager.cachedSecrets[field] )
        {
            return SecretsManager.cachedSecrets[field];
        }

        if ( Object.keys( SecretsManager.secretData ).length === 0 )
        {
            const response = await SecretsManager.client.send(
                new GetSecretValueCommand( {
                    SecretId: SecretsManager.secretName,
                    VersionStage: "AWSCURRENT",
                } )
            );

            if ( !response.SecretString )
                throw new Error.NotFoundError( `Failed to fetch secret: ${field}` );

            SecretsManager.secretData = JSON.parse( response.SecretString );

            if ( !( field in SecretsManager.secretData ) )
            {
                throw new Error.NotFoundError( `Failed to fetch secret: ${field}` );
            }
        }

        SecretsManager.cachedSecrets[field] = SecretsManager.secretData[field];
        return SecretsManager.cachedSecrets[field];
    }

    /**
     * Invalidates the secret cache
     * @param {string} [field] - Optional field to invalidate. If not provided, invalidates all fields
     * @param {boolean} [invalidateAll=false] - Force invalidation of all fields regardless of field parameter
     * @returns {void}
     */
    static invalidateCache( field, invalidateAll = false )
    {
        if ( invalidateAll )
        {
            SecretsManager.cachedSecrets = {};
            SecretsManager.secretData = {};
            return;
        }

        if ( field )
        {
            SecretsManager.cachedSecrets[field] = null;
            return;
        }
    }
}

module.exports = SecretsManager;
